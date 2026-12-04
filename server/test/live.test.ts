import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32 } from 'node:zlib';

import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { fixGrowingWav } from '../src/pipeline/audio.js';
import { liveConsent } from '../src/pipeline/consent.js';
import { RulesLlm } from '../src/providers/llm.js';
import { AGREED, DECLINED, ScriptStt, UNCLEAR } from './doubles.js';

describe('liveConsent (phone preview)', () => {
  it('lists each voice with its own yes', () => {
    const r = liveConsent(AGREED);
    expect(r.decision).toBe('agreed');
    expect(r.voices.length).toBeGreaterThanOrEqual(2);
    expect(r.voices.every((v) => v.stance === 'yes')).toBe(true);
  });
  it('marks the voice that said no', () => {
    const r = liveConsent(DECLINED);
    expect(r.decision).toBe('declined');
    expect(r.voices.some((v) => v.stance === 'no')).toBe(true);
  });
  it('never shows agreed for one voice', () => {
    expect(liveConsent(UNCLEAR).decision).not.toBe('agreed');
  });
});

describe('fixGrowingWav', () => {
  it('rewrites placeholder sizes so ffmpeg reads a file still being recorded', () => {
    const wav = path.join(tmpdir(), 'nb-growing.wav');
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=duration=2', '-ar', '16000', '-ac', '1', wav]);
    const full = readFileSync(wav);
    const cut = Buffer.from(full.subarray(0, Math.floor(full.length * 0.6)));
    const dataAt = cut.indexOf('data');
    cut.writeUInt32LE(0, 4);
    cut.writeUInt32LE(0, dataAt + 4);
    const fixed = fixGrowingWav(cut);
    expect(fixed.readUInt32LE(dataAt + 4)).toBe(cut.length - dataAt - 8);
    expect(fixed.readUInt32LE(4)).toBe(cut.length - 8);
  });
  it('passes other formats through', () => {
    const b = Buffer.from('not a wav file at all, just some bytes to test with here....');
    expect(fixGrowingWav(b)).toBe(b);
  });
});

describe('POST /v1/live/consent', () => {
  let app: FastifyInstance;
  let audio: Buffer;
  beforeAll(async () => {
    app = await buildApp({ stt: new ScriptStt([AGREED, DECLINED]), llm: new RulesLlm() });
    const wav = path.join(tmpdir(), 'nb-live.wav');
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=duration=3', wav]);
    audio = readFileSync(wav);
  });
  afterAll(() => app.close());

  const post = async (token: string, seq: number) => {
    const b = '----nb' + seq;
    const payload = Buffer.concat([
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="audio"; filename="live.wav"\r\nContent-Type: audio/wav\r\n\r\n`),
      audio,
      Buffer.from(`\r\n--${b}--\r\n`),
    ]);
    return app.inject({
      method: 'POST',
      url: `/v1/live/consent?seq=${seq}`,
      headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/form-data; boundary=${b}` },
      payload,
    });
  };

  it('needs a token', async () => {
    expect((await post('nope', 0)).statusCode).toBe(401);
  });

  it('returns voices and a preview decision', async () => {
    const { token } = (await app.inject({ method: 'POST', url: '/v1/auth/register' })).json<{ token: string }>();
    const ok = await post(token, 0);
    expect(ok.statusCode).toBe(200);
    expect(ok.json().decision).toBe('agreed');
    const no = await post(token, 1);
    expect(no.json().decision).toBe('declined');
  });
});

describe('POST /v1/live/prep then recordings reuses the work', () => {
  let app: FastifyInstance;
  let audio: Buffer;
  const stt = new ScriptStt([AGREED]);
  beforeAll(async () => {
    app = await buildApp({ stt, llm: new RulesLlm() });
    const wav = path.join(tmpdir(), 'nb-prep.wav');
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=duration=3', wav]);
    audio = readFileSync(wav);
  });
  afterAll(() => app.close());

  function filePart(boundary: string, buf: Buffer) {
    return Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="audio"; filename="rec.wav"\r\nContent-Type: audio/wav\r\n\r\n`),
      buf,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
  }

  it('skips consent STT on the finished upload when prep already decided', async () => {
    const { token } = (await app.inject({ method: 'POST', url: '/v1/auth/register' })).json<{ token: string }>();
    const auth = { authorization: `Bearer ${token}` };
    const prepId = 'phone-prep01';
    const prep = await app.inject({
      method: 'POST',
      url: `/v1/live/prep?prepId=${prepId}&untilSec=30`,
      headers: { ...auth, 'content-type': 'multipart/form-data; boundary=nbprep' },
      payload: filePart('nbprep', audio),
    });
    expect(prep.statusCode).toBe(200);
    expect(prep.json().decision).toBe('agreed');
    const afterPrep = stt.calls.length;
    expect(afterPrep).toBeGreaterThanOrEqual(1);

    const crc = crc32(audio).toString(16).padStart(8, '0');
    const rec = await app.inject({
      method: 'POST',
      url: `/v1/recordings?clientUploadId=${prepId}&startedAt=${Date.now()}&source=phone&crc32=${crc}`,
      headers: { ...auth, 'content-type': 'multipart/form-data; boundary=nbup' },
      payload: filePart('nbup', audio),
    });
    expect(rec.statusCode).toBe(202);
    const id = rec.json().id as string;
    let done: { status: string; conversationId: string | null } | undefined;
    for (let i = 0; i < 200; i++) {
      const r = (await app.inject({ method: 'GET', url: `/v1/recordings/${id}`, headers: auth })).json();
      if (r.status === 'done' || r.status === 'failed') {
        done = r;
        break;
      }
      await new Promise((res) => setTimeout(res, 50));
    }
    expect(done?.status).toBe('done');
    expect(done?.conversationId).toBeTruthy();
    expect(stt.calls.length).toBe(afterPrep);
  });
});

import { quickConsent } from '../src/pipeline/consent.js';

describe('quickConsent (fast lane, words only)', () => {
  it('finds a yes, and a no wins over any yes', () => {
    expect(quickConsent('Sure, go ahead. Yes, fine by me.').said).toBe('yes');
    expect(quickConsent('Yes. Actually no, I would rather not.')).toEqual({ said: 'no', quote: 'Actually no, I would rather not.', yesCount: 0 });
    expect(quickConsent('Yes, go ahead. Sure, fine by me.').yesCount).toBe(2);
    expect(quickConsent('So what do you do?').said).toBe('none');
  });
  it('ignores the announcement itself', () => {
    expect(quickConsent('If everyone agrees, please say yes. If anyone says no, the recording is deleted.').said).toBe('none');
  });
});

describe('quickConsent ignores the announcement tail', () => {
  it('"says no, the recording is deleted." then a yes', () => {
    expect(quickConsent('says no, the recording is deleted. Yes, of course.').said).toBe('yes');
    expect(quickConsent('Says no. Yes.').said).toBe('yes');
  });
});
