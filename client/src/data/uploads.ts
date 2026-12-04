/**
 * Upload queue (FR11). Every recording, from the badge or the phone mic, lands here first as a file
 * on the phone. It uploads when online, survives app restarts, and is deleted from the phone only
 * after the server accepted it (CRC checked server side, NFR7). Then we poll until consent is decided.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';

import { crc32, crcHex } from '@/badge/bytes';

import { api, API_URL, authHeaders, demoMode, forgetToken } from './api';
import { dropWebTake, isWeb, keepWebTake, postAudio, webTakeExists } from './audioFile';
import { demoUpload } from './demo';
import { mimeFor } from './liveConsent';

export type Upload = {
  clientUploadId: string;
  uri: string;
  startedAt: number;
  source: 'badge' | 'phone';
  crc32: string;
  size: number;
  attempts: number;
  error?: string;
};
export type Processing = { recordingId: string; clientUploadId: string; startedAt: number };
type State = { queue: Upload[]; processing: Processing[] };

const KEY = 'netbadge.uploads.v1';
let state: State = { queue: [], processing: [] };
let loaded = false;
const listeners = new Set<(s: State) => void>();
const decided = new Map<string, (conversationId: string | null) => void>();

export const inbox = () => {
  const d = new Directory(Paths.document, 'inbox');
  if (!d.exists) d.create({ intermediates: true });
  return d;
};

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) state = { ...state, ...(JSON.parse(raw) as State) };
  } catch {
    // start empty
  }
}

function save() {
  AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  for (const l of listeners) l(state);
}

export function subscribeUploads(fn: (s: State) => void): () => void {
  listeners.add(fn);
  load().then(() => fn(state));
  return () => listeners.delete(fn);
}

/** Park a finished phone-mic take in the inbox. `File.move` is async in SDK 58. */
export async function keepPhoneRecording(srcUri: string, startedAt: number): Promise<Omit<Upload, 'attempts'>> {
  if (isWeb) {
    const t = await keepWebTake(srcUri, `phone-${startedAt}`);
    return { clientUploadId: `phone-${startedAt}`, uri: t.uri, startedAt, source: 'phone', crc32: t.crc32, size: t.size };
  }
  const src = new File(srcUri);
  if (!src.exists) throw new Error('missing_recording');
  const dot = srcUri.lastIndexOf('.');
  const ext = dot >= 0 ? srcUri.slice(dot) : '.wav';
  const dest = new File(inbox(), `phone-${startedAt}${ext}`);
  if (dest.exists) dest.delete();
  try {
    await src.move(dest);
  } catch {
    // Live consent may still have the source open; copy then drop the original.
    await src.copy(dest);
    if (src.exists) src.delete();
  }
  const size = dest.size ?? 0;
  if (!dest.exists || size === 0) throw new Error('empty_recording');
  const crc = await fileCrc(dest);
  return { clientUploadId: `phone-${startedAt}`, uri: dest.uri, startedAt, source: 'phone', crc32: crc, size };
}

/** CRC-32 of a file on the phone, read in 256 KB chunks. */
export async function fileCrc(file: File): Promise<string> {
  const h = file.open();
  try {
    let crc = 0;
    for (;;) {
      const chunk = await h.readBytes(256 * 1024);
      if (chunk.length === 0) break;
      crc = crc32(chunk, crc);
    }
    return crcHex(crc);
  } finally {
    h.close();
  }
}

export async function enqueue(u: Omit<Upload, 'attempts'>) {
  await load();
  if (!state.queue.some((q) => q.clientUploadId === u.clientUploadId)) {
    state = { ...state, queue: [...state.queue, { ...u, attempts: 0 }] };
    save();
  }
}

/** Resolves with the conversation id once consent is decided for this upload (or null if it failed). */
export function whenDecided(clientUploadId: string): Promise<string | null> {
  return new Promise((resolve) => decided.set(clientUploadId, resolve));
}

let running = false;

/** Uploads everything queued, in order. Call when online. Returns how many were accepted. */
export async function flushUploads(): Promise<number> {
  await load();
  if (running) return 0;
  running = true;
  let accepted = 0;
  try {
    for (const u of [...state.queue]) {
      const file = isWeb ? null : new File(u.uri);
      const exists = file ? file.exists : webTakeExists(u.uri);
      if (!exists) {
        state = { ...state, queue: state.queue.filter((q) => q.clientUploadId !== u.clientUploadId) };
        save();
        continue;
      }
      const qs = new URLSearchParams({ clientUploadId: u.clientUploadId, startedAt: String(u.startedAt), source: u.source, crc32: u.crc32 });
      let status = 0;
      let body = '';
      if (demoMode) {
        // Demo: the take never leaves the phone. It is deleted below and replaced by a sample conversation.
        status = 202;
        body = JSON.stringify(demoUpload(u.startedAt));
      } else {
        try {
          const res = await postAudio(u.uri, `${API_URL}/v1/recordings?${qs}`, mimeFor(u.uri), await authHeaders());
          status = res.status;
          body = res.body;
        } catch {
          status = 0; // network: stays queued
        }
      }
      if (status === 200 || status === 202) {
        const { id } = JSON.parse(body) as { id: string };
        if (file) file.delete(); // the server has it now
        else dropWebTake(u.uri);
        state = {
          queue: state.queue.filter((q) => q.clientUploadId !== u.clientUploadId),
          processing: [...state.processing.filter((p) => p.recordingId !== id), { recordingId: id, clientUploadId: u.clientUploadId, startedAt: u.startedAt }],
        };
        accepted++;
      } else {
        if (status === 401) await forgetToken();
        state = { ...state, queue: state.queue.map((q) => (q.clientUploadId === u.clientUploadId ? { ...q, attempts: q.attempts + 1, error: status ? `HTTP ${status}` : 'offline' } : q)) };
        save();
        if (status === 0) break; // offline: try again later
        continue;
      }
      save();
    }
  } finally {
    running = false;
  }
  return accepted;
}

/** Checks recordings the server is still processing. Returns true if any finished. */
export async function pollProcessing(): Promise<boolean> {
  await load();
  let changed = false;
  for (const p of [...state.processing]) {
    try {
      const r = await api.recording(p.recordingId);
      if (r.status === 'done' || r.status === 'failed') {
        state = { ...state, processing: state.processing.filter((x) => x.recordingId !== p.recordingId) };
        save();
        decided.get(p.clientUploadId)?.(r.conversationId);
        decided.delete(p.clientUploadId);
        changed = true;
      }
    } catch (e) {
      if ((e as { status?: number }).status === 404) {
        state = { ...state, processing: state.processing.filter((x) => x.recordingId !== p.recordingId) };
        save();
      }
    }
  }
  return changed;
}

/** Drops a queued upload (e.g. the badge reported a CRC mismatch for that copy). */
export async function dequeue(clientUploadId: string) {
  await load();
  state = { ...state, queue: state.queue.filter((q) => q.clientUploadId !== clientUploadId) };
  save();
}
