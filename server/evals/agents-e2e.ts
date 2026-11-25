/**
 * End-to-end agent run on a running server (default http://localhost:8787), with a test account.
 * Builds spoken conversations (OpenAI TTS, two distinct voices, real badge announcement first),
 * uploads them like the phone does, waits for the pipeline, then exercises every agent:
 * events grouping, contact cards, goal ranking, follow-up drafts, promises, Ask, event finder, prep.
 *   npm run eval:agents -- --token <test-token> [--server http://host:8787]
 * Costs a few cents (TTS + STT + model calls). Uses no real person's data.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { crc32 } from 'node:zlib';

import OpenAI from 'openai';

import { config } from '../src/config.js';
import { OUT } from './lib/judge.js';
import { requirePaid } from './lib/paid.js';

const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const SERVER = arg('server') ?? `http://localhost:${config.PORT}`;
const TOKEN = arg('token');
if (!TOKEN) throw new Error('--token <test account token> is required (npm run seed:user -- --password <t>)');
const H = { authorization: `Bearer ${TOKEN}` };
requirePaid('Agent end-to-end run: TTS voices, transcription and every agent', '~$1.50');

type Line = [voice: string, text: string];
const ME = 'cedar';
const SCRIPTS: { id: string; at: string; lines: Line[] }[] = [
  {
    id: 'investor',
    at: '2026-11-24T18:20:00+01:00',
    lines: [
      ['marin', 'Yes, that is fine with me.'],
      [ME, 'Yes, I agree too.'],
      [ME, 'Hi, I am Ihab, I run a fintech studio here in Rabat. What brings you to the demo night?'],
      ['marin', 'I am Salma, a partner at Cedar Seed Fund. We invest in early stage fintech across North Africa.'],
      ['marin', 'We are actively looking for payments startups that already have a few hundred users.'],
      [ME, 'Our personal finance app passed two thousand users last month, mostly in Darija.'],
      ['marin', 'That is interesting. Our next investment committee is in January, so the timing could work.'],
      ['marin', 'Send me your deck by Friday and I will share it with my partners.'],
      [ME, 'I will send you the deck by Friday, thank you.'],
    ],
  },
  {
    id: 'customer',
    at: '2026-11-24T18:45:00+01:00',
    lines: [
      ['coral', 'Sure, go ahead.'],
      [ME, 'Yes, I agree.'],
      ['coral', 'I manage operations for a chain of twelve grocery stores in Casablanca.'],
      ['coral', 'Our biggest headache is cash handling at the checkout, we want our customers to pay by phone.'],
      [ME, 'We are building exactly that, a simple mobile payment for small shops.'],
      ['coral', 'If you can run a pilot in two of our stores in February, I can get approval from our director.'],
      ['coral', 'I will introduce you to our finance director next week.'],
      [ME, 'Perfect, I will prepare a short pilot proposal.'],
    ],
  },
  {
    id: 'student',
    at: '2026-11-24T19:10:00+01:00',
    lines: [
      ['sage', 'Yes, of course.'],
      [ME, 'Yes, fine by me.'],
      ['sage', 'I am a second year student and I am mostly here to discover the startup world.'],
      ['sage', 'I really liked the talk about artificial intelligence in agriculture.'],
      [ME, 'It was a good talk. Are you studying computer science?'],
      ['sage', 'Yes, and I would love to find a summer internship in a startup.'],
    ],
  },
];

const ai = new OpenAI({ apiKey: config.OPENAI_API_KEY });
const dir = path.join(OUT, 'agents-e2e');
mkdirSync(dir, { recursive: true });
const ff = (...a: string[]) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a]);

async function tts(voice: string, text: string, file: string) {
  const r = await ai.audio.speech.create({ model: 'gpt-4o-mini-tts', voice, input: text, response_format: 'wav', instructions: 'Natural, conversational, in a busy networking room.' });
  writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  ff('-i', file, '-ar', '16000', '-ac', '1', '-f', 's16le', file + '.pcm');
}

async function build(s: (typeof SCRIPTS)[number]) {
  const parts = [path.resolve('../firmware/data/announce.pcm')];
  const gap = path.join(dir, 'gap.pcm');
  writeFileSync(gap, Buffer.alloc(16000 * 2 * 0.6));
  for (let i = 0; i < s.lines.length; i++) {
    const [v, t] = s.lines[i]!;
    const f = path.join(dir, `${s.id}-${i}.wav`);
    await tts(v, t, f);
    parts.push(gap, f + '.pcm');
  }
  const raw = Buffer.concat(parts.map((p) => readFileSync(p)));
  const out = path.join(dir, `${s.id}.wav`);
  writeFileSync(out + '.raw', raw);
  ff('-f', 's16le', '-ar', '16000', '-ac', '1', '-i', out + '.raw', out);
  return readFileSync(out);
}

async function call<T>(method: string, p: string, body?: unknown): Promise<T> {
  const res = await fetch(SERVER + p, { method, headers: { ...H, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error(`${method} ${p} ${res.status} ${await res.text()}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

async function upload(s: (typeof SCRIPTS)[number], wav: Buffer) {
  const startedAt = Date.parse(s.at);
  const crc = crc32(wav).toString(16).padStart(8, '0');
  const fd = new FormData();
  fd.append('audio', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), `${s.id}.wav`);
  const qs = new URLSearchParams({ clientUploadId: `e2e-${s.id}-${crc}`, startedAt: String(startedAt), source: 'phone', crc32: crc });
  const res = await fetch(`${SERVER}/v1/recordings?${qs}`, { method: 'POST', headers: H, body: fd });
  const { id } = (await res.json()) as { id: string };
  for (let i = 0; i < 300; i++) {
    const r = await call<{ status: string; conversationId: string | null }>('GET', `/v1/recordings/${id}`);
    if (r.status === 'done' || r.status === 'failed') return r;
    await new Promise((x) => setTimeout(x, 2000));
  }
  throw new Error('pipeline timeout');
}

const log: string[] = [];
const say = (s: string) => {
  console.log(s);
  log.push(s);
};

for (const s of SCRIPTS) {
  const wav = await build(s);
  const r = await upload(s, wav);
  say(`uploaded ${s.id}: ${r.status} ${r.conversationId}`);
}

const events = await call<{ id: string; title: string; counts: { agreed: number } }[]>('GET', '/v1/events');
say(`events: ${events.map((e) => `${e.title || '(auto)'} [${e.counts.agreed}]`).join(', ')}`);
const ev = events.find((e) => e.counts.agreed >= 3) ?? events[0]!;

const detail = await call<{ conversations: { id: string; decision: string; title?: string; contact?: { name: string; role: string; company: string; needs: unknown[]; promises: { by: string; text: string; due: string }[] } }[] }>('GET', `/v1/events/${ev.id}`);
for (const c of detail.conversations) {
  const k = c.contact;
  say(`- ${c.decision} · ${c.title} · contact: ${k ? `${k.name || '?'} / ${k.role || '?'} / ${k.company || '?'} · needs ${k.needs.length} · promises ${k.promises.map((p) => `${p.by}: ${p.text} (${p.due || 'no date'})`).join('; ')}` : 'none'}`);
}

const found = await call<{ candidates: { title: string; confidence: string; brief: { sources: unknown[] } }[] }>('POST', '/v1/events/find', {
  at: Date.parse('2026-11-24T18:00:00+01:00'),
  tz: 'Africa/Casablanca',
  query: 'fintech demo night',
  city: 'Rabat',
});
say(`finder: ${found.candidates.map((c) => `${c.title} (${c.confidence}, ${c.brief.sources.length} sources)`).join(' | ') || 'none'}`);

await call('PATCH', `/v1/events/${ev.id}`, { title: 'Fintech demo night (test)', source: 'manual', goal: 'Meet investors' });
const r1 = await call<{ ranked: { conversationId: string; score: number; reason: string; quote: string }[]; notEnough: string[] }>('POST', `/v1/events/${ev.id}/rank`);
say(`ranking (Meet investors): ${r1.ranked.map((r) => `${r.score} ${detail.conversations.find((c) => c.id === r.conversationId)?.title}: ${r.reason} «${r.quote}»`).join(' || ')} · not enough: ${r1.notEnough.length}`);
await call('PATCH', `/v1/events/${ev.id}`, { goal: 'Find customers' });
const r2 = await call<typeof r1>('POST', `/v1/events/${ev.id}/rank`);
say(`ranking (Find customers): ${r2.ranked.map((r) => `${r.score} ${detail.conversations.find((c) => c.id === r.conversationId)?.title}`).join(' > ')} · not enough: ${r2.notEnough.length}`);

const top = r1.ranked[0]?.conversationId ?? detail.conversations[0]!.id;
for (const ch of ['linkedin', 'email'] as const) {
  const d = await call<{ subject: string; text: string; detailQuote: string }>('POST', `/v1/conversations/${top}/followup`, { channel: ch, language: ch === 'email' ? 'fr' : 'en' });
  say(`draft ${ch}: ${d.subject ? `[${d.subject}] ` : ''}${d.text} (detail: «${d.detailQuote}», ${d.text.length} chars)`);
}

const promises = await call<{ by: string; text: string; who: string }[]>('GET', '/v1/promises');
say(`promises: ${promises.map((p) => `${p.by}: ${p.text}`).join(' | ')}`);

for (const q of ['Who should I send my deck to and by when?', 'Which person could become a customer?']) {
  const a = await call<{ answer: string; citations: { quote: string }[]; steps: string[] }>('POST', '/v1/ask', { question: q });
  say(`ask "${q}": ${a.answer} [${a.citations.length} citations; steps: ${a.steps.join(', ')}]`);
}

const prep = await call<{ pitch: string; lookFor: string[] }>('POST', `/v1/events/${ev.id}/prep`);
say(`prep: ${prep.pitch} · look for: ${prep.lookFor.join('; ')}`);

writeFileSync(path.join(OUT, `agents-e2e-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`), log.join('\n'));
