/**
 * HTTP client for the NetBadge server (server/). EXPO_PUBLIC_API_URL must be set, e.g. in client/.env:
 *   EXPO_PUBLIC_API_URL=http://192.168.1.20:8787   (the computer's LAN address, reachable from the phone)
 * Or EXPO_PUBLIC_DEMO=1: no server at all, every call is answered on the phone with sample data (demo.ts).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { demoCall } from './demo';

import type { AgentStep, Answer, Brief, Channel, DiscoverFeed, DiscoverJob, Conversation, Draft, EventCandidate, EventDetail, EventSummary, Prep, PromiseRow, Ranking } from './types';

const TOKEN_KEY = 'netbadge.token.v1';
/** Demo mode: sample data on the phone, no server, no OpenAI key. Off unless EXPO_PUBLIC_DEMO=1. */
export const demoMode = process.env.EXPO_PUBLIC_DEMO === '1' || process.env.EXPO_PUBLIC_DEMO === 'true';
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '');
export const apiConfigured = demoMode || API_URL.length > 0;
/** Dev sign-in: a token made with `npm run seed:user` on the server. Unset = one new account per install. */
const FIXED_TOKEN = process.env.EXPO_PUBLIC_API_TOKEN ?? '';
export const devSignIn = FIXED_TOKEN.length > 0;

let tokenPromise: Promise<string> | null = null;

/** One account per install. The server returns the token once; it stays on the device. */
function token(): Promise<string> {
  if (!apiConfigured) return Promise.reject(new Error('EXPO_PUBLIC_API_URL is not set'));
  if (FIXED_TOKEN) return Promise.resolve(FIXED_TOKEN);
  tokenPromise ??= (async () => {
    const saved = await AsyncStorage.getItem(TOKEN_KEY);
    if (saved) return saved;
    const res = await fetch(`${API_URL}/v1/auth/register`, { method: 'POST' });
    if (!res.ok) throw new Error(`register ${res.status}`);
    const { token: t } = (await res.json()) as { token: string };
    await AsyncStorage.setItem(TOKEN_KEY, t);
    return t;
  })().catch((e) => {
    tokenPromise = null;
    throw e;
  });
  return tokenPromise;
}

export async function authHeaders(): Promise<Record<string, string>> {
  if (demoMode) return {};
  return { authorization: `Bearer ${await token()}` };
}

export async function forgetToken() {
  await AsyncStorage.removeItem(TOKEN_KEY);
  tokenPromise = null;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (demoMode) return demoCall<T>(path, init);
  const headers: Record<string, string> = await authHeaders();
  if (typeof init.body === 'string') headers['content-type'] = 'application/json';
  const res = await fetch(`${API_URL}${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } });
  if (res.status === 401) await forgetToken(); // e.g. after a pilot purge: next call registers again
  if (!res.ok) throw new HttpError(res.status, `${init.method ?? 'GET'} ${path} ${res.status}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export type NewEvent = {
  title: string;
  startsAt: number;
  endsAt: number;
  venue?: string;
  city?: string;
  url?: string;
  source: 'calendar' | 'web' | 'manual';
  calendarId?: string;
  goal?: string;
  brief?: Brief;
};

export const api = {
  listConversations: () => call<Conversation[]>('/v1/conversations'),
  deleteConversation: (id: string) => call<void>(`/v1/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  recording: (id: string) => call<{ id: string; status: string; conversationId: string | null; steps: AgentStep[] }>(`/v1/recordings/${encodeURIComponent(id)}`),
  /** Agent steps that produced a conversation (how it was handled). */
  conversationSteps: (id: string) => call<AgentStep[]>(`/v1/conversations/${encodeURIComponent(id)}/steps`),
  /** FR22: ratings are logged as events (NFR3, NFR4). */
  rate: (conversationId: string, target: 'transcript' | 'summary', score: number) =>
    call<void>(`/v1/conversations/${encodeURIComponent(conversationId)}/ratings`, { method: 'POST', body: JSON.stringify({ target, score }) }),
  // Events (home structure) and the agents
  listEvents: () => call<EventSummary[]>('/v1/events'),
  getEvent: (id: string) => call<EventDetail>(`/v1/events/${encodeURIComponent(id)}`),
  createEvent: (body: NewEvent) => call<{ id: string }>('/v1/events', { method: 'POST', body: JSON.stringify(body) }),
  updateEvent: (id: string, body: Partial<NewEvent>) => call<{ id: string }>(`/v1/events/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteEvent: (id: string) => call<void>(`/v1/events/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  findEvent: (body: { at: number; tz?: string; calendar?: { title: string; startsAt: number; endsAt: number; location?: string }; url?: string; query?: string; city?: string }) =>
    call<{ candidates: EventCandidate[] }>('/v1/events/find', { method: 'POST', body: JSON.stringify(body) }),
  /** Starts a progressive search; poll `discoverJob` for results as each search lane finishes. */
  startDiscover: (body: { city: string; from: number; to: number; fields: string[]; keywords: string; tz?: string; page?: number; exclude?: string[] }) =>
    call<{ job: string }>('/v1/events/discover', { method: 'POST', body: JSON.stringify(body) }),
  discoverJob: (job: string) => call<DiscoverJob>(`/v1/events/discover/${encodeURIComponent(job)}`),
  discover: (city?: string) => call<DiscoverFeed>(`/v1/discover?tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}${city ? `&city=${encodeURIComponent(city)}` : ''}`),
  refreshDiscover: (city: string) => call<{ scanning: boolean }>('/v1/discover/refresh', { method: 'POST', body: JSON.stringify({ city, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }) }),
  planDiscovered: (id: string) => call<{ id: string }>(`/v1/discover/${encodeURIComponent(id)}/plan`, { method: 'POST', body: '{}' }),
  attend: (id: string, attending: boolean) => call<{ attending: boolean }>(`/v1/events/${encodeURIComponent(id)}/attend`, { method: 'POST', body: JSON.stringify({ attending }) }),
  rank: (id: string) => call<Ranking>(`/v1/events/${encodeURIComponent(id)}/rank`, { method: 'POST', body: '{}' }),
  prep: (id: string) => call<Prep>(`/v1/events/${encodeURIComponent(id)}/prep`, { method: 'POST', body: '{}' }),
  moveConversation: (id: string, eventId: string | null) => call<void>(`/v1/conversations/${encodeURIComponent(id)}/event`, { method: 'PUT', body: JSON.stringify({ eventId }) }),
  draft: (id: string, channel: Channel, language: 'en' | 'fr') =>
    call<Draft>(`/v1/conversations/${encodeURIComponent(id)}/followup`, { method: 'POST', body: JSON.stringify({ channel, language }) }),
  sent: (id: string, channel: Channel, edited: boolean) =>
    call<void>(`/v1/conversations/${encodeURIComponent(id)}/followup/sent`, { method: 'POST', body: JSON.stringify({ channel, edited }) }),
  promises: () => call<PromiseRow[]>('/v1/promises'),
  setPromise: (id: string, index: number, done: boolean) =>
    call<unknown>(`/v1/conversations/${encodeURIComponent(id)}/promises/${index}`, { method: 'PUT', body: JSON.stringify({ done }) }),
  askFeedback: (up: boolean) => call<void>('/v1/ask/feedback', { method: 'POST', body: JSON.stringify({ up }) }).catch(() => undefined),
  ask: (question: string, history: { role: 'user' | 'assistant'; content: string }[]) =>
    call<Answer>('/v1/ask', { method: 'POST', body: JSON.stringify({ question, history }) }),
  /** FR22 client events: numbers and codes only, never content. */
  event: (kind: 'badge_transfer' | 'badge_transfer_failed' | 'badge_declined' | 'upload_queued' | 'phone_declined', data: Record<string, number | string | boolean> = {}) =>
    call<void>('/v1/logs', { method: 'POST', body: JSON.stringify({ kind, data }) }).catch(() => undefined),
};

/** Server copy of the profile (after a reinstall, or a seeded dev account). null when none or offline. */
export async function fetchProfile<P>(): Promise<P | null> {
  if (!apiConfigured) return null;
  try {
    return (await call<{ profile: P | null }>('/v1/profile')).profile;
  } catch {
    return null;
  }
}

/** Best effort: the profile lives on the device first; the server copy feeds personalisation. */
export function syncProfile(profile: object): void {
  if (!apiConfigured || demoMode) return;
  call('/v1/profile', { method: 'PUT', body: JSON.stringify(profile) }).catch(() => {});
}
