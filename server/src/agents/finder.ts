/**
 * Event finder agent: identifies the event the user was at, without them typing it in.
 * Inputs (all optional): a device calendar entry (title/time/location, sent only after the user taps),
 * a pasted link (Luma, Eventbrite, Meetup, LinkedIn, organizer site), a few words, a city and the time.
 * With OpenAI it searches the web (web_search tool) and reads the link; it returns 1-3 candidates
 * with sources. Nothing is saved until the user picks one.
 */
import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { z } from 'zod/v4';

import { config } from '../config.js';
import { GOALS, TOPICS } from '../lib/vocab.js';
import { think, type Brain } from './brain.js';

export type FindInput = {
  at: number;
  tz?: string;
  calendar?: { title: string; startsAt: number; endsAt: number; location?: string };
  url?: string;
  query?: string;
  city?: string;
};

const Candidate = z.object({
  title: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  venue: z.string(),
  city: z.string(),
  url: z.string(),
  theme: z.string(),
  summary: z.string(),
  organizers: z.array(z.string()),
  speakers: z.array(z.string()),
  topics: z.array(z.string()),
  audience: z.string(),
  suggestedGoal: z.string(),
  sources: z.array(z.object({ title: z.string(), url: z.string() })),
  confidence: z.enum(['high', 'medium', 'low']),
});
const Schema = z.object({ candidates: z.array(Candidate) });

export type Brief = {
  theme: string;
  summary: string;
  organizers: string[];
  speakers: string[];
  topics: string[];
  audience: string;
  sources: { title: string; url: string }[];
};
export type EventCandidate = {
  title: string;
  startsAt: number;
  endsAt: number;
  venue: string;
  city: string;
  url: string;
  suggestedGoal: string;
  confidence: 'high' | 'medium' | 'low';
  brief: Brief;
};

const SYSTEM = `You identify the networking/entrepreneurship event a user attended, so they never type it in.
Use the clues (calendar entry, link, words, city, date/time). Search the web when you can. Prefer official pages (organizer site, Luma, Eventbrite, Meetup, LinkedIn event).
Return 1 to 3 candidates, best first. Only include events whose date matches the time given (same day). If nothing matches, return the calendar entry or the link as the only candidate with confidence "low".
Dates: ISO 8601 with offset. Unknown text fields: "". "theme": one short line. "summary": 2 sentences on what the event is and who attends.
"topics": up to 5 from: ${TOPICS.join(', ')}. "suggestedGoal": one of: ${GOALS.join(', ')} that fits the event, or "".
"sources": the pages you used (title + url). Never invent a URL.`;

const MAX_PAGE = 20_000;

/** Reads a public page as text (for a pasted link). Never sends user data; plain GET. */
export async function pageText(url: string): Promise<string> {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return '';
    const res = await fetch(u, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'NetBadge event finder' }, redirect: 'follow' });
    if (!res.ok) return '';
    const html = (await res.text()).slice(0, 1_500_000);
    const meta = [...html.matchAll(/<meta[^>]+(?:property|name)="(?:og:|twitter:)?(title|description)"[^>]+content="([^"]*)"/gi)].map((m) => `${m[1]}: ${m[2]}`);
    const ld = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]!.trim()).join('\n');
    const text = html
      .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ');
    return [meta.join('\n'), ld, text].join('\n').slice(0, MAX_PAGE);
  } catch {
    return '';
  }
}

const toMs = (s: string, fallback: number) => {
  const n = Date.parse(s);
  return Number.isFinite(n) ? n : fallback;
};

function normalise(c: z.infer<typeof Candidate>, input: FindInput): EventCandidate {
  const start = toMs(c.startsAt, input.calendar?.startsAt ?? input.at);
  const end = Math.max(start, toMs(c.endsAt, input.calendar?.endsAt ?? start + 3 * 3600_000));
  return {
    title: c.title.trim() || input.calendar?.title || 'Untitled event',
    startsAt: start,
    endsAt: end,
    venue: c.venue.trim(),
    city: c.city.trim(),
    url: /^https?:\/\//.test(c.url) ? c.url : (input.url ?? ''),
    suggestedGoal: (GOALS as readonly string[]).includes(c.suggestedGoal) ? c.suggestedGoal : '',
    confidence: c.confidence,
    brief: {
      theme: c.theme.trim(),
      summary: c.summary.trim(),
      organizers: c.organizers.slice(0, 5),
      speakers: c.speakers.slice(0, 8),
      topics: c.topics.filter((t) => (TOPICS as readonly string[]).includes(t)).slice(0, 5),
      audience: c.audience.trim(),
      sources: c.sources.filter((s) => /^https?:\/\//.test(s.url)).slice(0, 6),
    },
  };
}

/** Calendar entry alone, as a candidate (used without a model, or when the web finds nothing). */
export function fromCalendar(input: FindInput): EventCandidate[] {
  if (!input.calendar) return [];
  const c = input.calendar;
  return [
    {
      title: c.title,
      startsAt: c.startsAt,
      endsAt: c.endsAt,
      venue: c.location ?? '',
      city: input.city ?? '',
      url: input.url ?? '',
      suggestedGoal: '',
      confidence: 'medium',
      brief: { theme: '', summary: '', organizers: [], speakers: [], topics: [], audience: '', sources: [] },
    },
  ];
}

export async function findEvent(b: Brain, input: FindInput): Promise<EventCandidate[]> {
  const when = new Date(input.at).toLocaleString('en-GB', { timeZone: input.tz || 'Africa/Casablanca', dateStyle: 'full', timeStyle: 'short' });
  const page = input.url ? await pageText(input.url) : '';
  const clues = [
    `Time: ${when} (${input.tz || 'Africa/Casablanca'})`,
    input.city ? `City: ${input.city}` : '',
    input.calendar ? `Calendar entry: "${input.calendar.title}" ${new Date(input.calendar.startsAt).toISOString()} to ${new Date(input.calendar.endsAt).toISOString()}${input.calendar.location ? ` at ${input.calendar.location}` : ''}` : '',
    input.query ? `User's words: ${input.query}` : '',
    input.url ? `Link: ${input.url}` : '',
    page ? `PAGE TEXT (from the link)\n${page}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  if (b.vendor === 'openai' && config.OPENAI_API_KEY) {
    try {
      const ai = new OpenAI({ apiKey: config.OPENAI_API_KEY });
      const res = await ai.responses.parse({
        model: b.model,
        instructions: SYSTEM,
        input: clues,
        tools: [{ type: 'web_search', search_context_size: 'medium', user_location: { type: 'approximate', country: 'MA', city: input.city || undefined, timezone: input.tz || 'Africa/Casablanca' } }],
        reasoning: { effort: 'low' },
        max_output_tokens: 8000,
        text: { format: zodTextFormat(Schema, 'events') },
      });
      const out = res.output_parsed?.candidates ?? [];
      if (out.length) return out.slice(0, 3).map((c) => normalise(c, input));
    } catch {
      // fall through to the no-web path
    }
  }
  if (b.vendor && (page || input.calendar || input.query)) {
    const d = await think(b, { system: SYSTEM + '\nYou cannot search the web: use only the clues.', user: clues, schema: Schema, name: 'events', maxTokens: 4000 }, { effort: 'low' });
    if (d?.candidates.length) return d.candidates.slice(0, 3).map((c) => normalise(c, input));
  }
  return fromCalendar(input);
}

// ---------- Discover: every event near a place, in a time window, optionally by field/keyword ----------

export type DiscoverInput = { city: string; from: number; to: number; fields: string[]; keywords: string; tz?: string };
export type Discovered = EventCandidate & { imageUrl: string; organizer: string };

const DISCOVER_SYSTEM = `You find networking, startup and business events for an entrepreneur. Search the web thoroughly (Luma, Eventbrite, Meetup, LinkedIn events, incubators, universities, chambers of commerce, organizer sites, news).
Return up to 12 real, upcoming events in the city and date window given, best matches first. Only events with a known date inside the window. Never invent events, dates or URLs.
"url": the event page. "imageUrl": the event's poster/flyer/cover image URL if you saw one, else "". "organizer": main organizer.
Dates: ISO 8601 with offset. Unknown text: "". "theme": one short line. "summary": 2 sentences. "topics": up to 5 from: ${TOPICS.join(', ')}.
"suggestedGoal": one of: ${GOALS.join(', ')} or "". "sources": pages used. "confidence": how sure you are the event and date are real.`;

/**
 * A flyer URL is kept only if it really serves a raster image the app can show:
 * HTTP 200, image/jpeg|png|webp|gif (not SVG, not an HTML error page), and not a tiny icon.
 */
export async function usableImage(url: string): Promise<boolean> {
  if (!/^https:\/\//.test(url)) return false;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'Mozilla/5.0 NetBadge', range: 'bytes=0-65535' }, redirect: 'follow' });
    if (!(res.ok || res.status === 206)) return false;
    const type = (res.headers.get('content-type') ?? '').toLowerCase();
    if (!/^image\/(jpeg|jpg|png|webp|gif|avif)/.test(type)) return false;
    const len = Number(res.headers.get('content-length') ?? 0);
    const total = Number((res.headers.get('content-range') ?? '').split('/')[1] ?? 0);
    const body = new Uint8Array(await res.arrayBuffer());
    const size = total || len || body.length;
    return size >= 8_000; // logos and favicons are smaller than any real flyer
  } catch {
    return false;
  }
}

/** og:image / twitter:image of a public page, resolved to an absolute URL. '' if none. */
export async function pageImage(url: string): Promise<string> {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return '';
    const res = await fetch(u, { signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'NetBadge event finder' }, redirect: 'follow' });
    if (!res.ok) return '';
    const html = (await res.text()).slice(0, 600_000);
    const m =
      html.match(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]+content=["']([^"']+)["']/i) ??
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/i);
    if (!m) return '';
    const img = new URL(m[1]!.replace(/&amp;/g, '&'), res.url).toString();
    return /^https:\/\//.test(img) ? img : '';
  } catch {
    return '';
  }
}

/** Search lanes run in parallel so the first results arrive early. */
export const LANES = [
  { id: 'community', label: 'Luma & Meetup', hint: 'Prefer lu.ma and meetup.com community events, startup meetups and founder nights.' },
  { id: 'ticketing', label: 'Eventbrite & ticketing', hint: 'Prefer Eventbrite and other ticketing pages for business, tech and startup events.' },
  { id: 'ecosystem', label: 'Incubators & universities', hint: 'Prefer incubators, accelerators, universities, chambers of commerce, embassies and startup programmes.' },
  { id: 'social', label: 'LinkedIn & organizers', hint: 'Prefer LinkedIn events, organizer websites, conference sites and local tech news.' },
] as const;
export type LaneId = (typeof LANES)[number]['id'];

const LaneSchema = z.object({ events: z.array(Candidate.extend({ organizer: z.string(), imageUrl: z.string() })) });

/** One lane: up to 5 events, flyers attached. Skips titles/URLs already found. */
export async function discoverLane(b: Brain, input: DiscoverInput, lane: (typeof LANES)[number], exclude: string[]): Promise<Discovered[]> {
  if (b.vendor !== 'openai' || !config.OPENAI_API_KEY) return [];
  const tz = input.tz || 'Africa/Casablanca';
  const fmt = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { timeZone: tz, dateStyle: 'full' });
  const clues = [
    `City: ${input.city}`,
    `Window: ${fmt(input.from)} to ${fmt(input.to)} (${tz})`,
    input.fields.length ? `Fields of interest: ${input.fields.join(', ')}` : 'Any field (startups, tech, business, entrepreneurship)',
    input.keywords ? `Keywords: ${input.keywords}` : '',
    `Where to look: ${lane.hint}`,
    exclude.length ? `Already found (do not repeat): ${exclude.slice(0, 40).join(' | ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  try {
    const ai = new OpenAI({ apiKey: config.OPENAI_API_KEY });
    const res = await ai.responses.parse({
      model: b.model,
      instructions: DISCOVER_SYSTEM.replace('Return up to 12', 'Return up to 5'),
      input: clues,
      tools: [{ type: 'web_search', search_context_size: 'medium', user_location: { type: 'approximate', city: input.city || undefined, timezone: tz } }],
      reasoning: { effort: 'low' },
      max_output_tokens: 8000,
      text: { format: zodTextFormat(LaneSchema, 'events') },
    });
    const base: FindInput = { at: input.from, tz, city: input.city };
    const list = (res.output_parsed?.events ?? [])
      .map((e) => ({ ...normalise(e, base), organizer: e.organizer.trim(), imageUrl: /^https:\/\//.test(e.imageUrl) ? e.imageUrl : '' }))
      .filter((e) => e.startsAt >= input.from - 12 * 3600_000 && e.startsAt <= input.to + 12 * 3600_000);
    // Flyer: the page's own og:image first, else the URL the model saw; kept only if it really loads.
    await Promise.all(
      list.map(async (e) => {
        const page = e.url ? await pageImage(e.url) : '';
        for (const candidate of [page, e.imageUrl]) {
          if (candidate && (await usableImage(candidate))) {
            e.imageUrl = candidate;
            return;
          }
        }
        e.imageUrl = '';
      }),
    );
    return list;
  } catch {
    return [];
  }
}

// ---------- Discover jobs: lanes in parallel, results pushed as each lane finishes ----------

export type LaneState = { id: LaneId; label: string; status: 'searching' | 'done' | 'failed'; found: number };
export type DiscoverJob = { id: string; userId: string; page: number; events: Discovered[]; lanes: LaneState[]; done: boolean; startedAt: number };

const jobs = new Map<string, DiscoverJob>();
const JOB_TTL_MS = 15 * 60_000;
const keyOf = (e: { url: string; title: string }) => (e.url || e.title).toLowerCase().replace(/[?#].*$/, '').replace(/\/$/, '');

export function startDiscover(b: Brain, userId: string, input: DiscoverInput, exclude: string[] = [], page = 1): DiscoverJob {
  for (const [k, j] of jobs) if (Date.now() - j.startedAt > JOB_TTL_MS) jobs.delete(k);
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const job: DiscoverJob = { id, userId, page, events: [], lanes: LANES.map((l) => ({ id: l.id, label: l.label, status: 'searching', found: 0 })), done: false, startedAt: Date.now() };
  jobs.set(id, job);
  const seen = new Set(exclude.map((x) => x.toLowerCase()));
  void Promise.all(
    LANES.map(async (lane, i) => {
      const found = await discoverLane(b, input, lane, exclude).catch(() => null);
      const st = job.lanes[i]!;
      if (!found) {
        st.status = 'failed';
        return;
      }
      for (const e of found) {
        const k = keyOf(e);
        const t = e.title.toLowerCase();
        if (seen.has(k) || seen.has(t)) continue;
        seen.add(k);
        seen.add(t);
        job.events.push(e);
        st.found++;
      }
      job.events.sort((x, y) => x.startsAt - y.startsAt);
      st.status = 'done';
    }),
  ).finally(() => {
    job.done = true;
  });
  return job;
}

export const getDiscover = (id: string, userId: string) => {
  const j = jobs.get(id);
  return j && j.userId === userId ? j : null;
};

