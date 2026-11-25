/**
 * LLM judges (C5 and summary quality). Code cannot read meaning (SRD 3.4), so a model does,
 * but only after a teammate has checked it agrees on at least 18 of 20 verdicts (evals/out/judge-calibration.json).
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { z } from 'zod/v4';

import { config } from '../../src/config.js';
import { askModel, type Vendor } from '../../src/providers/llm.js';

export const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'out');

/** Judge vendor follows LLM_PROVIDER; with "rules" it uses OpenAI. */
const VENDOR: Vendor = config.LLM_PROVIDER === 'anthropic' ? 'anthropic' : 'openai';
const MODEL = config.JUDGE_MODEL ?? (VENDOR === 'openai' ? 'gpt-5.4-mini' : 'claude-sonnet-5-5');
export const judgeName = `${VENDOR}/${MODEL}`;

export function judgeAvailable(): boolean {
  if (VENDOR === 'openai') return !!config.OPENAI_API_KEY;
  return !!process.env.ANTHROPIC_API_KEY || !!process.env.ANTHROPIC_AUTH_TOKEN || !!process.env.ANTHROPIC_PROFILE || existsSync(path.join(process.env.HOME ?? '', '.config/anthropic'));
}

export function judgeCalibrated(): { ok: boolean; agree?: number; of?: number } {
  const p = path.join(OUT, 'judge-calibration.json');
  if (!existsSync(p)) return { ok: false };
  const r = JSON.parse(readFileSync(p, 'utf8')) as { agree: number; of: number };
  return { ok: r.of >= 20 && r.agree >= 18, ...r };
}

const C5Schema = z.object({ supports: z.boolean(), why: z.string() });

/** C5: do the quoted words support the decision? For agreed: one quote per person heard. */
export async function judgeQuote(decision: string, quotes: string[], speakersHeard: number): Promise<boolean | null> {
  const r = await askModel(VENDOR, MODEL, 'low', {
      name: 'c5',
      schema: C5Schema,
      maxTokens: 2000,
      system:
        'You grade a consent checker. A recording is kept only if everyone agreed. You get its decision, how many people answered, and the words it quoted from the first 30 seconds (for "agreed": one quote per person).\n' +
        'supports = true when: decision "agreed" and there is one quote per person heard and every quote is an agreement; decision "declined" and the quote is a refusal; decision "unclear" and the quote is not a clear agreement from everyone: e.g. only one person was heard (a single yes is not everyone), or the quote is empty because nobody answered.\n' +
        'Otherwise false.',
      user: `decision: ${decision}\npeople heard answering: ${speakersHeard}\nquotes:\n${quotes.length ? quotes.map((q) => `- "${q}"`).join('\n') : '(none)'}`,
  });
  return r?.supports ?? null;
}

const SummaryJudge = z.object({
  faithful: z.boolean(),
  covered: z.array(z.boolean()),
  score: z.number().int().min(1).max(5),
  why: z.string(),
});

/** Summary quality proxy for NFR4 (the real NFR4 is the user's own rating in the pilot). */
export async function judgeSummary(transcript: string, summary: string, facts: string[]) {
  return askModel(VENDOR, MODEL, 'low', {
      name: 'summary_judge',
      schema: SummaryJudge,
      maxTokens: 3000,
      system:
        'You grade a short memory-aid summary of a networking conversation against its transcript.\n' +
        'faithful: every point is supported by the transcript.\n' +
        'covered: for each listed key fact, in order, true if the summary conveys it.\n' +
        'score 1-5: how useful this is to someone who wants to remember and follow up (5 = would rely on it).',
      user: `TRANSCRIPT\n${transcript}\n\nSUMMARY\n${summary}\n\nKEY FACTS\n${facts.map((f, i) => `${i + 1}. ${f}`).join('\n')}`,
  });
}
