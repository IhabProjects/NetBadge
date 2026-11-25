/**
 * Speech-to-text behind one interface (NFR15: swap providers without touching the badge).
 * NFR10: the OpenAI API does not train on API data by default; confirm the org's data controls before the pilot.
 */
import { createReadStream } from 'node:fs';

import OpenAI from 'openai';
import type { TranscriptionDiarized, TranscriptionVerbose } from 'openai/resources/audio/transcriptions';

import { config } from '../config.js';
import { spend } from '../lib/budget.js';
import type { Segment } from '../types.js';

export type SttPurpose = 'consent' | 'full';

export interface Stt {
  readonly name: string;
  /**
   * English transcript with a speaker label per segment (FR6). `t` is whole seconds from file start.
   * purpose "full" must also give a confidence per segment (FR13), or null when the provider cannot.
   */
  transcribe(file: string, ctx: { recordingId: string; seq: number; purpose: SttPurpose }): Promise<Segment[]>;
  /** Fast text only (no speakers), for the live consent preview. Optional. */
  quick?(file: string): Promise<string>;
}

type Timed = { start: number; end: number };
const overlap = (a: Timed, b: Timed) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));

/**
 * Speakers come from gpt-4o-transcribe-diarize (it gives no confidence).
 * Confidence comes from a whisper-1 pass: exp(avg_logprob) of the overlapping segments, weighted by overlap,
 * and pulled down when whisper thinks the span is not speech.
 */
export function mergeConfidence(
  diarized: (Timed & { speaker: string; text: string })[],
  scored: (Timed & { avg_logprob: number; no_speech_prob: number })[],
): Segment[] {
  return diarized
    .filter((d) => d.text.trim())
    .map((d) => {
      let w = 0;
      let sum = 0;
      for (const s of scored) {
        const o = overlap(d, s);
        if (o <= 0) continue;
        const c = Math.exp(Math.min(0, s.avg_logprob)) * (1 - Math.min(1, Math.max(0, s.no_speech_prob)));
        sum += c * o;
        w += o;
      }
      return {
        t: Math.floor(d.start),
        speaker: /^[A-Z]$/.test(d.speaker) ? `Speaker ${d.speaker}` : d.speaker,
        text: d.text.trim(),
        confidence: w > 0 ? Math.round((sum / w) * 100) / 100 : null,
      };
    });
}

export class OpenAiStt implements Stt {
  readonly name = 'openai';
  private client: OpenAI;

  constructor(apiKey: string) {
    this.client = new OpenAI({ apiKey });
  }

  private diarize(file: string) {
    return this.client.audio.transcriptions.create({
      file: createReadStream(file),
      model: 'gpt-4o-transcribe-diarize',
      response_format: 'diarized_json',
      chunking_strategy: 'auto',
      language: 'en',
    }) as unknown as Promise<TranscriptionDiarized>;
  }

  /** ~1-2 s for a short clip: words only, used to show a yes/no as soon as it is said. */
  async quick(file: string): Promise<string> {
    spend('transcribe_quick');
    const r = (await this.client.audio.transcriptions.create({ file: createReadStream(file), model: 'gpt-4o-mini-transcribe', response_format: 'text', language: 'en' })) as unknown as string;
    return String(r).trim();
  }

  async transcribe(file: string, ctx: { purpose: SttPurpose }): Promise<Segment[]> {
    spend('transcribe', ctx.purpose === 'full' ? 2 : 1);
    if (ctx.purpose === 'consent') {
      const d = await this.diarize(file);
      return mergeConfidence(d.segments, []);
    }
    const [d, v] = await Promise.all([
      this.diarize(file),
      this.client.audio.transcriptions.create({
        file: createReadStream(file),
        model: 'whisper-1',
        response_format: 'verbose_json',
        timestamp_granularities: ['segment'],
        language: 'en',
      }) as unknown as Promise<TranscriptionVerbose>,
    ]);
    return mergeConfidence(d.segments, v.segments ?? []);
  }
}

export function makeStt(): Stt {
  if (!config.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is required (speech-to-text). Set it in server/.env.');
  return new OpenAiStt(config.OPENAI_API_KEY);
}
