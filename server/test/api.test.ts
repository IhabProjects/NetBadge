import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32 } from 'node:zlib';

import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { sweepStale } from '../src/pipeline/run.js';
import { RulesLlm } from '../src/providers/llm.js';
import { AGREED, DECLINED, ScriptStt, UNCLEAR } from './doubles.js';

let app: FastifyInstance;
const stt = new ScriptStt([AGREED, DECLINED, UNCLEAR]);
const deps = { stt, llm: new RulesLlm() };

const wav = path.join(tmpdir(), 'netbadge-test.wav');
let audio: Buffer;

const register = async () => (await app.inject({ method: 'POST', url: '/v1/auth/register' })).json<{ token: string; userId: string }>();
const as = (token: string) => ({ authorization: `Bearer ${token}` });

function multipart(fields: Record<string, string>, file: Buffer, name = 'audio') {
  const b = '----nb' + Math.random().toString(16).slice(2);
  const parts: Buffer[] = Object.entries(fields).map(([k, v]) => Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${name}"; filename="rec.wav"\r\nContent-Type: audio/wav\r\n\r\n`), file, Buffer.from(`\r\n--${b}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${b}` } };
}

const crcHex = (b: Buffer) => crc32(b).toString(16).padStart(8, '0');

async function upload(token: string, clientUploadId: string, startedAt = Date.now(), extra: Record<string, string> = {}) {
  const body = multipart({ clientUploadId, startedAt: String(startedAt), source: 'badge', crc32: crcHex(audio), ...extra }, audio);
  return app.inject({ method: 'POST', url: '/v1/recordings', headers: { ...as(token), ...body.headers }, payload: body.payload });
}

async function waitDone(token: string, id: string) {
  for (let i = 0; i < 200; i++) {
    const r = (await app.inject({ method: 'GET', url: `/v1/recordings/${id}`, headers: as(token) })).json();
    if (r.status === 'done' || r.status === 'failed') return r as { status: string; conversationId: string | null };
    await new Promise((res) => setTimeout(res, 50));
  }
  throw new Error('timeout');
}

async function record(token: string, n: number, startedAt = Date.now()) {
  const res = await upload(token, `upload-${n}-${Math.random().toString(16).slice(2, 10)}`, startedAt);
  expect(res.statusCode).toBe(202);
  const done = await waitDone(token, res.json().id);
  return { recordingId: res.json().id as string, ...done };
}

beforeAll(async () => {
  await prisma.log.deleteMany();
  await prisma.user.deleteMany();
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', wav]);
  audio = readFileSync(wav);
  app = await buildApp(deps);
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
  rmSync('./storage-test', { recursive: true, force: true });
  rmSync(wav, { force: true });
});

describe('pipeline (badge upload -> consent -> transcript -> summary)', () => {
  it('agreed / declined / unclear; newest first; FR9 shape; audio deleted', async () => {
    const u = await register();
    const t0 = Date.now() - 3_600_000;
    const a = await record(u.token, 0, t0);
    const d = await record(u.token, 1, t0 + 1000);
    const c = await record(u.token, 2, t0 + 2000);

    const get = async (id: string) => (await app.inject({ method: 'GET', url: `/v1/conversations/${id}`, headers: as(u.token) })).json();
    const agreed = await get(a.conversationId!);
    expect(agreed.decision).toBe('agreed');
    expect(agreed.consent).toHaveLength(2);
    expect(agreed.durationSec).toBe(4); // ffprobe of the uploaded file
    expect(agreed.summary.kind).toBe('points');
    for (const p of [...agreed.summary.who, ...agreed.summary.discussed, ...agreed.summary.followUp]) {
      expect(agreed.transcript.some((s: { t: number }) => s.t === p.t)).toBe(true);
    }
    const declined = await get(d.conversationId!);
    expect(Object.keys(declined).sort()).toEqual(['decision', 'eventId', 'id', 'reason', 'startedAt']);
    expect(declined.reason).toBe('Someone said no');
    expect((await get(c.conversationId!)).reason).toBe('No clear yes from everyone');

    const list = (await app.inject({ method: 'GET', url: '/v1/conversations', headers: as(u.token) })).json();
    expect(list.map((x: { id: string }) => x.id)).toEqual([c.conversationId, d.conversationId, a.conversationId]);

    for (const r of [a, d, c]) {
      const rec = await prisma.recording.findUniqueOrThrow({ where: { id: r.recordingId } });
      expect(rec.audioPath).toBeNull();
      expect(existsSync(path.resolve('./storage-test/audio', `${r.recordingId}.enc`))).toBe(false);
      expect(rec.decidedAt).not.toBeNull();
    }
    // FR8: declined/unclear never reached the full transcript stage. 3 consent calls + 1 full call.
    expect(stt.calls.filter((x) => x === 'full')).toHaveLength(1);

    // Agent trace: every step shown, all finished, and no conversation content in it (FR22).
    type Step = { agent: string; label: string; detail?: string; state: string };
    const steps = async (id: string) => (await app.inject({ method: 'GET', url: `/v1/conversations/${id}/steps`, headers: as(u.token) })).json<Step[]>();
    const sa = await steps(a.conversationId!);
    expect(sa.map((x) => x.agent)).toEqual(['intake', 'consent', 'consent', 'consent', 'librarian', 'transcriber', 'privacy', 'summarizer', 'summarizer', 'contact']);
    expect(sa.every((x) => x.state === 'done')).toBe(true);
    expect(sa[3]?.detail).toMatch(/^agreed/);
    const sd = await steps(d.conversationId!);
    expect(sd.map((x) => x.agent)).toEqual(['intake', 'consent', 'consent', 'consent', 'privacy', 'librarian']);
    expect(sd[3]?.detail).toMatch(/^declined/);
    const words = new Set(agreed.transcript.flatMap((s: { text: string }) => s.text.toLowerCase().match(/[a-z]{6,}/g) ?? []));
    const traceText = JSON.stringify([sa, sd]).toLowerCase();
    const leaked = [...words].filter((w) => traceText.includes(w as string) && !/speaker|server|transcript|summary|checking|agreed|declined|conversation|voices/.test(w as string));
    expect(leaked).toEqual([]);
    const live = (await app.inject({ method: 'GET', url: `/v1/recordings/${a.recordingId}`, headers: as(u.token) })).json();
    expect(live.steps).toHaveLength(sa.length);
  });
});

describe('upload integrity (FR11, NFR7, NFR8)', () => {
  it('is idempotent on clientUploadId', async () => {
    const u = await register();
    const first = await upload(u.token, 'same-upload-0001');
    expect(first.statusCode).toBe(202);
    await waitDone(u.token, first.json().id);
    const again = await upload(u.token, 'same-upload-0001');
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ id: first.json().id, duplicate: true });
  });

  it('rejects a corrupted transfer (CRC mismatch)', async () => {
    const u = await register();
    const res = await upload(u.token, 'bad-crc-000001', Date.now(), { crc32: 'deadbeef' });
    expect(res.statusCode).toBe(422);
    expect(await prisma.recording.count({ where: { userId: u.userId } })).toBe(0);
  });

  it('accepts metadata as query parameters', async () => {
    const u = await register();
    const body = multipart({}, audio);
    const res = await app.inject({ method: 'POST', url: `/v1/recordings?clientUploadId=query-meta-0001&startedAt=${Date.now()}&source=phone&crc32=${crcHex(audio)}`, headers: { ...as(u.token), ...body.headers }, payload: body.payload });
    expect(res.statusCode).toBe(202);
    await waitDone(u.token, res.json().id);
  });

  it('requires source', async () => {
    const u = await register();
    const body = multipart({ clientUploadId: 'no-source-0001', startedAt: String(Date.now()) }, audio);
    expect((await app.inject({ method: 'POST', url: '/v1/recordings', headers: { ...as(u.token), ...body.headers }, payload: body.payload })).statusCode).toBe(400);
  });

  it('audio at rest is encrypted', async () => {
    const u = await register();
    const { id } = (await upload(u.token, 'enc-check-00001')).json();
    const enc = path.resolve('./storage-test/audio', `${id}.enc`);
    if (existsSync(enc)) expect(readFileSync(enc).includes(audio.subarray(0, 64))).toBe(false);
    await waitDone(u.token, id);
  });
});

describe('auth (NFR9)', () => {
  it('rejects missing or wrong tokens', async () => {
    expect((await app.inject({ method: 'GET', url: '/v1/conversations' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/v1/conversations', headers: as('nope') })).statusCode).toBe(401);
  });

  it("one user cannot read or delete another user's conversation", async () => {
    const a = await register();
    const b = await register();
    const { conversationId } = await record(a.token, 0);
    expect((await app.inject({ method: 'GET', url: `/v1/conversations/${conversationId}`, headers: as(b.token) })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/v1/conversations/${conversationId}`, headers: as(b.token) })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/v1/conversations', headers: as(b.token) })).json()).toEqual([]);
  });
});

describe('delete, ratings, events (FR19, FR22)', () => {
  it('delete removes every row; events hold no content', async () => {
    const u = await register();
    const { conversationId } = await record(u.token, 0);
    const c = (await app.inject({ method: 'GET', url: `/v1/conversations/${conversationId}`, headers: as(u.token) })).json();
    expect((await app.inject({ method: 'POST', url: `/v1/conversations/${c.id}/ratings`, headers: as(u.token), payload: { target: 'summary', score: 5 } })).statusCode).toBe(204);
    expect((await app.inject({ method: 'POST', url: '/v1/logs', headers: as(u.token), payload: { kind: 'badge_transfer', data: { bytes: 1234, ms: 900 } } })).statusCode).toBe(204);
    expect((await app.inject({ method: 'POST', url: '/v1/logs', headers: as(u.token), payload: { kind: 'transcript_text', data: {} } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'DELETE', url: `/v1/conversations/${c.id}`, headers: as(u.token) })).statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: `/v1/conversations/${c.id}`, headers: as(u.token) })).statusCode).toBe(404);
    expect(await prisma.conversation.count({ where: { id: c.id } })).toBe(0);

    const events = await prisma.log.findMany({ where: { userId: u.userId } });
    expect(events.map((e) => e.kind).sort()).toEqual(['audio_deleted', 'badge_transfer', 'consent_decision', 'conversation_deleted', 'rating', 'summary_ready', 'upload_received']);
    const dump = JSON.stringify(events);
    for (const word of ['payments', 'Casablanca', 'incubator', 'fine', c.title]) expect(dump).not.toContain(word);
  });
});

describe('NFR12 sweep', () => {
  it('a recording undecided after 1 h loses its audio and becomes Not recorded', async () => {
    const u = await register();
    const rec = await prisma.recording.create({
      data: { userId: u.userId, clientUploadId: 'stuck-000001', source: 'badge', startedAt: new Date(), status: 'failed', createdAt: new Date(Date.now() - 2 * 3600_000) },
    });
    expect(await sweepStale()).toBeGreaterThanOrEqual(1);
    const conv = await prisma.conversation.findUniqueOrThrow({ where: { recordingId: rec.id } });
    expect(conv.decision).toBe('unclear');
    expect(conv.payload).toBeNull();
  });
});

describe('profile', () => {
  it('filters interests to the shared vocabulary and limits', async () => {
    const u = await register();
    const res = await app.inject({
      method: 'PUT',
      url: '/v1/profile',
      headers: as(u.token),
      payload: { name: 'Mahmoud Tatari', industries: ['Fintech', 'Crypto', 'SaaS', 'Edtech', 'Media'], goals: ['Meet investors'], topics: [], consentPledge: true, onboarded: true },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().profile.industries).toEqual(['Fintech', 'SaaS', 'Edtech']);
    expect((await app.inject({ method: 'GET', url: '/v1/profile', headers: as(u.token) })).json().profile.name).toBe('Mahmoud Tatari');
  });

  it('rejects a non-PDF LinkedIn upload', async () => {
    const u = await register();
    const body = multipart({}, Buffer.from('hello world, not a pdf at all'), 'file');
    const res = await app.inject({ method: 'POST', url: '/v1/profile/linkedin-pdf', headers: { ...as(u.token), ...body.headers }, payload: body.payload });
    expect(res.statusCode).toBe(415);
  });
});
