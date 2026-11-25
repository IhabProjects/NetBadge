/**
 * HTTP client for the NetBadge server (server/). EXPO_PUBLIC_API_URL must be set, e.g. in client/.env:
 *   EXPO_PUBLIC_API_URL=http://192.168.1.20:8787   (the computer's LAN address, reachable from the phone)
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Conversation } from './types';

const TOKEN_KEY = 'netbadge.token.v1';
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '');
export const apiConfigured = API_URL.length > 0;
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
  const headers: Record<string, string> = await authHeaders();
  if (typeof init.body === 'string') headers['content-type'] = 'application/json';
  const res = await fetch(`${API_URL}${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } });
  if (res.status === 401) await forgetToken(); // e.g. after a pilot purge: next call registers again
  if (!res.ok) throw new HttpError(res.status, `${init.method ?? 'GET'} ${path} ${res.status}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const api = {
  listConversations: () => call<Conversation[]>('/v1/conversations'),
  deleteConversation: (id: string) => call<void>(`/v1/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  recording: (id: string) => call<{ id: string; status: string; conversationId: string | null }>(`/v1/recordings/${encodeURIComponent(id)}`),
  /** FR22: ratings are logged as events (NFR3, NFR4). */
  rate: (conversationId: string, target: 'transcript' | 'summary', score: number) =>
    call<void>(`/v1/conversations/${encodeURIComponent(conversationId)}/ratings`, { method: 'POST', body: JSON.stringify({ target, score }) }),
  /** FR22 client events: numbers and codes only, never content. */
  event: (kind: 'badge_transfer' | 'badge_transfer_failed' | 'badge_declined' | 'upload_queued' | 'phone_declined', data: Record<string, number | string | boolean> = {}) =>
    call<void>('/v1/events', { method: 'POST', body: JSON.stringify({ kind, data }) }).catch(() => undefined),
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
  if (!apiConfigured) return;
  call('/v1/profile', { method: 'PUT', body: JSON.stringify(profile) }).catch(() => {});
}
