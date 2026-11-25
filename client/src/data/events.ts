import type { EventSummary } from './types';

const DAY = 86_400_000;

/** Auto events have no title until the finder agent or the user names them. */
export const eventTitle = (e: Pick<EventSummary, 'title' | 'startsAt'>) =>
  e.title || `Event on ${new Date(e.startsAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}`;

export const dateTile = (ms: number) => {
  const d = new Date(ms);
  return { day: String(d.getDate()), month: d.toLocaleDateString(undefined, { month: 'short' }).toUpperCase() };
};

export const timeRange = (a: number, b: number) => {
  const f = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const day = new Date(a).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return b - a < 60_000 ? `${day} · ${f(a)}` : `${day} · ${f(a)}–${f(b)}`;
};

export const isUpcoming = (e: Pick<EventSummary, 'endsAt'>, now = Date.now()) => e.endsAt > now;
export const isRecent = (e: Pick<EventSummary, 'endsAt'>, now = Date.now()) => now - e.endsAt < 2 * DAY;
