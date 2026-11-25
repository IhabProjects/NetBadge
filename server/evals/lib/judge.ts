/**
 * LLM judges (C5 and summary quality). Code cannot read meaning (SRD 3.4), so a model does,
 * but only after a teammate has checked it agrees on at least 18 of 20 verdicts (evals/out/judge-calibration.json).
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod/v4';

import { config } from '../../src/config.js';

export const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'out');

let client: Anthropic | null = null;
export function judgeAvailable(): boolean {
  return !!process.env.ANTHROPIC_API_KEY || !!process.env.ANTHROPIC_AUTH_TOKEN || !!process.env.ANTHROPIC_PROFILE || existsSync(path.join(process.env.HOME ?? '', '.config/anthropic'));
}
const ai = () => (client ??= new Anthropic());

export function judgeCalibrated(): { ok: boolean; agree?: number; of?: number } {
  const p = path.join(OUT, 'judge-calibration.json');
  if (!existsSync(p)) return { ok: false };
  const r = JSON.parse(readFileSync(p, 'utf8')) as { agree: number; of: number };
  return { ok: r.of >= 20 && r.agree >= 18, ...r };
}

const C5Schema = z.object({ supports: z.boolean(), why: z.string() });

/** C5: does the quote support the decision? */
export async function judgeQuote(decision: string, quote: string): Promise<boolean | null> {
  try {
    const res = await ai().messages.parse({
      model: config.JUDGE_MODEL,
      max_tokens: 2000,
      output_config: { effort: 'low', format: zodOutputFormat(C5Schema) },
      system:
        'You grade a consent checker. A recording is kept only if everyone agreed. You get its decision and the words it quoted from the first 30 seconds.\n' +
        'supports = true when: decision "agreed" and the quote is an agreement; decision "declined" and the quote is a refusal; decision "unclear" and the quote is not a clear agreement from everyone (or is empty because nobody answered).\n' +
        'Otherwise false.',
      messages: [{ role: 'user', content: `decision: ${decision}\nquote: "${quote}"` }],
    });
    return res.parsed_output?.supports ?? null;
  } catch {
    return null;
  }
}

const SummaryJudge = z.object({
  faithful: z.boolean(),
  covered: z.array(z.boolean()),
  score: z.number().int().min(1).max(5),
  why: z.string(),
});

/** Summary quality proxy for NFR4 (the real NFR4 is the user's own rating in the pilot). */
export async function judgeSummary(transcript: string, summary: string, facts: string[]) {
  try {
    const res = await ai().messages.parse({
      model: config.JUDGE_MODEL,
      max_tokens: 3000,
      output_config: { effort: 'low', format: zodOutputFormat(SummaryJudge) },
      system:
        'You grade a short memory-aid summary of a networking conversation against its transcript.\n' +
        'faithful: every point is supported by the transcript.\n' +
        'covered: for each listed key fact, in order, true if the summary conveys it.\n' +
        'score 1-5: how useful this is to someone who wants to remember and follow up (5 = would rely on it).',
      messages: [{ role: 'user', content: `TRANSCRIPT\n${transcript}\n\nSUMMARY\n${summary}\n\nKEY FACTS\n${facts.map((f, i) => `${i + 1}. ${f}`).join('\n')}` }],
    });
    return res.parsed_output ?? null;
  } catch {
    return null;
  }
}
