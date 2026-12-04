import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { crc32 } from 'node:zlib';

import { z } from 'zod';

import { config } from './config.js';
import { prisma } from './db.js';
import { CLIENT_EVENTS, logEvent } from './events.js';
import type { Conversation as Row } from './generated/prisma/client.js';
import { budgetStatus, canSpend } from './lib/budget.js';
import { decryptJson, newToken, sha256 } from './lib/crypto.js';
import { parseLinkedInText, pdfText } from './lib/linkedin.js';
import { GOALS, INDUSTRIES, TOPICS } from './lib/vocab.js';
import { deleteAudio, storeAudio, withAudioBuffer } from './pipeline/audio.js';
import { CONSENT_WINDOW_SEC, liveConsent, quickConsent } from './pipeline/consent.js';
import { processRecording, type Deps } from './pipeline/run.js';
import { feedWarmup, warmupBusy } from './pipeline/warmup.js';
import { agenticRoutes } from './routes/agentic.js';
import { toWire } from './wire.js';

export { toWire };
import type { Agreed, Conversation, Payload } from './types.js';

declare module 'fastify' {
  interface FastifyRequest {
    userId: string;
  }
}

const MAX_AUDIO_BYTES = 200 * 1024 * 1024;

const pick = (allowed: readonly string[], max: number) =>
  z
    .array(z.string())
    .transform((xs) => [...new Set(xs.filter((x) => allowed.includes(x)))].slice(0, max));

const ProfileBody = z.object({
  name: z.string().max(120).default(''),
  headline: z.string().max(220).default(''),
  /** Home city: the weekly scout finds upcoming events there. */
  city: z.string().max(100).default(''),
  linkedinUrl: z.string().max(300).default(''),
  linkedinPdf: z.object({ name: z.string().max(200), size: z.number().optional() }).nullable().default(null),
  industries: pick(INDUSTRIES, 3).default([]),
  goals: pick(GOALS, 3).default([]),
  topics: pick(TOPICS, 5).default([]),
  consentPledge: z.boolean().default(false),
  onboarded: z.boolean().default(false),
});

const RatingBody = z.object({ target: z.enum(['transcript', 'summary']), score: z.number().int().min(1).max(5) });

export async function buildApp(deps: Deps, opts: { logger?: boolean } = {}) {
  // trustProxy: behind a host's proxy (Railway), rate limits key on the caller's real IP.
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 1024 * 1024, trustProxy: true });
  // Browsers (the hosted web app) need CORS; native apps ignore it. Bearer tokens, no cookies.
  const origins = config.CORS_ORIGINS === '*' ? true : config.CORS_ORIGINS.split(',').map((o) => o.trim());
  await app.register(cors, { origin: origins, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], maxAge: 86400 });
  // Per-IP limit on every route; stricter per-route limits below (account creation, AI calls).
  await app.register(rateLimit, { max: config.RATE_LIMIT_PER_MIN, timeWindow: '1 minute', allowList: (req) => req.url === '/health' });
  // Routes that call a paid model: tighter per-IP limit on top of the daily AI budget.
  const AI_ROUTE = /^\/v1\/(ask(\/stream)?|events\/(find|discover)|discover\/refresh|events\/:id\/(rank|prep)|conversations\/:id\/followup|live\/prep|recordings)$/;
  app.addHook('onRoute', (route) => {
    const methods = ([] as string[]).concat(route.method);
    if (methods.includes('POST') && AI_ROUTE.test(route.url)) {
      route.config = { ...(route.config as object), rateLimit: { max: config.AI_PER_MIN, timeWindow: '1 minute' } };
    }
  });
  await app.register(multipart, { limits: { fileSize: MAX_AUDIO_BYTES, files: 1, fields: 10 } });

  app.setErrorHandler((err: Error & { statusCode?: number }, _req, reply) => {
    if (err instanceof z.ZodError) return reply.code(400).send({ error: 'invalid_request', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    const code = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
    if (code === 500) app.log.error(err);
    return reply.code(code).send({ error: code === 500 ? 'internal_error' : err.message });
  });

  // NFR9: every /v1 route except register needs the owner's bearer token. Rows are always filtered by userId.
  const auth = async (req: FastifyRequest, reply: FastifyReply) => {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
    const user = m ? await prisma.user.findUnique({ where: { tokenHash: sha256(m[1]!) }, select: { id: true } }) : null;
    if (!user) return reply.code(401).send({ error: 'unauthorized' });
    req.userId = user.id;
  };

  app.get('/health', async () => ({ ok: true, stt: deps.stt.name, llm: deps.llm.name, aiBudget: budgetStatus() }));

  /** Creates an account and returns its token once. The app keeps it in secure storage. */
  app.post('/v1/auth/register', { config: { rateLimit: { max: config.REGISTER_PER_HOUR, timeWindow: '1 hour' } } }, async (_req, reply) => {
    const token = newToken();
    const user = await prisma.user.create({ data: { tokenHash: sha256(token) } });
    return reply.code(201).send({ userId: user.id, token });
  });

  app.register(async (r) => {
    r.addHook('preHandler', auth);

    // ---------- Profile ----------
    r.get('/v1/profile', async (req) => {
      const u = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
      return { profile: u.profile ?? null, keepAfterPilot: u.keepAfterPilot };
    });

    r.put('/v1/profile', async (req) => {
      const profile = ProfileBody.parse(req.body);
      await prisma.user.update({ where: { id: req.userId }, data: { profile } });
      return { profile };
    });

    /** FR21: participant asks to keep their data after the pilot. */
    r.put('/v1/profile/keep-after-pilot', async (req) => {
      const { keep } = z.object({ keep: z.boolean() }).parse(req.body);
      await prisma.user.update({ where: { id: req.userId }, data: { keepAfterPilot: keep } });
      return { keepAfterPilot: keep };
    });

    /** LinkedIn "Save to PDF" export. Parsed in memory and discarded; only the parsed fields are returned. */
    r.post('/v1/profile/linkedin-pdf', async (req, reply) => {
      const file = await req.file();
      if (!file) return reply.code(400).send({ error: 'file_required' });
      const buf = await file.toBuffer();
      if (buf.subarray(0, 5).toString() !== '%PDF-') return reply.code(415).send({ error: 'not_a_pdf' });
      const text = await pdfText(new Uint8Array(buf)).catch(() => '');
      if (text.trim().length < 20) return reply.code(422).send({ error: 'no_text_in_pdf' });
      return parseLinkedInText(text);
    });

    agenticRoutes(r, deps);

    // ---------- Live consent preview (phone recording only) ----------
    /**
     * multipart `audio`: the phone recording so far (first ~40 s). Transcribed with speaker labels and
     * read by the code consent rules. Display only: the finished upload is decided again in full.
     * The audio is never stored: it exists in a private temp dir for one STT call.
     */
    const liveBusy = new Set<string>();
    r.post('/v1/live/consent', async (req, reply) => {
      const q = req.query as { seq?: string; mode?: string; skip?: string };
      const mode = q.mode === 'fast' ? 'fast' : 'voices';
      // Seconds of audio to skip (the announcement): less audio, faster answer.
      const skip = Math.min(20, Math.max(0, Number(q.skip ?? 0) || 0));
      const key = `${req.userId}:${mode}`;
      if (liveBusy.has(key)) return reply.code(429).send({ error: 'busy' });
      // Live preview is optional: it stops at the daily budget (the full check after Stop always runs).
      if (!canSpend(mode === 'fast' ? 'transcribe_quick' : 'transcribe')) return reply.code(429).send({ error: 'budget' });
      const file = await req.file();
      if (!file) return reply.code(400).send({ error: 'audio_required' });
      const data = await file.toBuffer();
      if (data.length < 2000) return mode === 'fast' ? { said: 'none', quote: '' } : { voices: [], decision: 'unclear', reason: null, basis: 'no_speech' };
      liveBusy.add(key);
      try {
        const window = Math.max(5, CONSENT_WINDOW_SEC + 5 - skip);
        if (mode === 'fast') {
          // Words only (~1-2 s): shows a yes or a no as soon as it is said. Voices come from the slower call.
          const text = await withAudioBuffer(data, window, async (f) => (deps.stt.quick ? deps.stt.quick(f) : (await deps.stt.transcribe(f, { recordingId: `live-${req.userId}`, seq: 0, purpose: 'consent' })).map((x) => x.text).join(' ')), skip);
          return quickConsent(text);
        }
        const seq = Number(q.seq ?? 0) || 0;
        const segments = await withAudioBuffer(data, window, (f) => deps.stt.transcribe(f, { recordingId: `live-${req.userId}`, seq, purpose: 'consent' }), skip);
        return liveConsent(segments.map((x) => ({ ...x, t: x.t + skip })));
      } catch (e) {
        req.log.warn({ err: (e as Error).message }, 'live consent failed');
        return reply.code(502).send({ error: 'stt_failed' });
      } finally {
        liveBusy.delete(key);
      }
    });

    /**
     * Phone only: the audio-so-far, every ~30 s while still recording. Same consent rules as the
     * finished upload. Audio is not stored. The later POST /v1/recordings with the same prepId
     * (clientUploadId) reuses whatever this already decided / transcribed.
     */
    r.post('/v1/live/prep', async (req, reply) => {
      const q = req.query as { prepId?: string; untilSec?: string };
      const prepId = String(q.prepId ?? '').trim();
      if (prepId.length < 8 || prepId.length > 100) return reply.code(400).send({ error: 'prep_id' });
      const untilSec = Math.max(0, Math.min(60 * 60, Number(q.untilSec ?? 0) || 0));
      if (warmupBusy(req.userId, prepId)) return reply.code(429).send({ error: 'busy' });
      const file = await req.file();
      if (!file) return reply.code(400).send({ error: 'audio_required' });
      const data = await file.toBuffer();
      if (data.length < 2000) return { decision: null, untilSec: 0 };
      try {
        const r = await feedWarmup(req.userId, prepId, data, deps, untilSec);
        if (r.busy) return reply.code(429).send({ error: 'busy' });
        return r;
      } catch (e) {
        req.log.warn({ err: (e as Error).message }, 'live prep failed');
        return reply.code(502).send({ error: 'stt_failed' });
      }
    });

    // ---------- Recordings (FR11) ----------
    /**
     * multipart: audio (file), clientUploadId, startedAt (ms), source ("badge"|"phone").
     * Idempotent on clientUploadId: a retried upload returns the first one, so an interrupted transfer can resume.
     * The client deletes from the badge only after this returns (FR12).
     */
    r.post('/v1/recordings', async (req, reply) => {
      const file = await req.file();
      if (!file) return reply.code(400).send({ error: 'audio_required' });
      // Metadata as multipart fields sent before the file, or as query parameters (expo-file-system uploads).
      const q = req.query as Record<string, string | undefined>;
      const f = (k: string) => {
        const v = file.fields[k];
        return v && !Array.isArray(v) && v.type === 'field' ? String(v.value) : q[k];
      };
      const meta = z
        .object({
          clientUploadId: z.string().min(8).max(100),
          startedAt: z.coerce.number().int().positive(),
          source: z.enum(['badge', 'phone']),
          crc32: z
            .string()
            .regex(/^[0-9a-f]{8}$/i)
            .transform((x) => x.toLowerCase())
            .optional(),
        })
        .parse({ clientUploadId: f('clientUploadId'), startedAt: f('startedAt'), source: f('source'), crc32: f('crc32') });

      const existing = await prisma.recording.findUnique({ where: { userId_clientUploadId: { userId: req.userId, clientUploadId: meta.clientUploadId } } });
      if (existing) {
        await file.toBuffer().catch(() => {}); // drain
        return reply.code(200).send({ id: existing.id, status: existing.status, duplicate: true });
      }

      const data = await file.toBuffer();
      if (file.file.truncated) return reply.code(413).send({ error: 'audio_too_large' });
      if (data.length < 1000) return reply.code(400).send({ error: 'audio_empty' });
      // NFR7: the file must arrive exactly as the badge wrote it. The client retries on 422.
      const got = crc32(data).toString(16).padStart(8, '0');
      if (meta.crc32 && meta.crc32 !== got) return reply.code(422).send({ error: 'crc_mismatch' });

      const rec = await prisma.recording.create({
        data: {
          userId: req.userId,
          clientUploadId: meta.clientUploadId,
          source: meta.source,
          startedAt: new Date(meta.startedAt),
          crc32: got,
          sizeBytes: data.length,
        },
      });
      await logEvent('upload_received', { userId: req.userId, data: { recordingId: rec.id, source: meta.source, bytes: data.length } });
      try {
        const audioPath = await storeAudio(rec.id, data);
        await prisma.recording.update({ where: { id: rec.id }, data: { audioPath } });
      } catch (e) {
        await prisma.recording.delete({ where: { id: rec.id } });
        throw e;
      }
      void processRecording(rec.id, deps);
      return reply.code(202).send({ id: rec.id, status: 'received', duplicate: false });
    });

    r.get('/v1/recordings', async (req) => {
      const rows = await prisma.recording.findMany({
        where: { userId: req.userId, status: { not: 'done' } },
        orderBy: { startedAt: 'desc' },
        select: { id: true, clientUploadId: true, startedAt: true, status: true },
      });
      return rows.map((x) => ({ ...x, startedAt: x.startedAt.getTime() }));
    });

    r.get('/v1/recordings/:id', async (req, reply) => {
      const { id } = req.params as { id: string };
      const rec = await prisma.recording.findFirst({ where: { id, userId: req.userId }, include: { conversation: { select: { id: true } } } });
      if (!rec) return reply.code(404).send({ error: 'not_found' });
      return {
        id: rec.id,
        status: rec.status,
        conversationId: rec.status === 'done' ? (rec.conversation?.id ?? null) : null,
        steps: Array.isArray(rec.trace) ? rec.trace : [],
      };
    });

    // ---------- Conversations (FR18-19) ----------
    r.get('/v1/conversations', async (req) => {
      const rows = await prisma.conversation.findMany({
        where: { userId: req.userId, recording: { status: 'done' } },
        orderBy: { startedAt: 'desc' },
      });
      return rows.map(toWire).filter((c): c is Conversation => c !== null);
    });

    r.get('/v1/conversations/:id', async (req, reply) => {
      const { id } = req.params as { id: string };
      const row = await prisma.conversation.findFirst({ where: { id, userId: req.userId, recording: { status: 'done' } } });
      const c = row && toWire(row);
      return c ?? reply.code(404).send({ error: 'not_found' });
    });

    /** Agent steps that produced this conversation (metadata only, see pipeline/trace.ts). */
    r.get('/v1/conversations/:id/steps', async (req, reply) => {
      const { id } = req.params as { id: string };
      const row = await prisma.conversation.findFirst({ where: { id, userId: req.userId }, select: { recording: { select: { trace: true } } } });
      if (!row) return reply.code(404).send({ error: 'not_found' });
      return Array.isArray(row.recording.trace) ? row.recording.trace : [];
    });

    /** FR19, NFR11: removes summary, transcript and audio. Row delete cascades; audio file removed first. */
    r.delete('/v1/conversations/:id', async (req, reply) => {
      const { id } = req.params as { id: string };
      const row = await prisma.conversation.findFirst({ where: { id, userId: req.userId }, include: { recording: true } });
      if (!row) return reply.code(404).send({ error: 'not_found' });
      await deleteAudio(row.recording.audioPath);
      await prisma.recording.delete({ where: { id: row.recordingId } });
      await logEvent('conversation_deleted', { userId: req.userId, conversationId: id, data: { decision: row.decision } });
      return reply.code(204).send();
    });

    /** FR22: ratings are events only (NFR3-4). */
    r.post('/v1/conversations/:id/ratings', async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = RatingBody.parse(req.body);
      const row = await prisma.conversation.findFirst({ where: { id, userId: req.userId, decision: 'agreed' }, select: { id: true } });
      if (!row) return reply.code(404).send({ error: 'not_found' });
      await logEvent('rating', { userId: req.userId, conversationId: id, data: { target: body.target, score: body.score } });
      return reply.code(204).send();
    });

    /** FR22 client-side events (transfer stats, declines on the badge). Numbers and codes only. */
    r.post('/v1/logs', async (req, reply) => {
      const body = z
        .object({
          kind: z.enum(CLIENT_EVENTS),
          data: z.record(z.string().max(40), z.union([z.number(), z.boolean(), z.string().max(40)])).default({}),
        })
        .parse(req.body);
      await logEvent(body.kind, { userId: req.userId, data: body.data });
      return reply.code(204).send();
    });
  });

  return app;
}
