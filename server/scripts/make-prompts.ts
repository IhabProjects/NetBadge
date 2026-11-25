/**
 * Spoken prompts (FR3 announcement, FR5 "Recording deleted") with OpenAI TTS.
 * Writes the badge copies (raw 16 kHz s16le, embedded in flash) and the phone copies (m4a).
 *   npm run prompts                       # default voice
 *   npm run prompts -- --voice marin --tempo 1.1 --out /tmp/try   # try a voice without overwriting
 * The wording must stay the SRD text (src/lib/vocab.ts ANNOUNCEMENT); "09-08" is spelled out for speech.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import OpenAI from 'openai';

import { config } from '../src/config.js';
import { ANNOUNCEMENT } from '../src/lib/vocab.js';

const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const VOICE = arg('voice') ?? 'marin';
const TEMPO = Number(arg('tempo') ?? '1.15'); // pitch-preserving speed-up on top of the brisk delivery
const OUT = arg('out');

const INSTRUCTIONS =
  'Warm, confident, clear announcer. Brisk, steady pace, like a well-produced public notice: no pauses between words, short natural pauses only at full stops. ' +
  'Friendly and reassuring, not robotic. Neutral international English accent. Read "zero-nine zero-eight" as a law number.';

const prompts = {
  announce: ANNOUNCEMENT.replace('09-08', 'zero-nine zero-eight'),
  deleted: 'Recording deleted.',
};

const root = path.resolve(import.meta.dirname, '../..');
const badgeDir = OUT ?? path.join(root, 'firmware/data');
const phoneDir = OUT ?? path.join(root, 'client/assets/audio');
mkdirSync(badgeDir, { recursive: true });
mkdirSync(phoneDir, { recursive: true });

const ai = new OpenAI({ apiKey: config.OPENAI_API_KEY });
const tmp = mkdtempSync(path.join(tmpdir(), 'nb-tts-'));
const ff = (...a: string[]) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a]);

try {
  for (const [name, text] of Object.entries(prompts)) {
    const res = await ai.audio.speech.create({ model: 'gpt-4o-mini-tts', voice: VOICE, input: text, instructions: INSTRUCTIONS, response_format: 'wav' });
    const raw = path.join(tmp, `${name}.wav`);
    writeFileSync(raw, Buffer.from(await res.arrayBuffer()));
    // Trim leading/trailing silence, speed up, normalise loudness (small badge speaker, noisy rooms).
    const filt = `silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,atempo=${TEMPO},loudnorm=I=-14:TP=-1.5:LRA=7`;
    const clean = path.join(tmp, `${name}-clean.wav`);
    ff('-i', raw, '-af', filt, '-ar', '44100', '-ac', '1', clean);
    ff('-i', clean, '-ac', '1', '-ar', '16000', '-f', 's16le', path.join(badgeDir, `${name}.pcm`));
    ff('-i', clean, '-ac', '1', '-ar', '44100', '-c:a', 'aac', '-b:a', '96k', path.join(phoneDir, `${name}.m4a`));
    const sec = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', clean]).toString());
    console.log(`${name.padEnd(9)} ${sec.toFixed(2)} s  voice=${VOICE} tempo=${TEMPO}`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
