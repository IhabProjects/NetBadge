/**
 * The pipeline (plan 4.2). One path for badge and phone recordings:
 *   received -> checking_consent (first 30 s, FR6-7)
 *     declined/unclear -> delete audio, keep time + reason only (FR8-9) -> done
 *     agreed -> transcribing (full, FR13) -> delete audio (FR20) -> summarising (FR15-17) -> done
 * Each stage is persisted, so a restart resumes where it stopped.
 */
import { brainFor } from '../agents/brain.js';
import { contactCard } from '../agents/contact.js';
import { assignEvent, profileOf } from '../agents/library.js';
import { prisma } from '../db.js';
import { logEvent } from '../events.js';
import { decryptJson, encryptJson } from '../lib/crypto.js';
import { REASONS } from '../lib/vocab.js';
import type { Llm } from '../providers/llm.js';
import type { Stt } from '../providers/stt.js';
import type { Payload } from '../types.js';
import { deleteAudio, probeDuration, withPlainAudio } from './audio.js';
import { CONSENT_WINDOW_SEC, decideConsent } from './consent.js';
import { ground } from './summary.js';

export type Deps = { stt: Stt; llm: Llm };

const running = new Map<string, Promise<void>>();

/** Runs (or joins) processing for one recording. Never throws. */
export function processRecording(id: string, deps: Deps): Promise<void> {
  const existing = running.get(id);
  if (existing) return existing;
  const p = runStages(id, deps)
    .catch(async (err: unknown) => {
      const code = err instanceof Error ? err.name : 'Error';
      await prisma.recording.update({ where: { id }, data: { status: 'failed', error: code, attempts: { increment: 1 } } }).catch(() => {});
      await logEvent('processing_failed', { data: { recordingId: id, error: code } }).catch(() => {});
    })
    .finally(() => running.delete(id));
  running.set(id, p);
  return p;
}

async function removeAudio(id: string, userId: string, audioPath: string | null) {
  if (!audioPath) return;
  await deleteAudio(audioPath);
  await prisma.recording.update({ where: { id }, data: { audioPath: null, audioDeletedAt: new Date() } });
  await logEvent('audio_deleted', { userId, data: { recordingId: id } });
}

async function runStages(id: string, deps: Deps): Promise<void> {
  let rec = await prisma.recording.findUniqueOrThrow({ where: { id } });
  const seq = await prisma.recording.count({ where: { userId: rec.userId, createdAt: { lt: rec.createdAt } } });
  const ctx = { recordingId: id, seq };

  const transcribe = async (seconds: number | null) => {
    if (!rec.audioPath) throw new Error('AudioMissing');
    const purpose = seconds === null ? 'full' : 'consent';
    return withPlainAudio(rec.audioPath, seconds, (file) => deps.stt.transcribe(file, { ...ctx, purpose }));
  };

  // ---- Stage 1: consent (FR6-8) ----
  if (rec.status === 'received' || rec.status === 'checking_consent' || (rec.status === 'failed' && !(await hasConversation(id)))) {
    rec = await prisma.recording.update({ where: { id }, data: { status: 'checking_consent', error: null } });
    const first30 = (await transcribe(CONSENT_WINDOW_SEC)).filter((s) => s.t < CONSENT_WINDOW_SEC);
    const suggestion = await deps.llm.suggestConsent(first30);
    const c = decideConsent(first30, suggestion);

    if (c.decision !== 'agreed') {
      // FR8/FR9: nothing but time and reason survives. The 30 s transcript was never stored.
      const conv = await prisma.conversation.create({
        data: { userId: rec.userId, recordingId: id, startedAt: rec.startedAt, decision: c.decision, reason: c.reason },
      });
      await logEvent('consent_decision', { userId: rec.userId, conversationId: conv.id, data: { decision: c.decision, basis: c.basis, speakers: c.speakersHeard, llm: deps.llm.name } });
      await removeAudio(id, rec.userId, rec.audioPath);
      await assignEvent(rec.userId, conv.id, rec.startedAt);
      const now = new Date();
      await prisma.recording.update({ where: { id }, data: { status: 'done', decidedAt: now, doneAt: now } });
      return;
    }

    const payload: Payload = { consent: c.evidence, agreementQuote: c.quote };
    const conv = await prisma.conversation.create({
      data: { userId: rec.userId, recordingId: id, startedAt: rec.startedAt, decision: 'agreed', payload: encryptJson(payload) },
    });
    await logEvent('consent_decision', { userId: rec.userId, conversationId: conv.id, data: { decision: 'agreed', basis: c.basis, speakers: c.speakersHeard, llm: deps.llm.name } });
    await assignEvent(rec.userId, conv.id, rec.startedAt);
    rec = await prisma.recording.update({ where: { id }, data: { status: 'transcribing', decidedAt: new Date() } });
  }

  const conv = await prisma.conversation.findUniqueOrThrow({ where: { recordingId: id } });
  if (conv.decision !== 'agreed' || !conv.payload) {
    await prisma.recording.update({ where: { id }, data: { status: 'done' } });
    return;
  }
  let payload = decryptJson<Payload>(conv.payload);

  // ---- Stage 2: full transcript (FR13), then delete audio (FR20) ----
  if (rec.status === 'transcribing' || (rec.status === 'failed' && !payload.transcript)) {
    rec = await prisma.recording.update({ where: { id }, data: { status: 'transcribing', error: null } });
    const transcript = (await transcribe(null)).sort((a, b) => a.t - b.t);
    const probed = rec.audioPath ? await probeDuration(rec.audioPath) : null;
    payload = { ...payload, transcript, durationSec: probed ?? Math.max(0, ...transcript.map((s) => s.t)) + 5 };
    await prisma.conversation.update({ where: { id: conv.id }, data: { payload: encryptJson(payload) } });
    await removeAudio(id, rec.userId, rec.audioPath);
    rec = await prisma.recording.update({ where: { id }, data: { status: 'summarising' } });
  }

  // ---- Stage 3: grounded summary (FR15-17) ----
  if (rec.status === 'summarising' || rec.status === 'failed') {
    rec = await prisma.recording.update({ where: { id }, data: { status: 'summarising', error: null } });
    const transcript = payload.transcript ?? [];
    const g = ground(transcript, await deps.llm.draftSummary(transcript, await profileOf(rec.userId)));
    payload = { ...payload, summary: g.summary, title: g.title, tags: g.tags };
    // Contact card (who, needs, offers, promises): every item cites the transcript or is dropped.
    payload.contact = await contactCard(brainFor(deps.llm), transcript, await profileOf(rec.userId)).catch(() => null);
    await prisma.conversation.update({ where: { id: conv.id }, data: { payload: encryptJson(payload) } });
    const doneAt = new Date();
    await prisma.recording.update({ where: { id }, data: { status: 'done', doneAt } });
    await logEvent('summary_ready', {
      userId: rec.userId,
      conversationId: conv.id,
      data: { kind: g.summary.kind, dropped: g.dropped, latencyMs: doneAt.getTime() - rec.createdAt.getTime(), segments: transcript.length },
    });
  }
}

async function hasConversation(recordingId: string) {
  return (await prisma.conversation.count({ where: { recordingId } })) > 0;
}

/** On boot: resume anything unfinished. */
export async function resumePending(deps: Deps) {
  const pending = await prisma.recording.findMany({
    where: {
      OR: [
        { status: { in: ['received', 'checking_consent', 'transcribing', 'summarising'] } },
        { status: 'failed', attempts: { lt: 3 }, audioPath: { not: null } },
      ],
    },
    select: { id: true },
  });
  for (const r of pending) void processRecording(r.id, deps);
  return pending.length;
}

/**
 * NFR12 safety net. A recording whose consent could not be checked within 1 hour loses its audio
 * and becomes "Not recorded". Audio is never kept without a logged agreed decision.
 */
export async function sweepStale(now = new Date()) {
  const cutoff = new Date(now.getTime() - 60 * 60 * 1000);
  const stale = await prisma.recording.findMany({
    where: { createdAt: { lt: cutoff }, conversation: null, status: { not: 'done' } },
  });
  for (const r of stale) {
    if (running.has(r.id)) continue;
    await deleteAudio(r.audioPath);
    await prisma.$transaction([
      prisma.recording.update({ where: { id: r.id }, data: { status: 'done', audioPath: null, audioDeletedAt: r.audioPath ? now : null, error: r.error ?? 'Timeout', decidedAt: now, doneAt: now } }),
      prisma.conversation.create({ data: { userId: r.userId, recordingId: r.id, startedAt: r.startedAt, decision: 'unclear', reason: REASONS.timeout } }),
    ]);
    const conv = await prisma.conversation.findUnique({ where: { recordingId: r.id }, select: { id: true } });
    if (conv) await assignEvent(r.userId, conv.id, r.startedAt);
    await logEvent('consent_decision', { userId: r.userId, data: { decision: 'unclear', basis: 'timeout', recordingId: r.id } });
  }
  return stale.length;
}
