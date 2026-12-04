/**
 * Agent trace: every step the pipeline's agents take on one recording, shown live in the app
 * ("what is NetBadge doing right now") and afterwards ("how was this handled").
 * Metadata only: agent, step, timing, counts, rule codes. Never a quote, name, title or transcript (FR22),
 * so it lives in a plain column next to the encrypted payload.
 */
import { prisma } from '../db.js';

export type Agent = 'intake' | 'consent' | 'transcriber' | 'privacy' | 'summarizer' | 'contact' | 'librarian';
export type StepState = 'running' | 'done' | 'skipped' | 'failed';
export type Step = {
  id: string;
  agent: Agent;
  /** What the agent is doing, present tense while running ("Listening to the first 30 seconds"). */
  label: string;
  /** Outcome once finished: counts and rule codes only ("3 voices heard"). */
  detail?: string;
  state: StepState;
  /** Model or engine used, if any ("gpt-5.5", "rules"). */
  tool?: string;
  startedAt: number;
  ms?: number;
};

/** Readable names for the rule that decided consent (consent.ts `basis`). */
export const BASIS_TEXT: Record<string, string> = {
  code: 'rules confirmed a yes from every voice',
  model_and_code: 'model and rules agree: every voice said yes',
  two_voices: 'two voices each said their own yes',
  refusal_lexicon: 'a voice said no',
  take_back: 'someone took their yes back',
  model_refusal: 'model heard a refusal',
  no_speech: 'no voices heard',
  one_voice: 'only one voice heard',
  doubt: 'someone was unsure',
  missing_yes: 'not every voice said yes',
  model_missing_yes: 'not every voice said yes',
  timeout: 'could not be checked in time',
};

export class Tracer {
  private steps: Step[];
  private n: number;
  private write: Promise<unknown> = Promise.resolve();

  private constructor(
    private readonly recordingId: string,
    prior: Step[],
  ) {
    // A restart cut these off mid-step: show that honestly, then the resumed steps follow.
    this.steps = prior.map((s) => (s.state === 'running' ? { ...s, state: 'failed', detail: 'Interrupted, resuming' } : s));
    this.n = this.steps.length;
  }

  static async load(recordingId: string): Promise<Tracer> {
    const r = await prisma.recording.findUnique({ where: { id: recordingId }, select: { trace: true } });
    return new Tracer(recordingId, Array.isArray(r?.trace) ? (r.trace as unknown as Step[]) : []);
  }

  list(): Step[] {
    return this.steps;
  }

  private save() {
    const snapshot = JSON.parse(JSON.stringify(this.steps)) as object;
    this.write = this.write.then(() => prisma.recording.update({ where: { id: this.recordingId }, data: { trace: snapshot } })).catch(() => {});
    return this.write;
  }

  /** Records a step that already happened (no waiting). */
  async note(agent: Agent, label: string, detail?: string, state: StepState = 'done', tool?: string) {
    this.steps.push({ id: `s${this.n++}`, agent, label, detail, state, tool, startedAt: Date.now(), ms: 0 });
    await this.save();
  }

  /**
   * Runs `fn` as one visible step: shown as running, then done with `detail(result)`, or failed.
   * Errors are rethrown so the pipeline's own handling is unchanged.
   */
  async run<T>(agent: Agent, label: string, fn: () => Promise<T>, detail?: (r: T) => string | undefined, tool?: string): Promise<T> {
    const step: Step = { id: `s${this.n++}`, agent, label, state: 'running', tool, startedAt: Date.now() };
    this.steps.push(step);
    await this.save();
    try {
      const r = await fn();
      step.state = 'done';
      step.detail = detail?.(r);
      return r;
    } catch (e) {
      step.state = 'failed';
      step.detail = e instanceof Error ? e.name : 'Error';
      throw e;
    } finally {
      step.ms = Date.now() - step.startedAt;
      await this.save();
    }
  }

  /** Waits for the last write (tests, and before the final status flip). */
  flush() {
    return this.write;
  }
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
