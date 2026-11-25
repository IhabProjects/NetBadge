/**
 * Ask NetBadge chats, kept on this phone only (AsyncStorage). The server keeps no chat history.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import type { Citation } from './types';

export type ChatMsg = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  steps?: string[];
  citations?: Citation[];
  status?: 'streaming' | 'done' | 'stopped' | 'error';
  feedback?: 'up' | 'down';
};
export type Chat = { id: string; title: string; createdAt: number; updatedAt: number; messages: ChatMsg[] };

const KEY = 'netbadge.chats.v1';
const MAX_CHATS = 50;
let chats: Chat[] = [];
let loaded: Promise<void> | null = null;
const subs = new Set<(c: Chat[]) => void>();

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function load() {
  loaded ??= AsyncStorage.getItem(KEY)
    .then((raw) => {
      const stored = raw ? (JSON.parse(raw) as Chat[]) : [];
      // Keep chats created before storage finished loading (e.g. a question sent from a link).
      const fresh = new Set(chats.map((c) => c.id));
      chats = [...chats, ...stored.filter((c) => !fresh.has(c.id))];
      // A message cut off by an app restart is not still streaming.
      chats = chats.map((c) => ({ ...c, messages: c.messages.map((m) => (m.status === 'streaming' ? { ...m, status: 'stopped' as const } : m)) }));
    })
    .catch(() => undefined)
    .then(() => emit());
  return loaded;
}

function emit() {
  for (const s of subs) s(chats);
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function save() {
  emit();
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void AsyncStorage.setItem(KEY, JSON.stringify(chats)).catch(() => undefined), 250);
}

export const chatTitle = (q: string) => {
  const t = q.trim().replace(/\s+/g, ' ');
  return t.length > 42 ? `${t.slice(0, 40).trimEnd()}…` : t;
};

export function upsertChat(c: Chat) {
  chats = [c, ...chats.filter((x) => x.id !== c.id)].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_CHATS);
  save();
}

export function updateMessage(chatId: string, msgId: string, fn: (m: ChatMsg) => ChatMsg) {
  chats = chats.map((c) => (c.id === chatId ? { ...c, updatedAt: Date.now(), messages: c.messages.map((m) => (m.id === msgId ? fn(m) : m)) } : c));
  save();
}

export function removeChat(id: string) {
  chats = chats.filter((c) => c.id !== id);
  save();
}

export function clearChats() {
  chats = [];
  save();
}

export function useChats() {
  const [list, setList] = useState<Chat[]>(chats);
  useEffect(() => {
    subs.add(setList);
    void load();
    return () => void subs.delete(setList);
  }, []);
  return list;
}
