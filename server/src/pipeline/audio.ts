/**
 * Encrypted audio storage and ffmpeg helpers. Plain audio only ever exists in a private
 * temp dir for the length of one STT call, then it is removed.
 */
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { config } from '../config.js';
import { decrypt, encrypt } from '../lib/crypto.js';

const run = promisify(execFile);
const audioDir = path.resolve(config.STORAGE_DIR, 'audio');

export async function storeAudio(recordingId: string, data: Buffer): Promise<string> {
  await mkdir(audioDir, { recursive: true, mode: 0o700 });
  const p = path.join(audioDir, `${recordingId}.enc`);
  await writeFile(p, encrypt(data), { mode: 0o600 });
  return p;
}

export async function deleteAudio(p: string | null | undefined): Promise<void> {
  if (p) await rm(p, { force: true });
}

/**
 * Decrypts to a temp dir, converts with ffmpeg (mono 16 kHz mp3; first `seconds` only if given),
 * runs `fn` on the result, then removes the temp dir whatever happens.
 */
export async function withPlainAudio<T>(encPath: string, seconds: number | null, fn: (file: string) => Promise<T>): Promise<T> {
  return withAudioBuffer(decrypt(await readFile(encPath)), seconds, fn);
}

/** Same as withPlainAudio for audio already in memory (live consent preview: never stored). */
export async function withAudioBuffer<T>(data: Buffer, seconds: number | null, fn: (file: string) => Promise<T>, skip = 0): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), 'netbadge-'));
  try {
    const src = path.join(dir, 'in');
    const out = path.join(dir, 'out.mp3');
    await writeFile(src, fixGrowingWav(data), { mode: 0o600 });
    const trim = seconds === null ? [] : ['-t', String(seconds)];
    const from = skip > 0 ? ['-ss', String(skip)] : [];
    await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...from, '-i', src, ...trim, '-ac', '1', '-ar', '16000', '-c:a', 'libmp3lame', '-b:a', '48k', out]);
    return await fn(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function probeDuration(encPath: string): Promise<number | null> {
  return withPlainAudio(encPath, null, async (file) => {
    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
    const n = Number.parseFloat(stdout.trim());
    return Number.isFinite(n) ? Math.round(n) : null;
  }).catch(() => null);
}

/**
 * A WAV file read while it is still being recorded has placeholder sizes in its header.
 * Rewrites the RIFF and data chunk sizes to match the bytes present. Other formats pass through.
 */
export function fixGrowingWav(buf: Buffer): Buffer {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return buf;
  const out = Buffer.from(buf);
  let o = 12;
  while (o + 8 <= out.length) {
    const id = out.toString('ascii', o, o + 4);
    if (id === 'data') {
      out.writeUInt32LE(out.length - (o + 8), o + 4);
      out.writeUInt32LE(out.length - 8, 4);
      return out;
    }
    o += 8 + out.readUInt32LE(o + 4) + (out.readUInt32LE(o + 4) % 2);
  }
  return out;
}
