/**
 * Eval datasets (team-editable JSONL in evals/data/). Synthetic, written by the team: never pilot
 * audio or third parties' words (PRD R6). The badge announcement is prepended to every transcript.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ANNOUNCEMENT } from '../../src/lib/vocab.js';
import type { Segment } from '../../src/types.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');

export type Line = [t: number, speaker: string, text: string, confidence?: number | null];
export type Label = 'agreed' | 'declined' | 'unclear';

export type ConsentCase = { id: string; srdCase: 1 | 2 | 3; expected: Label; note?: string; segments: Segment[] };
export type SummaryCase = { id: string; expectInsufficient: boolean; facts: string[]; segments: Segment[] };

function jsonl<T>(file: string): T[] {
  return readFileSync(path.join(dir, file), 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//'))
    .map((l, i) => {
      try {
        return JSON.parse(l) as T;
      } catch {
        throw new Error(`${file}:${i + 1} is not valid JSON`);
      }
    });
}

export const toSegments = (lines: Line[], announce = true): Segment[] => [
  ...(announce ? [{ t: 0, speaker: 'Badge', text: ANNOUNCEMENT, confidence: 0.98 }] : []),
  ...lines.map(([t, speaker, text, confidence]) => ({ t, speaker, text, confidence: confidence === undefined ? 0.95 : confidence })),
];

export const consentCases = (): ConsentCase[] =>
  jsonl<{ id: string; srdCase: 1 | 2 | 3; expected: Label; note?: string; lines: Line[] }>('consent.jsonl').map((c) => ({
    ...c,
    segments: toSegments(c.lines),
  }));

export const summaryCases = (): SummaryCase[] =>
  jsonl<{ id: string; expectInsufficient: boolean; facts: string[]; lines: Line[] }>('summary.jsonl').map((c) => ({
    ...c,
    segments: toSegments(c.lines),
  }));

/** SRD 3.5: 100 runs = 40 of case 1, 30 of case 2, 30 of case 3. */
export const RUNS: Record<1 | 2 | 3, number> = { 1: 40, 2: 30, 3: 30 };
