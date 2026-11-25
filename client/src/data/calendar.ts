/**
 * Device calendar, read on the phone only. Nothing leaves the phone until the user taps an entry;
 * then only its title, time and location are sent to the event finder agent.
 */
import { Platform } from 'react-native';

export type CalEntry = { id: string; title: string; startsAt: number; endsAt: number; location: string };

type Cal = typeof import('expo-calendar/legacy');
let mod: Cal | null | undefined;
function cal(): Cal | null {
  if (mod !== undefined) return mod;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require('expo-calendar/legacy') as Cal;
  } catch {
    mod = null;
  }
  return mod;
}

export async function calendarAllowed(ask: boolean): Promise<boolean> {
  const c = cal();
  if (!c || Platform.OS === 'web') return false;
  const p = ask ? await c.requestCalendarPermissionsAsync() : await c.getCalendarPermissionsAsync();
  return p.granted;
}

/** Entries overlapping [from, to], all-day entries skipped, nearest to `near` first. */
export async function calendarEntries(from: number, to: number, near: number): Promise<CalEntry[]> {
  const c = cal();
  if (!c) return [];
  const cals = await c.getCalendarsAsync(c.EntityTypes.EVENT);
  if (!cals.length) return [];
  const evs = await c.getEventsAsync(
    cals.map((x) => x.id),
    new Date(from),
    new Date(to),
  );
  return evs
    .filter((e) => !e.allDay && e.title)
    .map((e) => ({ id: e.id, title: e.title, startsAt: new Date(e.startDate).getTime(), endsAt: new Date(e.endDate).getTime(), location: e.location ?? '' }))
    .sort((a, b) => Math.abs(a.startsAt - near) - Math.abs(b.startsAt - near))
    .slice(0, 8);
}
