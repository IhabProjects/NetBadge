/**
 * Model routing for the agents.
 * Light (FAST_MODEL): contact, follow-up, Ask, prep. Heavy (LLM_MODEL): ranking, event search.
 * The model proposes; code verifies every quote. No model / any failure → safe code paths.
 */
import { canSpend } from '../lib/budget.js';
import { askModel, modelsFor, type Llm, type Vendor } from '../providers/llm.js';
import { locate, usable } from '../pipeline/summary.js';
import type { Segment } from '../types.js';

export type Brain = {
  vendor: Vendor | null;
  model: string;
  fast: string;
  /** Tests only: scripted model output per task name. */
  fake?: (task: string, input: string) => unknown;
};

export function brainFor(llm: Llm): Brain {
  const vendor = llm.name === 'openai' || llm.name === 'anthropic' ? (llm.name as Vendor) : null;
  if (!vendor) return { vendor: null, model: '', fast: '' };
  const m = modelsFor(vendor);
  return { vendor, model: m.heavy, fast: m.light };
}

type Task<T> = Parameters<typeof askModel<T>>[3];

/** Structured call, or null (no model / refusal / bad format / error). */
export async function think<T>(b: Brain, task: Task<T>, opts: { fast?: boolean; effort?: 'low' | 'medium' } = {}): Promise<T | null> {
  if (b.fake) return (b.fake(task.name, task.user) as T) ?? null;
  if (!b.vendor) return null;
  // Optional agent work stops at the daily budget; callers fall back to code-only behaviour.
  if (!canSpend(opts.fast ? 'mini' : 'model')) return null;
  return askModel(b.vendor, opts.fast ? b.fast : b.model, opts.effort ?? (opts.fast ? 'low' : 'medium'), task);
}

/** Transcript lines for a prompt: announcement removed, numbered by time. */
export const transcriptLines = (t: Segment[], max = 120) =>
  usable(t)
    .slice(0, max)
    .map((s) => `[${s.t}s] ${s.speaker}: ${s.text}`)
    .join('\n');

/** Finds a quote word for word in the usable transcript. Optionally refuses quotes said by `notBy`. */
export function cite(transcript: Segment[], quote: string, notBy?: string): Segment | null {
  if (!quote || quote.trim().split(/\s+/).length < 2) return null;
  const seg = locate(transcript, quote) ?? null;
  if (!seg) return null;
  if (notBy && seg.speaker === notBy) return null;
  return seg;
}

export const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
