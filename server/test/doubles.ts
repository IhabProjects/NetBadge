/** Test doubles. Never used by the server itself. */
import { consentCases, summaryCases } from '../evals/lib/data.js';
import type { Stt } from '../src/providers/stt.js';
import type { Segment } from '../src/types.js';

export const AGREED: Segment[] = summaryCases().find((c) => c.id === 's1')!.segments;
export const DECLINED: Segment[] = consentCases().find((c) => c.id === '2a')!.segments;
export const UNCLEAR: Segment[] = consentCases().find((c) => c.id === '3a')!.segments;

/** Returns scripts[n] for the user's n-th recording, whatever the audio is. */
export class ScriptStt implements Stt {
  readonly name = 'script';
  calls: string[] = [];
  constructor(private scripts: Segment[][]) {}
  async transcribe(_file: string, ctx: { seq: number; purpose: string }) {
    this.calls.push(ctx.purpose);
    return this.scripts[ctx.seq % this.scripts.length]!;
  }
}
