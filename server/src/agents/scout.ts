/**
 * Weekly scout agent: for every city where NetBadge users live, it searches the web (the same 4
 * discover lanes) for networking/startup events in the next 30 days and keeps them in a shared
 * catalog (CityEvent). The home screen's Discover tab reads from it, so it is full before the
 * user searches for anything. Public event data only; no user data goes into the catalog.
 */
import { prisma } from '../db.js';
import { canSpend } from '../lib/budget.js';
import type { UserProfile } from './library.js';
import type { Brain } from './brain.js';
import { discoverLane, LANES } from './finder.js';

const DAY = 86_400_000;
export const SCAN_EVERY_MS = 7 * DAY;
const HORIZON_MS = 30 * DAY;
const STALE_SCAN_MS = 20 * 60_000; // a scan "running" longer than this was interrupted

export const cityKey = (c: string) => c.trim().toLowerCase().replace(/\s+/g, ' ');
const eventKey = (e: { url: string; title: string }) => (e.url || e.title).toLowerCase().replace(/[?#].*$/, '').replace(/\/$/, '');

const running = new Set<string>();

/** Scans one city now (unless a scan is already running). Resolves when all lanes are done. */
export async function scanCity(b: Brain, city: string, opts: { tz?: string; fields?: string[] } = {}): Promise<number> {
  const key = cityKey(city);
  if (!key || running.has(key) || !b.vendor || !canSpend('web_search', LANES.length)) return 0;
  running.add(key);
  await prisma.cityScan.upsert({ where: { city: key }, create: { city: key, status: 'scanning', startedAt: new Date() }, update: { status: 'scanning', startedAt: new Date() } });
  let found = 0;
  try {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const input = { city, from: start.getTime(), to: start.getTime() + HORIZON_MS, fields: opts.fields ?? [], keywords: '', tz: opts.tz };
    const known: string[] = [];
    await Promise.all(
      LANES.map(async (lane) => {
        const events = await discoverLane(b, input, lane, known).catch(() => []);
        for (const e of events) {
          const k = eventKey(e);
          const data = {
            title: e.title,
            startsAt: new Date(e.startsAt),
            endsAt: new Date(e.endsAt),
            venue: [e.venue, e.city].filter(Boolean).join(', '),
            url: e.url,
            imageUrl: e.imageUrl,
            organizer: e.organizer,
            confidence: e.confidence,
            brief: { ...e.brief, suggestedGoal: e.suggestedGoal },
            lane: lane.id,
          };
          await prisma.cityEvent.upsert({ where: { city_key: { city: key, key: k } }, create: { city: key, key: k, ...data }, update: data });
          found++;
        }
      }),
    );
    await prisma.cityEvent.deleteMany({ where: { city: key, endsAt: { lt: new Date(Date.now() - 2 * DAY) } } });
    await prisma.cityScan.update({ where: { city: key }, data: { status: 'idle', found, scannedAt: new Date() } });
  } catch {
    await prisma.cityScan.update({ where: { city: key }, data: { status: 'failed' } }).catch(() => undefined);
  } finally {
    running.delete(key);
  }
  return found;
}

export const isScanning = (city: string) => running.has(cityKey(city));

/** The scan due for a city: never scanned, older than a week, or an interrupted scan. */
export async function scanDue(city: string): Promise<boolean> {
  const s = await prisma.cityScan.findUnique({ where: { city: cityKey(city) } });
  if (!s) return true;
  if (s.status === 'scanning') return !running.has(s.city) && !!s.startedAt && Date.now() - s.startedAt.getTime() > STALE_SCAN_MS;
  return !s.scannedAt || Date.now() - s.scannedAt.getTime() > SCAN_EVERY_MS;
}

/** Weekly job: every user city that is due, one after the other (cost and rate limits). */
export async function weeklyScout(b: Brain, log: (msg: string, data?: object) => void = () => undefined) {
  if (!b.vendor) return 0;
  const users = await prisma.user.findMany({ select: { profile: true } });
  const cities = new Map<string, { city: string; fields: Set<string> }>();
  for (const u of users) {
    const p = (u.profile as UserProfile & { city?: string }) ?? {};
    if (!p.city?.trim()) continue;
    const k = cityKey(p.city);
    const entry = cities.get(k) ?? { city: p.city.trim(), fields: new Set<string>() };
    for (const f of p.industries ?? []) entry.fields.add(f);
    cities.set(k, entry);
  }
  let scanned = 0;
  for (const { city } of cities.values()) {
    if (!(await scanDue(city))) continue;
    // Fields stay broad on purpose: the catalog serves everyone in the city; matching is per user.
    const n = await scanCity(b, city);
    log('scout scanned city', { city, found: n });
    scanned++;
  }
  return scanned;
}

type Dedupable = { title: string; startsAt: Date; venue: string; url: string; imageUrl: string; confidence: string };
const words = (t: string) => new Set(t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter((w) => w.length > 3));
const overlap = (a: string, b: string) => {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
};
const day = (d: Date) => d.toISOString().slice(0, 10);
const venueKey = (v: string) => v.toLowerCase().split(',')[0]!.trim();
const quality = (e: Dedupable) => (e.imageUrl ? 2 : 0) + (e.confidence === 'high' ? 1 : 0);

/**
 * Lanes often find the same event twice (two pages, or the English and French titles).
 * Same day and (same link, same venue, or titles sharing half their words) = one event; keep the richer copy.
 */
export function dedupeEvents<T extends Dedupable>(list: T[]): T[] {
  const out: T[] = [];
  for (const e of list) {
    const i = out.findIndex(
      (o) =>
        day(o.startsAt) === day(e.startsAt) &&
        ((!!e.url && o.url === e.url) || (!!venueKey(e.venue) && venueKey(o.venue) === venueKey(e.venue)) || overlap(o.title, e.title) >= 0.5),
    );
    if (i < 0) out.push(e);
    else if (quality(e) > quality(out[i]!)) out[i] = e;
  }
  return out;
}
