/**
 * Events, ranking, follow-ups, promises, prep and Ask. Registered inside the authenticated scope:
 * every query is filtered by req.userId (NFR9). Content stays encrypted at rest (NFR8).
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { ask, askStream, type AskEvent } from '../agents/ask.js';
import { brainFor } from '../agents/brain.js';
import { contactCard } from '../agents/contact.js';
import { findEvent, getDiscover, startDiscover } from '../agents/finder.js';
import { draftFollowUp, LIMITS } from '../agents/followup.js';
import { adoptConversations, ATTEND_GRACE_MS, ATTEND_OPENS_MS, attendingEvent, profileOf, setAttending, pruneEmptyAuto, readDetails, summaryText, updatePayload, writeDetails } from '../agents/library.js';
import { prepEvent } from '../agents/prep.js';
import { cityKey, dedupeEvents, isScanning, scanCity, scanDue } from '../agents/scout.js';
import { rankEvent, rankingKey } from '../agents/rank.js';
import { toWire } from '../wire.js';
import { prisma } from '../db.js';
import { logEvent } from '../events.js';
import { decryptJson } from '../lib/crypto.js';
import { GOALS, INDUSTRIES, TOPICS } from '../lib/vocab.js';
import type { Deps } from '../pipeline/run.js';
import type { Agreed, Conversation, Payload } from '../types.js';

const Brief = z.object({
  theme: z.string().max(300).default(''),
  summary: z.string().max(1200).default(''),
  organizers: z.array(z.string().max(120)).max(5).default([]),
  speakers: z.array(z.string().max(120)).max(8).default([]),
  topics: z.array(z.string()).transform((xs) => xs.filter((x) => (TOPICS as readonly string[]).includes(x)).slice(0, 5)).default([]),
  audience: z.string().max(300).default(''),
  sources: z.array(z.object({ title: z.string().max(200), url: z.string().url() })).max(6).default([]),
});

const goal = z
  .string()
  .refine((g) => g === '' || (GOALS as readonly string[]).includes(g), 'unknown goal')
  .transform((g) => (g === '' ? null : g));

const EventBody = z.object({
  title: z.string().min(1).max(200),
  startsAt: z.number(),
  endsAt: z.number(),
  venue: z.string().max(200).optional(),
  city: z.string().max(100).optional(),
  url: z.string().max(500).optional(),
  source: z.enum(['calendar', 'web', 'manual']),
  calendarId: z.string().max(200).optional(),
  goal: goal.optional(),
  brief: Brief.optional(),
});

const EventPatch = EventBody.partial().extend({ source: z.enum(['calendar', 'web', 'manual']).optional() });

export function agenticRoutes(r: FastifyInstance, deps: Deps) {
  const brain = brainFor(deps.llm);

  async function eventConvs(userId: string, eventId: string) {
    const rows = await prisma.conversation.findMany({ where: { userId, eventId, recording: { status: 'done' } }, orderBy: { startedAt: 'desc' } });
    return rows.map(toWire).filter((c): c is Conversation => c !== null);
  }

  const eventWire = (e: Awaited<ReturnType<typeof prisma.event.findFirstOrThrow>>, convs: Conversation[]) => {
    const d = readDetails(e.details);
    const agreed = convs.filter((c): c is Agreed => c.decision === 'agreed');
    const ranking = d.ranking;
    const fresh = !!ranking && !!e.goal && ranking.goal === e.goal && ranking.key === rankingKey(e.goal, agreed);
    return {
      id: e.id,
      title: e.title,
      startsAt: e.startsAt.getTime(),
      endsAt: e.endsAt.getTime(),
      venue: e.venue,
      city: e.city,
      url: e.url,
      source: e.source,
      goal: e.goal,
      brief: d.brief ?? null,
      prep: d.prep ?? null,
      ranking: ranking ?? null,
      rankingStale: !fresh && !!e.goal && agreed.length > 0,
      counts: { agreed: agreed.length, notRecorded: convs.length - agreed.length },
    };
  };

  /** The window in which "I'm attending" can be turned on. */
  const canAttend = (e: { startsAt: Date; endsAt: Date }) => Date.now() >= e.startsAt.getTime() - ATTEND_OPENS_MS && Date.now() <= e.endsAt.getTime() + ATTEND_GRACE_MS;

  // ---------- Events ----------
  r.get('/v1/events', async (req) => {
    const att = await attendingEvent(req.userId);
    const evs = await prisma.event.findMany({ where: { userId: req.userId }, orderBy: { startsAt: 'desc' } });
    const out = [];
    for (const e of evs) {
      const convs = await eventConvs(req.userId, e.id);
      if (convs.length === 0 && e.source === 'auto') continue;
      const w = eventWire(e, convs);
      const top = w.ranking?.ranked[0];
      const topConv = top && convs.find((c) => c.id === top.conversationId);
      out.push({
        ...w,
        attending: att?.event.id === e.id,
        canAttend: canAttend(e),
        prep: undefined,
        top: top && topConv && topConv.decision === 'agreed' ? { conversationId: top.conversationId, title: topConv.title, reason: top.reason } : null,
        openPromises: convs.reduce((n, c) => n + (c.decision === 'agreed' ? (c.contact?.promises.filter((p) => !p.done).length ?? 0) : 0), 0),
      });
    }
    return out;
  });

  r.get('/v1/events/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const e = await prisma.event.findFirst({ where: { id, userId: req.userId } });
    if (!e) return reply.code(404).send({ error: 'not_found' });
    const convs = await eventConvs(req.userId, e.id);
    // Backfill contact cards for conversations recorded before the agent existed.
    if (brain.vendor) {
      for (const c of convs) {
        if (c.decision === 'agreed' && c.contact === null) {
          void (async () => {
            const card = await contactCard(brain, c.transcript, await profileOf(req.userId));
            if (card) await updatePayload(c.id, (p) => ({ ...p, contact: card }));
          })().catch(() => undefined);
        }
      }
    }
    const att = await attendingEvent(req.userId);
    return { ...eventWire(e, convs), attending: att?.event.id === e.id, canAttend: canAttend(e), conversations: convs };
  });

  /** "I'm attending this event": new conversations go here until the user leaves (or it expires). */
  r.post('/v1/events/:id/attend', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { attending } = z.object({ attending: z.boolean() }).parse(req.body);
    const e = await prisma.event.findFirst({ where: { id, userId: req.userId } });
    if (!e) return reply.code(404).send({ error: 'not_found' });
    if (attending && !canAttend(e)) return reply.code(409).send({ error: 'not_now' });
    await setAttending(req.userId, id, attending);
    await logEvent('event_attend', { userId: req.userId, data: { on: attending } });
    return { attending };
  });

  r.post('/v1/events', async (req) => {
    const b = EventBody.parse(req.body);
    const e = await prisma.event.create({
      data: {
        userId: req.userId,
        title: b.title,
        startsAt: new Date(b.startsAt),
        endsAt: new Date(Math.max(b.endsAt, b.startsAt)),
        venue: b.venue,
        city: b.city,
        url: b.url,
        source: b.source,
        calendarId: b.calendarId,
        goal: b.goal ?? null,
        details: b.brief ? writeDetails({ brief: b.brief }) : null,
      },
    });
    await adoptConversations(req.userId, e.id);
    await logEvent('event_created', { userId: req.userId, data: { source: b.source } });
    return { id: e.id };
  });

  r.patch('/v1/events/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const e = await prisma.event.findFirst({ where: { id, userId: req.userId } });
    if (!e) return reply.code(404).send({ error: 'not_found' });
    const b = EventPatch.parse(req.body);
    const d = readDetails(e.details);
    await prisma.event.update({
      where: { id },
      data: {
        title: b.title,
        startsAt: b.startsAt === undefined ? undefined : new Date(b.startsAt),
        endsAt: b.endsAt === undefined ? undefined : new Date(b.endsAt),
        venue: b.venue,
        city: b.city,
        url: b.url,
        source: b.source,
        calendarId: b.calendarId,
        goal: b.goal === undefined ? undefined : b.goal,
        details: b.brief ? writeDetails({ ...d, brief: b.brief, prep: undefined }) : undefined,
      },
    });
    if (b.startsAt !== undefined || b.endsAt !== undefined || b.source) await adoptConversations(req.userId, id);
    return { id };
  });

  r.delete('/v1/events/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const e = await prisma.event.findFirst({ where: { id, userId: req.userId } });
    if (!e) return reply.code(404).send({ error: 'not_found' });
    await prisma.event.delete({ where: { id } }); // conversations stay, eventId -> null
    return reply.code(204).send();
  });

  /** Event finder agent: candidates only. The client saves the one the user picks. */
  r.post('/v1/events/find', async (req) => {
    const b = z
      .object({
        at: z.number(),
        tz: z.string().max(60).optional(),
        calendar: z.object({ title: z.string().max(300), startsAt: z.number(), endsAt: z.number(), location: z.string().max(300).optional() }).optional(),
        url: z.string().url().max(500).optional(),
        query: z.string().max(300).optional(),
        city: z.string().max(100).optional(),
      })
      .parse(req.body);
    const candidates = await findEvent(brain, b);
    await logEvent('event_find', { userId: req.userId, data: { candidates: candidates.length, withUrl: !!b.url, withCalendar: !!b.calendar } });
    return { candidates };
  });

  /**
   * Discover agent, progressive: starts parallel search lanes and returns a job id at once.
   * Poll GET /v1/events/discover/:job; events appear as each lane finishes. "page" > 1 with
   * `exclude` (titles/URLs already shown) finds more.
   */
  r.post('/v1/events/discover', async (req) => {
    const b = z
      .object({
        city: z.string().min(1).max(100),
        from: z.number(),
        to: z.number(),
        fields: z.array(z.string()).max(6).default([]).transform((xs) => xs.filter((x) => [...INDUSTRIES, ...TOPICS].includes(x as never))),
        keywords: z.string().max(200).default(''),
        tz: z.string().max(60).optional(),
        page: z.number().int().min(1).max(5).default(1),
        exclude: z.array(z.string().max(300)).max(80).default([]),
      })
      .refine((x) => x.to > x.from && x.to - x.from <= 62 * 86_400_000, 'window')
      .parse(req.body);
    const job = startDiscover(brain, req.userId, b, b.exclude, b.page);
    await logEvent('event_find', { userId: req.userId, data: { mode: 'discover', page: b.page, fields: b.fields.length, keywords: !!b.keywords } });
    return { job: job.id };
  });

  r.get('/v1/events/discover/:job', async (req, reply) => {
    const { job } = req.params as { job: string };
    const j = getDiscover(job, req.userId);
    if (!j) return reply.code(404).send({ error: 'not_found' });
    return { events: j.events, lanes: j.lanes, done: j.done, page: j.page, elapsedMs: Date.now() - j.startedAt };
  });

  // ---------- Discover catalog (weekly scout) ----------
  /** Upcoming events in the user's city from the scout's catalog. Starts a scan if the city is due. */
  r.get('/v1/discover', async (req) => {
    const q = req.query as { city?: string; tz?: string };
    const me = (await profileOf(req.userId)) as Awaited<ReturnType<typeof profileOf>> & { city?: string };
    const city = (q.city ?? me.city ?? '').trim();
    if (!city) return { city: '', events: [], scannedAt: null, scanning: false };
    const key = cityKey(city);
    if (await scanDue(city)) void scanCity(brain, city, { tz: q.tz });
    const [scan, rows, mine] = await Promise.all([
      prisma.cityScan.findUnique({ where: { city: key } }),
      prisma.cityEvent.findMany({ where: { city: key, endsAt: { gte: new Date() } }, orderBy: { startsAt: 'asc' }, take: 60 }),
      prisma.event.findMany({ where: { userId: req.userId, startsAt: { gte: new Date(Date.now() - 86_400_000) } }, select: { id: true, url: true, title: true } }),
    ]);
    const topics = new Set((me.topics ?? []).map((x) => x.toLowerCase()));
    const industries = (me.industries ?? []).map((x) => x.toLowerCase());
    return {
      city,
      scannedAt: scan?.scannedAt?.getTime() ?? null,
      scanning: isScanning(city),
      events: dedupeEvents(rows).map((e) => {
        const brief = e.brief as { topics?: string[]; theme?: string; summary?: string };
        const planned = mine.find((m) => (e.url && m.url === e.url) || m.title === e.title);
        return {
          id: e.id,
          title: e.title,
          startsAt: e.startsAt.getTime(),
          endsAt: e.endsAt.getTime(),
          venue: e.venue,
          url: e.url,
          imageUrl: e.imageUrl,
          organizer: e.organizer,
          confidence: e.confidence,
          theme: brief.theme ?? '',
          summary: brief.summary ?? '',
          topics: brief.topics ?? [],
          // "For you": two of the user's topics, or one of their industries named in the event.
          matches: (() => {
            const hit = (brief.topics ?? []).filter((t) => topics.has(t.toLowerCase()));
            const text = `${e.title} ${brief.theme ?? ''} ${brief.summary ?? ''}`.toLowerCase();
            const ind = (me.industries ?? []).filter((x, k) => text.includes(industries[k]!));
            return hit.length >= 2 || ind.length ? [...ind, ...hit] : [];
          })(),
          plannedEventId: planned?.id ?? null,
        };
      }),
    };
  });

  /** Search the city again now (at most once an hour per city). */
  r.post('/v1/discover/refresh', async (req, reply) => {
    const { city, tz } = z.object({ city: z.string().min(1).max(100), tz: z.string().max(60).optional() }).parse(req.body);
    const scan = await prisma.cityScan.findUnique({ where: { city: cityKey(city) } });
    if (isScanning(city)) return { scanning: true };
    if (scan?.scannedAt && Date.now() - scan.scannedAt.getTime() < 3600_000) return reply.code(429).send({ error: 'recently_scanned', scannedAt: scan.scannedAt.getTime() });
    void scanCity(brain, city, { tz });
    return { scanning: true };
  });

  /** "Plan to go": a catalog event becomes one of the user's events (with its brief). */
  r.post('/v1/discover/:id/plan', async (req, reply) => {
    const { id } = req.params as { id: string };
    const e = await prisma.cityEvent.findUnique({ where: { id } });
    if (!e) return reply.code(404).send({ error: 'not_found' });
    const existing = await prisma.event.findFirst({ where: { userId: req.userId, OR: [...(e.url ? [{ url: e.url }] : []), { title: e.title, startsAt: e.startsAt }] } });
    if (existing) return { id: existing.id };
    const brief = e.brief as Record<string, unknown> & { suggestedGoal?: string };
    const { suggestedGoal, ...rest } = brief;
    const created = await prisma.event.create({
      data: {
        userId: req.userId,
        title: e.title,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        venue: e.venue || null,
        url: e.url || null,
        source: 'web',
        goal: suggestedGoal && (GOALS as readonly string[]).includes(suggestedGoal) ? suggestedGoal : null,
        details: writeDetails({ brief: Brief.parse(rest) }),
      },
    });
    await logEvent('event_created', { userId: req.userId, data: { source: 'discover' } });
    return { id: created.id };
  });

  /** Ranking agent: recompute for the event's goal (PRD N4). */
  r.post('/v1/events/:id/rank', async (req, reply) => {
    const { id } = req.params as { id: string };
    const e = await prisma.event.findFirst({ where: { id, userId: req.userId } });
    if (!e) return reply.code(404).send({ error: 'not_found' });
    if (!e.goal) return reply.code(409).send({ error: 'goal_required' });
    const convs = (await eventConvs(req.userId, id)).filter((c): c is Agreed => c.decision === 'agreed');
    const ranking = await rankEvent(
      brain,
      e.goal,
      convs.map((c) => ({ id: c.id, title: c.title, transcript: c.transcript, contact: c.contact, summary: c.summary.kind === 'points' ? [...c.summary.who, ...c.summary.discussed, ...c.summary.followUp].map((p) => p.text).join(' ') : '' })),
    );
    await prisma.event.update({ where: { id }, data: { details: writeDetails({ ...readDetails(e.details), ranking }) } });
    await logEvent('ranking', { userId: req.userId, data: { ranked: ranking.ranked.length, notEnough: ranking.notEnough.length, by: ranking.by } });
    return ranking;
  });

  /** Pre-event prep agent. */
  r.post('/v1/events/:id/prep', async (req, reply) => {
    const { id } = req.params as { id: string };
    const e = await prisma.event.findFirst({ where: { id, userId: req.userId } });
    if (!e) return reply.code(404).send({ error: 'not_found' });
    const d = readDetails(e.details);
    const prep = await prepEvent(brain, { title: e.title, goal: e.goal ?? '', brief: d.brief ?? null }, await profileOf(req.userId));
    if (!prep) return reply.code(503).send({ error: 'no_model' });
    await prisma.event.update({ where: { id }, data: { details: writeDetails({ ...d, prep }) } });
    return prep;
  });

  // ---------- Conversations: move, follow-ups, promises ----------
  r.put('/v1/conversations/:id/event', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { eventId } = z.object({ eventId: z.string().nullable() }).parse(req.body);
    const c = await prisma.conversation.findFirst({ where: { id, userId: req.userId } });
    if (!c) return reply.code(404).send({ error: 'not_found' });
    if (eventId && !(await prisma.event.findFirst({ where: { id: eventId, userId: req.userId } }))) return reply.code(404).send({ error: 'event_not_found' });
    await prisma.conversation.update({ where: { id }, data: { eventId } });
    await pruneEmptyAuto(req.userId);
    return { id, eventId };
  });

  /** Follow-up drafter (PRD N5). */
  r.post('/v1/conversations/:id/followup', async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = z.object({ channel: z.enum(['linkedin', 'email', 'whatsapp']), language: z.enum(['en', 'fr']).default('en') }).parse(req.body);
    const row = await prisma.conversation.findFirst({ where: { id, userId: req.userId, decision: 'agreed' }, include: { event: true } });
    if (!row?.payload) return reply.code(404).send({ error: 'not_found' });
    const p = decryptJson<Payload>(row.payload);
    const draft = await draftFollowUp(brain, {
      channel: b.channel,
      language: b.language,
      me: await profileOf(req.userId),
      eventTitle: row.event?.title ?? '',
      goal: row.event?.goal ?? '',
      contact: p.contact ?? null,
      transcript: p.transcript ?? [],
      summary: summaryText(p),
    });
    await updatePayload(id, (x) => ({ ...x, drafts: [draft, ...(x.drafts ?? []).filter((d) => d.channel !== draft.channel)].slice(0, 3) }));
    await logEvent('followup_drafted', { userId: req.userId, conversationId: id, data: { channel: b.channel, chars: draft.text.length, limit: LIMITS[b.channel] } });
    return draft;
  });

  /** PRD metric: drafted follow-ups sent within 24 h. */
  r.post('/v1/conversations/:id/followup/sent', async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = z.object({ channel: z.enum(['linkedin', 'email', 'whatsapp']), edited: z.boolean().default(false) }).parse(req.body);
    const row = await prisma.conversation.findFirst({ where: { id, userId: req.userId, decision: 'agreed' }, select: { id: true, startedAt: true } });
    if (!row) return reply.code(404).send({ error: 'not_found' });
    await logEvent('followup_sent', { userId: req.userId, conversationId: id, data: { channel: b.channel, edited: b.edited, hoursAfter: Math.round((Date.now() - row.startedAt.getTime()) / 3600_000) } });
    return reply.code(204).send();
  });

  r.get('/v1/promises', async (req) => {
    const rows = await prisma.conversation.findMany({ where: { userId: req.userId, decision: 'agreed', payload: { not: null } }, orderBy: { startedAt: 'desc' }, include: { event: { select: { id: true, title: true, startsAt: true } } } });
    return rows.flatMap((r2) => {
      const p = decryptJson<Payload>(r2.payload!);
      return (p.contact?.promises ?? []).map((pr, index) => ({
        conversationId: r2.id,
        index,
        title: p.title ?? '',
        who: p.contact?.name ?? '',
        eventId: r2.event?.id ?? null,
        eventTitle: r2.event?.title ?? '',
        startedAt: r2.startedAt.getTime(),
        ...pr,
      }));
    });
  });

  r.put('/v1/conversations/:id/promises/:index', async (req, reply) => {
    const { id, index } = req.params as { id: string; index: string };
    const { done } = z.object({ done: z.boolean() }).parse(req.body);
    const row = await prisma.conversation.findFirst({ where: { id, userId: req.userId, decision: 'agreed' }, select: { id: true } });
    if (!row) return reply.code(404).send({ error: 'not_found' });
    const i = Number(index);
    const next = await updatePayload(id, (p) => {
      const pr = p.contact?.promises ?? [];
      if (!p.contact || !pr[i]) return p;
      return { ...p, contact: { ...p.contact, promises: pr.map((x, k) => (k === i ? { ...x, done } : x)) } };
    });
    if (!next?.contact?.promises[i]) return reply.code(404).send({ error: 'not_found' });
    return next.contact.promises[i];
  });

  // ---------- Ask NetBadge ----------
  /** Streamed (server-sent events): step / delta / done / error. Closing the connection stops the agent. */
  r.post('/v1/ask/stream', async (req, reply) => {
    const b = z
      .object({ question: z.string().min(1).max(500), history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(4000) })).max(16).default([]) })
      .parse(req.body);
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    const ac = new AbortController();
    res.on('close', () => ac.abort());
    const send = (e: AskEvent) => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify(e)}\n\n`);
    };
    let citations = 0;
    try {
      await askStream(brain, req.userId, b.question, b.history, (e) => {
        if (e.type === 'done') citations = e.answer.citations.length;
        send(e);
      }, ac.signal);
    } catch (e) {
      if (!ac.signal.aborted) send({ type: 'error', message: 'NetBadge could not answer right now. Try again.' });
      req.log.warn({ err: (e as Error).message }, 'ask stream failed');
    } finally {
      if (!res.writableEnded) res.end();
      await logEvent('ask', { userId: req.userId, data: { citations, streamed: true, stopped: ac.signal.aborted } });
    }
  });

  /** Thumbs up/down on an answer: a number only (FR22). */
  r.post('/v1/ask/feedback', async (req, reply) => {
    const { up } = z.object({ up: z.boolean() }).parse(req.body);
    await logEvent('ask_feedback', { userId: req.userId, data: { up } });
    return reply.code(204).send();
  });

  r.post('/v1/ask', async (req) => {
    const b = z
      .object({ question: z.string().min(1).max(500), history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(4000) })).max(12).default([]) })
      .parse(req.body);
    const a = await ask(brain, req.userId, b.question, b.history);
    await logEvent('ask', { userId: req.userId, data: { citations: a.citations.length, steps: a.steps.length } });
    return a;
  });
}
