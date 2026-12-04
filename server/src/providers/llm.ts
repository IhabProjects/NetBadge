/**
 * Language model gateway (NFR15). The model only suggests; pipeline/consent.ts and
 * pipeline/summary.ts check every suggestion against the transcript.
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { z } from 'zod/v4';

import { config } from '../config.js';
import { spend } from '../lib/budget.js';
import { ANNOUNCEMENT, TAGS } from '../lib/vocab.js';
import { consentFocus, type ConsentSuggestion } from '../pipeline/consent.js';
import { rulesDraft, usable, type SummaryDraft } from '../pipeline/summary.js';
import type { Segment } from '../types.js';

export interface Llm {
  readonly name: string;
  /** null = no usable suggestion (wrong format, refusal, error). The code rules still decide. */
  suggestConsent(segments: Segment[]): Promise<ConsentSuggestion | null>;
  /** `me`: the user's name/headline, so the summary is about the OTHER person. */
  draftSummary(transcript: Segment[], me?: { name?: string; headline?: string }): Promise<SummaryDraft>;
}

export class RulesLlm implements Llm {
  readonly name = 'rules';
  async suggestConsent() {
    return null;
  }
  async draftSummary(transcript: Segment[]) {
    return rulesDraft(transcript);
  }
}

const ConsentSchema = z.object({
  decision: z.enum(['agreed', 'declined', 'unclear']),
  quote: z.string(),
  speakers: z.array(z.object({ speaker: z.string(), quote: z.string(), stance: z.enum(['yes', 'no', 'none']) })),
});

const DraftPointSchema = z.object({ text: z.string(), quote: z.string() });
const SummarySchema = z.object({
  insufficient: z.boolean(),
  title: z.string(),
  who: z.array(DraftPointSchema),
  discussed: z.array(DraftPointSchema),
  followUp: z.array(DraftPointSchema),
  tags: z.array(z.string()),
});

const lines = (segs: Segment[]) => segs.map((s) => `[${s.t}s] ${s.speaker}: ${s.text}`).join('\n');

const CONSENT_SYSTEM = `You check consent to record a conversation under Moroccan Law 09-08.
At the start of the recording a device says: "${ANNOUNCEMENT}"
You get the speech heard in the first 30 seconds after that announcement, one line per segment with a speaker label.

Decide:
- "declined" if any speaker refuses, or takes back an earlier yes. One no outweighs every yes. Ordinary talk that happens to contain "no" or "not" is not a refusal.
- "agreed" if at least two different speakers each clearly say yes or an equivalent. This is usually a two-person conversation: a short noise or fragment under another label does not block agreement.
- "unclear" in every other case: one voice only, silence, noise, someone does not answer, or you are in doubt.

For every speaker label in the input, give the exact words they used (copied character for character from their own line) and their stance.
"quote" is the exact words your decision relies on; use "" only when nobody answered.
Never invent or paraphrase quotes. When in doubt, answer "unclear".`;

const SUMMARY_SYSTEM = `You write a short memory aid for someone who met this person at a networking event.
Three parts:
- who: who the other person is, only if they said it (max 1 point).
- discussed: what was discussed (max 3 points).
- followUp: what to remember or follow up on (max 3 points).
Every point has "text" (your plain-English point, one short sentence) and "quote" (words copied character for character from one transcript line that supports the point, at least 4 words).
At most 120 words across all points. Do not add anything the transcript does not say.
Set "insufficient" true and give no points when there is too little real content.
"title": 2-5 words naming the person by role and place if said (no personal names), e.g. "Fintech founder, Casablanca".
"tags": only labels from this list that clearly apply: ${TAGS.join(', ')}.`;

export type Vendor = 'openai' | 'anthropic';
type Task<T> = { system: string; user: string; schema: z.ZodType<T>; name: string; maxTokens: number };

let anthropic: Anthropic | null = null;
let openai: OpenAI | null = null;

/**
 * One structured-output call. Returns null on refusal, wrong format, cut-off output or any error:
 * callers then fall back to code rules, which are never more permissive (C1).
 */
export async function askModel<T>(vendor: Vendor, model: string, effort: 'low' | 'medium', t: Task<T>): Promise<T | null> {
  spend(/mini|nano|sonnet|haiku/.test(model) ? 'mini' : 'model');
  try {
    if (vendor === 'openai') {
      const res = await (openai ??= new OpenAI({ apiKey: config.OPENAI_API_KEY })).responses.parse({
        model,
        instructions: t.system,
        input: t.user,
        reasoning: { effort },
        max_output_tokens: t.maxTokens,
        text: { format: zodTextFormat(t.schema, t.name) },
      });
      return (res.output_parsed as T | null) ?? null;
    }
    const res = await (anthropic ??= new Anthropic()).messages.parse({
      model,
      max_tokens: t.maxTokens,
      output_config: { effort, format: zodOutputFormat(t.schema) },
      system: t.system,
      messages: [{ role: 'user', content: t.user }],
    });
    return res.stop_reason === 'refusal' ? null : (res.parsed_output ?? null);
  } catch {
    return null;
  }
}

const HEAVY: Record<Vendor, string> = { openai: 'gpt-5.5', anthropic: 'claude-opus-5-5' };
const LIGHT: Record<Vendor, string> = { openai: 'gpt-5.4-mini', anthropic: 'claude-sonnet-5-5' };

/** Heavy = ranking / event search. Light = consent, summary, Ask, prep, contact, follow-up. */
export function modelsFor(vendor: Vendor): { heavy: string; light: string } {
  return {
    heavy: config.LLM_MODEL ?? HEAVY[vendor],
    light: vendor === 'openai' ? config.FAST_MODEL : LIGHT[vendor],
  };
}

/** Same prompts and the same code checks for every vendor. */
export class ModelLlm implements Llm {
  constructor(
    readonly name: Vendor,
    private light = modelsFor(name).light,
  ) {}

  async suggestConsent(segments: Segment[]): Promise<ConsentSuggestion | null> {
    // Only what was said up to the moment two voices agreed: later talk is not about consent.
    const heard = consentFocus(segments);
    if (heard.length === 0) return null;
    // Code still ANDs the suggestion (FR7). Mini + low is enough and is what the phone is waiting on.
    return askModel(this.name, this.light, 'low', { system: CONSENT_SYSTEM, user: lines(heard), schema: ConsentSchema, name: 'consent', maxTokens: 4000 });
  }

  async draftSummary(transcript: Segment[], me?: { name?: string; headline?: string }): Promise<SummaryDraft> {
    const who = me?.name
      ? `\nThe user wearing the badge is ${me.name}${me.headline ? ` (${me.headline})` : ''}. Their own lines are about them, not the contact: the summary and the title describe the OTHER person.`
      : '';
    const d = await askModel(this.name, this.light, 'low', { system: SUMMARY_SYSTEM + who, user: lines(usable(transcript)), schema: SummarySchema, name: 'summary', maxTokens: 8000 });
    return d ?? rulesDraft(transcript);
  }
}

export function makeLlm(provider: string = config.LLM_PROVIDER): Llm {
  if (provider === 'rules') return new RulesLlm();
  if (provider === 'openai') {
    if (!config.OPENAI_API_KEY) throw new Error('LLM_PROVIDER=openai needs OPENAI_API_KEY');
    return new ModelLlm('openai');
  }
  if (provider === 'anthropic') return new ModelLlm('anthropic');
  throw new Error(`unknown LLM provider: ${provider}`);
}
