/**
 * Phone recordings can send the audio-so-far every 30 s while people are still talking.
 * We run the same consent check (and, if agreed, a full transcript) on that snapshot so Stop
 * is mostly waiting on the last slice + the summary, not the whole pipeline.
 * Nothing is stored on disk: only the decision and segments, keyed by clientUploadId, in memory.
 */
import type { Llm } from '../providers/llm.js';
import type { Stt } from '../providers/stt.js';
import type { Segment } from '../types.js';
import { withAudioBuffer } from './audio.js';
import { CONSENT_WINDOW_SEC, decideConsent, type ConsentResult } from './consent.js';

export type Warmup = {
  consent: ConsentResult;
  transcript?: { untilSec: number; segments: Segment[] };
};

const TTL_MS = 2 * 60 * 60 * 1000;
/** Reuse a warmup transcript when the finished file is only a few seconds longer. */
export const WARM_CLOSE_SEC = 8;

type Deps = { stt: Stt; llm: Llm };
type Slot = {
  userId: string;
  at: number;
  busy: boolean;
  consent?: ConsentResult;
  transcript?: { untilSec: number; segments: Segment[] };
};

const slots = new Map<string, Slot>();
const key = (userId: string, prepId: string) => `${userId}:${prepId}`;

function gc(now = Date.now()) {
  for (const [k, s] of slots) if (now - s.at > TTL_MS) slots.delete(k);
}

export function peekWarmup(userId: string, prepId: string): Warmup | null {
  gc();
  const s = slots.get(key(userId, prepId));
  if (!s?.consent || s.userId !== userId) return null;
  return { consent: s.consent, transcript: s.transcript };
}

export function dropWarmup(userId: string, prepId: string) {
  slots.delete(key(userId, prepId));
}

export function warmupBusy(userId: string, prepId: string): boolean {
  return slots.get(key(userId, prepId))?.busy === true;
}

/**
 * Transcribe the snapshot. First call in the 30 s window: consent. If that is agreed, also
 * transcribe the whole snapshot (speakers + confidence) so a later Stop can skip that work.
 */
export async function feedWarmup(
  userId: string,
  prepId: string,
  data: Buffer,
  deps: Deps,
  untilSec: number,
): Promise<{ decision: ConsentResult['decision'] | null; untilSec: number; busy: boolean }> {
  gc();
  const k = key(userId, prepId);
  let slot = slots.get(k);
  if (slot?.busy) return { decision: slot.consent?.decision ?? null, untilSec: slot.transcript?.untilSec ?? 0, busy: true };
  if (slot?.consent && slot.consent.decision !== 'agreed') {
    return { decision: slot.consent.decision, untilSec: 0, busy: false };
  }
  if (slot?.transcript && untilSec - slot.transcript.untilSec < 10) {
    return { decision: slot.consent?.decision ?? null, untilSec: slot.transcript.untilSec, busy: false };
  }

  if (!slot) {
    slot = { userId, at: Date.now(), busy: true };
    slots.set(k, slot);
  }
  slot.busy = true;
  slot.at = Date.now();

  try {
    const ctx = { recordingId: `prep-${prepId}`, seq: 0 };
    if (!slot.consent) {
      const first30 = (await withAudioBuffer(data, CONSENT_WINDOW_SEC, (file) => deps.stt.transcribe(file, { ...ctx, purpose: 'consent' }))).filter(
        (s) => s.t < CONSENT_WINDOW_SEC,
      );
      slot.consent = decideConsent(first30, await deps.llm.suggestConsent(first30));
      if (slot.consent.decision !== 'agreed') {
        delete slot.transcript;
        return { decision: slot.consent.decision, untilSec: 0, busy: false };
      }
    }
    const segments = (await withAudioBuffer(data, null, (file) => deps.stt.transcribe(file, { ...ctx, purpose: 'full' }))).sort((a, b) => a.t - b.t);
    slot.transcript = { untilSec: Math.max(untilSec, 0), segments };
    return { decision: slot.consent.decision, untilSec: slot.transcript.untilSec, busy: false };
  } finally {
    slot.busy = false;
    slot.at = Date.now();
  }
}
