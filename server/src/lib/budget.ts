/**
 * Daily AI spend guard. Every paid call is counted at list price (estimate). Optional features
 * (event search, weekly scout, live consent, Ask, prep, ranking, drafts) stop at the daily cap and
 * fall back to code-only behaviour. Processing a recording (consent, transcript, summary) is never
 * blocked, so a conversation that everyone agreed to is never lost.
 */
import { config } from '../config.js';

/** Rough list-price estimates in USD per call (conservative). */
export const COST = {
  web_search: 0.035, // one web-search lane (tool call + context + output)
  model: 0.012, // gpt-5.5 structured call
  mini: 0.002, // gpt-5.4-mini call
  transcribe: 0.004, // ~30-40 s of audio
  transcribe_quick: 0.001, // gpt-4o-mini-transcribe, short clip
  tts: 0.003,
} as const;
export type CostKind = keyof typeof COST;

let day = '';
let spent = 0;
const today = () => new Date().toISOString().slice(0, 10);

function roll() {
  const d = today();
  if (d !== day) {
    day = d;
    spent = 0;
  }
}

/** True if an optional feature may spend `n` calls of `kind` today. */
export function canSpend(kind: CostKind, n = 1): boolean {
  roll();
  return spent + COST[kind] * n <= config.AI_DAILY_BUDGET_USD;
}

/** Records spend (call after the request is sent, whether or not it succeeded). */
export function spend(kind: CostKind, n = 1) {
  roll();
  spent += COST[kind] * n;
}

export function budgetStatus() {
  roll();
  return { day, spentUsd: Math.round(spent * 1000) / 1000, capUsd: config.AI_DAILY_BUDGET_USD };
}
