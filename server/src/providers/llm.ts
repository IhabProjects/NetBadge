/**
 * Language model gateway (NFR15). The model only suggests; pipeline/consent.ts and
 * pipeline/summary.ts check every suggestion against the transcript.
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod/v4';

import { config } from '../config.js';
import { ANNOUNCEMENT, TAGS } from '../lib/vocab.js';
import { consentWindow, type ConsentSuggestion } from '../pipeline/consent.js';
import { rulesDraft, usable, type SummaryDraft } from '../pipeline/summary.js';
import type { Segment } from '../types.js';

export interface Llm {
  readonly name: string;
  /** null = no usable suggestion (wrong format, refusal, error). The code rules still decide. */
  suggestConsent(segments: Segment[]): Promise<ConsentSuggestion | null>;
  draftSummary(transcript: Segment[]): Promise<SummaryDraft>;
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
- "declined" if any speaker refuses, hesitates toward no, or takes back an earlier yes. One no outweighs every yes.
- "agreed" only if at least two different speakers are heard and every one of them clearly says yes or an equivalent.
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

export class AnthropicLlm implements Llm {
  readonly name = 'anthropic';
  private client = new Anthropic();

  async suggestConsent(segments: Segment[]): Promise<ConsentSuggestion | null> {
    const heard = consentWindow(segments);
    if (heard.length === 0) return null;
    try {
      const res = await this.client.messages.parse({
        model: config.LLM_MODEL,
        max_tokens: 4000,
        output_config: { effort: 'medium', format: zodOutputFormat(ConsentSchema) },
        system: CONSENT_SYSTEM,
        messages: [{ role: 'user', content: lines(heard) }],
      });
      if (res.stop_reason === 'refusal') return null;
      return res.parsed_output ?? null; // C1: wrong format = no suggestion = code rules only, which is never more permissive
    } catch {
      return null;
    }
  }

  async draftSummary(transcript: Segment[]): Promise<SummaryDraft> {
    try {
      const res = await this.client.messages.parse({
        model: config.LLM_MODEL,
        max_tokens: 8000,
        output_config: { effort: 'medium', format: zodOutputFormat(SummarySchema) },
        system: SUMMARY_SYSTEM,
        messages: [{ role: 'user', content: lines(usable(transcript)) }],
      });
      if (res.stop_reason !== 'refusal' && res.parsed_output) return res.parsed_output;
    } catch {
      // fall through
    }
    return rulesDraft(transcript);
  }
}

export function makeLlm(): Llm {
  return config.LLM_PROVIDER === 'anthropic' ? new AnthropicLlm() : new RulesLlm();
}
