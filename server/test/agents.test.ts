import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32 } from 'node:zlib';

import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Brain } from '../src/agents/brain.js';
import { contactCard } from '../src/agents/contact.js';
import { draftFollowUp } from '../src/agents/followup.js';
import { rankEvent } from '../src/agents/rank.js';
import { buildApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { RulesLlm } from '../src/providers/llm.js';
import { AGREED, ScriptStt } from './doubles.js';

const fake = (out: Record<string, unknown>): Brain => ({ vendor: null, model: 'fake', fast: 'fake', fake: (name) => out[name] });
const none: Brain = { vendor: null, model: '', fast: '' };

describe('contact card agent: only what the transcript says', () => {
  it('keeps grounded items, drops invented ones and the user’s own words as "needs"', async () => {
    const c = await contactCard(
      fake({
        contact: {
          me: 'Speaker A',
          name: 'Karim',
          role: 'payments startup',
          company: '',
          needs: [
            { text: 'Merchant onboarding is slow', quote: 'onboarding merchants. Every shop wants a visit' },
            { text: 'Needs funding', quote: 'we need two million dirhams to grow' },
            { text: 'Trade associations', quote: 'Have you tried working through the trade associations?' },
          ],
          offers: [],
          promises: [{ by: 'me', text: 'Send the incubator link', quote: 'I will send it tonight.', due: 'tonight' }],
          email: 'karim@example.com',
          linkedin: '',
          phone: '',
        },
      }),
      AGREED,
      { name: 'Ihab' },
    );
    expect(c).not.toBeNull();
    expect(c!.me).toBe('Speaker A');
    expect(c!.name).toBe(''); // never said out loud
    expect(c!.email).toBe('');
    expect(c!.role).toBe('payments startup');
    expect(c!.needs.map((n) => n.text)).toEqual(['Merchant onboarding is slow']);
    expect(c!.promises).toHaveLength(1);
    expect(c!.promises[0]).toMatchObject({ by: 'me', due: 'tonight', done: false, t: 340 });
  });

  it('returns null without a model', async () => {
    expect(await contactCard(none, AGREED, {})).toBeNull();
  });
});

describe('ranking agent: evidence over assertion, abstain rather than guess', () => {
  const items = [
    { id: 'c1', title: 'Payments founder', transcript: AGREED, contact: null, summary: '' },
    { id: 'c2', title: 'Other', transcript: AGREED, contact: null, summary: '' },
    { id: 'c3', title: 'Thin', transcript: AGREED.slice(0, 3), contact: null, summary: '' },
  ];

  it('ranks only with a real quote; the rest is "not enough to rank"', async () => {
    const r = await rankEvent(
      fake({
        ranking: {
          ranked: [
            { conversationId: 'c1', score: 90, reason: 'Starting a retail pilot', quote: 'We start a pilot with two retailers next month' },
            { conversationId: 'c2', score: 95, reason: 'Wants to invest', quote: 'I would love to invest in your company' },
          ],
          notEnough: [],
        },
      }),
      'Find customers',
      items,
    );
    expect(r.ranked.map((x) => x.conversationId)).toEqual(['c1']);
    expect(r.ranked[0]!.t).toBe(220);
    expect(r.notEnough.sort()).toEqual(['c2', 'c3']);
  });

  it('never invents an order without a model', async () => {
    const r = await rankEvent(none, 'Find customers', items);
    expect(r.ranked).toEqual([]);
    expect(r.by).toBe('none');
  });
});

describe('follow-up drafter: the detail must be real', () => {
  const input = { channel: 'linkedin' as const, language: 'en' as const, me: { name: 'Ihab' }, eventTitle: 'Demo Day', goal: 'Find customers', contact: null, transcript: AGREED, summary: '' };

  it('uses the model draft when its detail is in the transcript, within the LinkedIn limit', async () => {
    const d = await draftFollowUp(fake({ followup: { subject: '', text: 'Hi! '.repeat(120), detailQuote: 'pilot with two retailers next month' } }), input);
    expect(d.detailQuote).toBe('pilot with two retailers next month');
    expect(d.text.length).toBeLessThanOrEqual(300);
    expect(d.t).toBe(220);
  });

  it('falls back to a template when the detail is invented', async () => {
    const d = await draftFollowUp(fake({ followup: { subject: '', text: 'Congrats on your Series A', detailQuote: 'we just closed our Series A' } }), input);
    expect(d.text).not.toContain('Series A');
    expect(d.text).toContain('Demo Day');
  });
});

describe('events API (rules mode)', () => {
  let app: FastifyInstance;
  let audio: Buffer;
  let token: string;
  const auth = () => ({ authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await buildApp({ stt: new ScriptStt([AGREED]), llm: new RulesLlm() });
    const wav = path.join(tmpdir(), 'nb-agents.wav');
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=duration=3', wav]);
    audio = readFileSync(wav);
    token = (await app.inject({ method: 'POST', url: '/v1/auth/register' })).json<{ token: string }>().token;
  });
  afterAll(() => app.close());

  async function record(startedAt: number) {
    const b = '----nb' + startedAt;
    const payload = Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="audio"; filename="r.wav"\r\nContent-Type: audio/wav\r\n\r\n`), audio, Buffer.from(`\r\n--${b}--\r\n`)]);
    const qs = `clientUploadId=a-${startedAt}&startedAt=${startedAt}&source=phone&crc32=${crc32(audio).toString(16).padStart(8, '0')}`;
    const res = await app.inject({ method: 'POST', url: `/v1/recordings?${qs}`, headers: { ...auth(), 'content-type': `multipart/form-data; boundary=${b}` }, payload });
    const id = res.json<{ id: string }>().id;
    for (let i = 0; i < 200; i++) {
      const r = (await app.inject({ method: 'GET', url: `/v1/recordings/${id}`, headers: auth() })).json<{ status: string; conversationId: string }>();
      if (r.status === 'done') return r.conversationId;
      await new Promise((x) => setTimeout(x, 30));
    }
    throw new Error('timeout');
  }

  it('groups nearby conversations into one event, then into the event the user names', async () => {
    const t0 = Date.parse('2026-11-20T18:00:00Z');
    const a = await record(t0);
    const b = await record(t0 + 40 * 60_000);
    const far = await record(t0 + 2 * 24 * 3600_000);
    let events = (await app.inject({ method: 'GET', url: '/v1/events', headers: auth() })).json<{ id: string; source: string; counts: { agreed: number } }[]>();
    expect(events).toHaveLength(2);
    expect(events.find((e) => e.counts.agreed === 2)?.source).toBe('auto');

    const created = await app.inject({
      method: 'POST',
      url: '/v1/events',
      headers: auth(),
      payload: { title: 'Demo Day', startsAt: t0 - 3600_000, endsAt: t0 + 3 * 3600_000, source: 'web', goal: 'Find customers', brief: { theme: 'Fintech demo day', sources: [{ title: 'Luma', url: 'https://lu.ma/x' }] } },
    });
    expect(created.statusCode).toBe(200);
    const id = created.json<{ id: string }>().id;
    events = (await app.inject({ method: 'GET', url: '/v1/events', headers: auth() })).json();
    expect(events).toHaveLength(2); // the emptied auto event is gone
    const detail = (await app.inject({ method: 'GET', url: `/v1/events/${id}`, headers: auth() })).json<{ conversations: { id: string }[]; brief: { theme: string }; rankingStale: boolean }>();
    expect(detail.conversations.map((c) => c.id).sort()).toEqual([a, b].sort());
    expect(detail.brief.theme).toBe('Fintech demo day');
    expect(detail.rankingStale).toBe(true);
    expect(detail.conversations.map((c) => c.id)).not.toContain(far);

    const rank = (await app.inject({ method: 'POST', url: `/v1/events/${id}/rank`, headers: auth() })).json<{ ranked: unknown[]; notEnough: string[] }>();
    expect(rank.ranked).toEqual([]); // rules mode abstains
    expect(rank.notEnough).toHaveLength(2);

    const draft = (await app.inject({ method: 'POST', url: `/v1/conversations/${a}/followup`, headers: auth(), payload: { channel: 'email', language: 'fr' } })).json<{ subject: string; text: string }>();
    expect(draft.subject).toContain('Demo Day');
    expect(draft.text).toContain('Bonjour');
    expect((await app.inject({ method: 'POST', url: `/v1/conversations/${a}/followup/sent`, headers: auth(), payload: { channel: 'email' } })).statusCode).toBe(204);

    const moved = await app.inject({ method: 'PUT', url: `/v1/conversations/${far}/event`, headers: auth(), payload: { eventId: id } });
    expect(moved.statusCode).toBe(200);
  });

  it('answers questions from the user’s own conversations with real citations', async () => {
    const a = (await app.inject({ method: 'POST', url: '/v1/ask', headers: auth(), payload: { question: 'Who is starting a pilot with retailers?' } })).json<{ citations: { quote: string }[] }>();
    expect(a.citations.length).toBeGreaterThan(0);
    expect(a.citations[0]!.quote).toMatch(/retailers/);
  });

  it('keeps users apart', async () => {
    const other = (await app.inject({ method: 'POST', url: '/v1/auth/register' })).json<{ token: string }>().token;
    const evs = (await app.inject({ method: 'GET', url: '/v1/events', headers: { authorization: `Bearer ${other}` } })).json<unknown[]>();
    expect(evs).toEqual([]);
  });
});

afterAll(() => prisma.$disconnect());

describe('discover job (rules mode: no web search)', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await buildApp({ stt: new ScriptStt([AGREED]), llm: new RulesLlm() });
  });
  afterAll(() => app.close());

  it('starts at once, reports every lane, finishes, and is private to its user', async () => {
    const t = (await app.inject({ method: 'POST', url: '/v1/auth/register' })).json<{ token: string }>().token;
    const now = Date.now();
    const start = await app.inject({ method: 'POST', url: '/v1/events/discover', headers: { authorization: `Bearer ${t}` }, payload: { city: 'Rabat', from: now, to: now + 7 * 86_400_000 } });
    expect(start.statusCode).toBe(200);
    const { job } = start.json<{ job: string }>();
    let r = { done: false, lanes: [] as { status: string }[], events: [] as unknown[] };
    for (let i = 0; i < 50 && !r.done; i++) {
      r = (await app.inject({ method: 'GET', url: `/v1/events/discover/${job}`, headers: { authorization: `Bearer ${t}` } })).json();
      await new Promise((x) => setTimeout(x, 20));
    }
    expect(r.done).toBe(true);
    expect(r.lanes).toHaveLength(4);
    expect(r.events).toEqual([]);
    const other = (await app.inject({ method: 'POST', url: '/v1/auth/register' })).json<{ token: string }>().token;
    expect((await app.inject({ method: 'GET', url: `/v1/events/discover/${job}`, headers: { authorization: `Bearer ${other}` } })).statusCode).toBe(404);
  });
});

import { partialAnswer } from '../src/agents/ask.js';

describe('Ask streaming', () => {
  it('reads the answer from partial JSON, escapes included', () => {
    expect(partialAnswer('{"answ')).toBe('');
    expect(partialAnswer('{"answer":"Send the de')).toBe('Send the de');
    expect(partialAnswer('{"answer":"She said \\"yes\\"\\nThen')).toBe('She said "yes"\nThen');
    expect(partialAnswer('{"answer":"Done.","citations":[]}')).toBe('Done.');
  });

  it('streams step, deltas and done over server-sent events', async () => {
    const app = await buildApp({ stt: new ScriptStt([AGREED]), llm: new RulesLlm() });
    const t = (await app.inject({ method: 'POST', url: '/v1/auth/register' })).json<{ token: string }>().token;
    const res = await app.inject({ method: 'POST', url: '/v1/ask/stream', headers: { authorization: `Bearer ${t}` }, payload: { question: 'Who did I meet?' } });
    expect(res.headers['content-type']).toContain('text/event-stream');
    const events = res.body
      .split('\n\n')
      .filter((x) => x.startsWith('data: '))
      .map((x) => JSON.parse(x.slice(6)) as { type: string });
    expect(events.at(-1)?.type).toBe('done');
    expect(events.some((e) => e.type === 'delta')).toBe(true);
    expect((await app.inject({ method: 'POST', url: '/v1/ask/feedback', headers: { authorization: `Bearer ${t}` }, payload: { up: true } })).statusCode).toBe(204);
    await app.close();
  });
});

describe('discover catalog (weekly scout)', () => {
  it('lists upcoming events in the user city, flags interests, and plans one once', async () => {
    const app = await buildApp({ stt: new ScriptStt([AGREED]), llm: new RulesLlm() });
    const t = (await app.inject({ method: 'POST', url: '/v1/auth/register' })).json<{ token: string }>().token;
    const h = { authorization: `Bearer ${t}` };
    await app.inject({ method: 'PUT', url: '/v1/profile', headers: h, payload: { name: 'Test', city: 'Testville', industries: ['Fintech'], topics: ['AI', 'Product'] } });
    const soon = Date.now() + 2 * 86_400_000;
    await prisma.cityEvent.deleteMany({ where: { city: 'testville' } });
    await prisma.cityEvent.createMany({
      data: [
        { city: 'testville', key: 'a', title: 'AI founders night', startsAt: new Date(soon), endsAt: new Date(soon + 3 * 3600_000), url: 'https://example.com/a', lane: 'community', brief: { theme: 'AI', topics: ['AI', 'Product'], suggestedGoal: 'Find partners', sources: [] } },
        { city: 'testville', key: 'b', title: 'Past meetup', startsAt: new Date(Date.now() - 5 * 86_400_000), endsAt: new Date(Date.now() - 5 * 86_400_000), lane: 'community', brief: { topics: [] } },
      ],
    });
    await prisma.cityScan.upsert({ where: { city: 'testville' }, create: { city: 'testville', scannedAt: new Date() }, update: { scannedAt: new Date(), status: 'idle' } });

    const d = (await app.inject({ method: 'GET', url: '/v1/discover', headers: h })).json<{ city: string; events: { id: string; title: string; matches: string[]; plannedEventId: string | null }[] }>();
    expect(d.city).toBe('Testville');
    expect(d.events.map((e) => e.title)).toEqual(['AI founders night']);
    expect(d.events[0]!.matches).toEqual(['AI', 'Product']);
    expect(d.events[0]!.plannedEventId).toBeNull();

    const p1 = (await app.inject({ method: 'POST', url: `/v1/discover/${d.events[0]!.id}/plan`, headers: h })).json<{ id: string }>();
    const p2 = (await app.inject({ method: 'POST', url: `/v1/discover/${d.events[0]!.id}/plan`, headers: h })).json<{ id: string }>();
    expect(p2.id).toBe(p1.id);
    const ev = (await app.inject({ method: 'GET', url: `/v1/events/${p1.id}`, headers: h })).json<{ goal: string; source: string; brief: { theme: string } }>();
    expect(ev).toMatchObject({ goal: 'Find partners', source: 'web' });
    expect(ev.brief.theme).toBe('AI');
    const again = (await app.inject({ method: 'GET', url: '/v1/discover', headers: h })).json<{ events: { plannedEventId: string | null }[] }>();
    expect(again.events[0]!.plannedEventId).toBe(p1.id);
    await app.close();
  });
});

import { dedupeEvents } from '../src/agents/scout.js';

describe('scout dedupe', () => {
  it('merges the same event found twice (link, venue or title), keeps the one with a flyer', () => {
    const d = new Date('2026-12-01T17:00:00Z');
    const base = { startsAt: d, url: '', imageUrl: '', confidence: 'medium', venue: '' };
    const out = dedupeEvents([
      { ...base, title: 'Masterclass Agile approach — Technopark Rabat', venue: 'Technopark Rabat, Rabat' },
      { ...base, title: 'Approche Agile : de l’idée à la valeur', venue: 'Technopark Rabat', imageUrl: 'https://x/y.jpg' },
      { ...base, title: 'AI founders night', url: 'https://lu.ma/a' },
      { ...base, title: 'AI Founders Night Rabat', url: 'https://lu.ma/b' },
      { ...base, title: 'Other event', startsAt: new Date('2026-12-02T17:00:00Z') },
    ]);
    expect(out).toHaveLength(3);
    expect(out[0]!.imageUrl).toBe('https://x/y.jpg');
  });
});

describe("I'm attending", () => {
  it('sends new conversations to the event while checked in, not after leaving; refuses far-future events', async () => {
    const app = await buildApp({ stt: new ScriptStt([AGREED]), llm: new RulesLlm() });
    const t = (await app.inject({ method: 'POST', url: '/v1/auth/register' })).json<{ token: string }>().token;
    const h = { authorization: `Bearer ${t}` };
    const wav = path.join(tmpdir(), 'nb-attend.wav');
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=duration=2', wav]);
    const audio = readFileSync(wav);
    const record = async (startedAt: number) => {
      const b = '----nb' + startedAt;
      const payload = Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="audio"; filename="r.wav"\r\nContent-Type: audio/wav\r\n\r\n`), audio, Buffer.from(`\r\n--${b}--\r\n`)]);
      const qs = `clientUploadId=att-${startedAt}&startedAt=${startedAt}&source=phone&crc32=${crc32(audio).toString(16).padStart(8, '0')}`;
      const id = (await app.inject({ method: 'POST', url: `/v1/recordings?${qs}`, headers: { ...h, 'content-type': `multipart/form-data; boundary=${b}` }, payload })).json<{ id: string }>().id;
      for (let i = 0; i < 200; i++) {
        const r = (await app.inject({ method: 'GET', url: `/v1/recordings/${id}`, headers: h })).json<{ status: string; conversationId: string }>();
        if (r.status === 'done') return r.conversationId;
        await new Promise((x) => setTimeout(x, 30));
      }
      throw new Error('timeout');
    };
    const now = Date.now();
    // Listed for later tonight, but the user checks in now.
    const ev = (await app.inject({ method: 'POST', url: '/v1/events', headers: h, payload: { title: 'Pitch night', startsAt: now + 5 * 3600_000, endsAt: now + 8 * 3600_000, source: 'manual' } })).json<{ id: string }>().id;
    expect((await app.inject({ method: 'POST', url: `/v1/events/${ev}/attend`, headers: h, payload: { attending: true } })).statusCode).toBe(200);
    const list = (await app.inject({ method: 'GET', url: '/v1/events', headers: h })).json<{ id: string; attending: boolean }[]>();
    expect(list.find((x) => x.id === ev)?.attending).toBe(true);

    const c1 = await record(Date.now());
    const detail = (await app.inject({ method: 'GET', url: `/v1/events/${ev}`, headers: h })).json<{ conversations: { id: string }[]; attending: boolean }>();
    expect(detail.conversations.map((c) => c.id)).toContain(c1);

    await app.inject({ method: 'POST', url: `/v1/events/${ev}/attend`, headers: h, payload: { attending: false } });
    const c2 = await record(Date.now() + 2 * 86_400_000);
    const after = (await app.inject({ method: 'GET', url: `/v1/events/${ev}`, headers: h })).json<{ conversations: { id: string }[]; attending: boolean }>();
    expect(after.attending).toBe(false);
    expect(after.conversations.map((c) => c.id)).not.toContain(c2);

    const far = (await app.inject({ method: 'POST', url: '/v1/events', headers: h, payload: { title: 'Next month', startsAt: now + 30 * 86_400_000, endsAt: now + 30 * 86_400_000 + 3600_000, source: 'manual' } })).json<{ id: string }>().id;
    expect((await app.inject({ method: 'POST', url: `/v1/events/${far}/attend`, headers: h, payload: { attending: true } })).statusCode).toBe(409);
    await app.close();
  });
});
