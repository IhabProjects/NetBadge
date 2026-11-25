/**
 * HTTP Repo for the NetBadge server (server/). Used when EXPO_PUBLIC_API_URL is set.
 * On a phone, use the computer's LAN address, e.g. EXPO_PUBLIC_API_URL=http://192.168.1.20:8787
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Repo } from './repo';
import type { Conversation } from './types';

const TOKEN_KEY = 'netbadge.token.v1';
const base = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '');

let tokenPromise: Promise<string> | null = null;

/** One account per install. The server returns the token once; it is kept on the device. */
function token(): Promise<string> {
  tokenPromise ??= (async () => {
    const saved = await AsyncStorage.getItem(TOKEN_KEY);
    if (saved) return saved;
    const res = await fetch(`${base}/v1/auth/register`, { method: 'POST' });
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

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { authorization: `Bearer ${await token()}` };
  if (init.body && typeof init.body === 'string') headers['content-type'] = 'application/json';
  const res = await fetch(`${base}${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } });
  if (res.status === 401) {
    // Token lost on the server (e.g. pilot purge): start a fresh account next call.
    await AsyncStorage.removeItem(TOKEN_KEY);
    tokenPromise = null;
  }
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} ${res.status}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const apiEnabled = base.length > 0;

export const httpRepo: Repo = {
  listConversations: () => call<Conversation[]>('/v1/conversations'),
  deleteConversation: (id) => call<void>(`/v1/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  simulateRecording: (n, startedAt, durationSec) =>
    call<Conversation>('/v1/dev/simulate', { method: 'POST', body: JSON.stringify({ n, startedAt, durationSec: Math.max(1, Math.round(durationSec)) }) }),
};

/** Best effort: the profile lives on the device first; the server copy feeds personalisation. */
export function syncProfile(profile: object): void {
  if (!apiEnabled) return;
  call('/v1/profile', { method: 'PUT', body: JSON.stringify(profile) }).catch(() => {});
}
