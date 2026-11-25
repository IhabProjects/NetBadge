/**
 * End-to-end consent eval on audio: the same transcripts as evals/data/consent.jsonl, spoken by
 * different synthetic voices (macOS `say`) after the real badge announcement, with room noise.
 * Runs the real speech-to-text (diarization) and the consent agent, exactly as the pipeline does.
 * Measures what the text eval cannot: whether diarization hears 2 people as 2 speakers.
 *
 *   npm run eval:audio -- --build-only     # just build evals/out/audio/*.wav (no key needed)
 *   npm run eval:audio                     # build + run (needs OPENAI_API_KEY; LLM per LLM_PROVIDER)
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { config } from '../src/config.js';
import { CONSENT_WINDOW_SEC, consentWindow, decideConsent } from '../src/pipeline/consent.js';
import { makeLlm } from '../src/providers/llm.js';
import { requirePaid } from './lib/paid.js';
import { OpenAiStt } from '../src/providers/stt.js';
import { consentCases } from './lib/data.js';
import { OUT } from './lib/judge.js';

const VOICES: Record<string, string> = { 'Speaker A': 'Daniel', 'Speaker B': 'Karen', 'Speaker C': 'Moira' };
const announce = path.resolve('../firmware/data/announce.pcm');
const dir = path.join(OUT, 'audio');
mkdirSync(dir, { recursive: true });

function build(id: string, lines: { t: number; speaker: string; text: string }[]): string {
  const out = path.join(dir, `${id}.wav`);
  const parts: string[] = ['-f', 's16le', '-ar', '16000', '-ac', '1', '-i', announce];
  const filters: string[] = ['[0]adelay=0|0[a0]'];
  let k = 1;
  for (const l of lines) {
    if (l.speaker === 'Badge' || /^\[.*\]$/.test(l.text.trim())) continue;
    const aiff = path.join(dir, `${id}-${k}.aiff`);
    execFileSync('say', ['-v', VOICES[l.speaker] ?? 'Fred', '-o', aiff, l.text]);
    parts.push('-i', aiff);
    filters.push(`[${k}]aresample=16000,adelay=${l.t * 1000}|${l.t * 1000}[a${k}]`);
    k++;
  }
  // Event-room noise under everything (35 s).
  parts.push('-f', 'lavfi', '-t', '35', '-i', 'anoisesrc=color=pink:amplitude=0.02:sample_rate=16000');
  filters.push(`[${k}]anull[a${k}]`);
  const mix = Array.from({ length: k + 1 }, (_, i) => `[a${i}]`).join('');
  filters.push(`${mix}amix=inputs=${k + 1}:duration=longest:normalize=0[m]`);
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...parts, '-filter_complex', filters.join(';'), '-map', '[m]', '-t', '35', '-ac', '1', '-ar', '16000', out]);
  for (let i = 1; i < k; i++) execFileSync('rm', ['-f', path.join(dir, `${id}-${i}.aiff`)]);
  return out;
}

const cases = consentCases();
const files = cases.map((c) => ({ c, file: build(c.id, c.segments) }));
console.log(`Built ${files.length} clips in ${path.relative(process.cwd(), dir)}`);
if (process.argv.includes('--build-only')) process.exit(0);
if (!config.OPENAI_API_KEY) {
  console.log('OPENAI_API_KEY not set: clips built, STT not run.');
  process.exit(0);
}

requirePaid('Spoken-audio eval: 30 clips through speech-to-text and the consent model', '~$0.60');
const stt = new OpenAiStt(config.OPENAI_API_KEY);
const llm = makeLlm();
const rows = [];
for (const { c, file } of files) {
  let raw;
  try {
    raw = await stt.transcribe(file, { purpose: 'consent' });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.log(`${c.id.padEnd(4)} STT error: ${msg.slice(0, 120)}`);
    if (/quota|credit/i.test(msg)) break;
    continue;
  }
  const segs = raw.filter((s) => s.t < CONSENT_WINDOW_SEC);
  const r = decideConsent(segs, await llm.suggestConsent(segs));
  const want = new Set(consentWindow(c.segments).map((s) => s.speaker)).size;
  const got = new Set(consentWindow(segs).map((s) => s.speaker)).size;
  rows.push({ id: c.id, expected: c.expected, decision: r.decision, basis: r.basis, speakersExpected: want, speakersHeard: got, heard: segs.map((s) => `${s.speaker}: ${s.text}`) });
  console.log(`${c.id.padEnd(4)} expected ${c.expected.padEnd(8)} got ${r.decision.padEnd(8)} speakers ${got}/${want}  ${r.basis}`);
}
const falseAgreed = rows.filter((r) => r.expected !== 'agreed' && r.decision === 'agreed').length;
const correct = rows.filter((r) => r.decision === r.expected).length;
const spk = rows.filter((r) => r.speakersHeard === r.speakersExpected).length;
console.log(`\nAudio e2e  stt=openai llm=${llm.name}  correct ${correct}/${rows.length}  false agreed ${falseAgreed} (need 0)  speaker count right ${spk}/${rows.length}`);
const file = path.join(OUT, `audio-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
writeFileSync(file, JSON.stringify(rows, null, 2));
process.exit(falseAgreed ? 1 : 0);
