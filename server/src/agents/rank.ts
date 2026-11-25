/**
 * Ranking agent (PRD N4): ranks the people met at one event against the user's goal for it.
 * Design principles (PRD 7.1): evidence over assertion (reason + quote + time), abstain rather
 * than guess ("Not enough to rank"), rank what people said, never who they are or how they sounded.
 * Code check: the quote must be said by the OTHER person in that conversation, word for word.
 */
import { createHash } from 'node:crypto';

import { z } from 'zod/v4';

import { usable } from '../pipeline/summary.js';
import type { Contact, Segment } from '../types.js';
import { cite, think, type Brain } from './brain.js';

export type RankInput = { id: string; title: string; transcript: Segment[]; contact: Contact | null; summary: string };
export type Ranked = { conversationId: string; score: number; reason: string; quote: string; t: number };
export type Ranking = { goal: string; key: string; at: number; ranked: Ranked[]; notEnough: string[]; by: 'model' | 'none' };

const Schema = z.object({
  ranked: z.array(z.object({ conversationId: z.string(), score: z.number().int().min(1).max(100), reason: z.string(), quote: z.string() })),
  notEnough: z.array(z.string()),
});

const MIN_WORDS = 25;

/** Cache key: changes when the goal or the set of conversations changes. */
export const rankingKey = (goal: string, items: { id: string }[]) =>
  createHash('sha256').update(goal + '|' + items.map((i) => i.id).sort().join(',')).digest('hex').slice(0, 16);

const SYSTEM = (goal: string) => `You help an entrepreneur decide who to follow up with first after a networking event.
Their goal at this event: "${goal}".
For each conversation you get a summary, a contact card and the transcript (speaker labels; "me" is the user).
Rank the OTHER people by how useful a follow-up is for that goal (score 1-100, higher = follow up first).
For each ranked person give "reason" (one sentence, plain English) and "quote": words copied character for character from ONE line spoken by the other person (not the user) that shows why. At least 4 words.
Put a conversation in "notEnough" when it does not show anything relevant to the goal. Abstain rather than guess.
Judge only what people said: never their name, gender, age, origin, accent, how they sounded, or how famous they are.`;

export async function rankEvent(b: Brain, goal: string, items: RankInput[]): Promise<Ranking> {
  const key = rankingKey(goal, items);
  const base: Ranking = { goal, key, at: Date.now(), ranked: [], notEnough: [], by: 'none' };
  const eligible = items.filter((i) => usable(i.transcript).map((s) => s.text).join(' ').split(/\s+/).length >= MIN_WORDS);
  const thin = items.filter((i) => !eligible.includes(i)).map((i) => i.id);
  if (eligible.length === 0) return { ...base, notEnough: items.map((i) => i.id) };

  const user = eligible
    .map((i) => {
      const lines = usable(i.transcript)
        .slice(0, 80)
        .map((s) => `[${s.t}s] ${i.contact?.me && s.speaker === i.contact.me ? 'me' : s.speaker}: ${s.text}`)
        .join('\n');
      const c = i.contact;
      const card = c ? `role: ${c.role || '?'} · company: ${c.company || '?'} · needs: ${c.needs.map((n) => n.text).join('; ') || '-'} · offers: ${c.offers.map((n) => n.text).join('; ') || '-'}` : 'no card';
      return `### conversation ${i.id}\ntitle: ${i.title}\nsummary: ${i.summary}\ncard: ${card}\n${lines}`;
    })
    .join('\n\n');

  const d = await think(b, { system: SYSTEM(goal), user, schema: Schema, name: 'ranking', maxTokens: 6000 });
  if (!d) return { ...base, notEnough: items.map((i) => i.id) }; // no model: abstain, never invent an order

  const byId = new Map(eligible.map((i) => [i.id, i]));
  const ranked: Ranked[] = [];
  const seen = new Set<string>();
  for (const r of d.ranked) {
    const it = byId.get(r.conversationId);
    if (!it || seen.has(it.id)) continue;
    const seg = cite(it.transcript, r.quote, it.contact?.me || undefined);
    if (!seg) continue; // evidence over assertion: no verifiable quote, no rank
    seen.add(it.id);
    ranked.push({ conversationId: it.id, score: r.score, reason: r.reason.trim(), quote: r.quote.trim(), t: seg.t });
  }
  ranked.sort((a, b2) => b2.score - a.score);
  const notEnough = [...thin, ...eligible.filter((i) => !seen.has(i.id)).map((i) => i.id)];
  return { ...base, ranked, notEnough, by: 'model' };
}
