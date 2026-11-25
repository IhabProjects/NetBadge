/**
 * Summary evaluation: FR15, FR16, FR17, NFR5, NFR6 by code; quality (NFR4 proxy) by a calibrated judge.
 *   FR16  "Not enough to summarise" exactly when expected          need 100%
 *   FR17  points the model drafted that grounding removed          reported (lower is better)
 *   NFR5  shown points that link to a transcript quote             need 100%
 *   NFR6  summaries at most 120 words                              need 100%
 *   FR15  every shown point's timestamp exists in the transcript   need 100%
 *   NFR4~ judge score 4-5 in at least 70%; fact coverage reported
 *   npm run eval:summary [-- --provider rules] [-- --x 3]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { norm } from '../src/pipeline/consent.js';
import { ground, MAX_WORDS, usable } from '../src/pipeline/summary.js';
import { makeLlm } from '../src/providers/llm.js';
import { paid } from './lib/paid.js';
import { summaryCases } from './lib/data.js';
import { judgeAvailable, judgeSummary, OUT } from './lib/judge.js';

const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
// Free by default (code rules, no judge). --paid uses the model and the judge (about $0.20).
const llm = makeLlm(paid ? (arg('provider') ?? process.env.LLM_PROVIDER ?? 'openai') : 'rules');
const times = Number(arg('x') ?? 1);
const canJudge = paid && judgeAvailable();

type Row = { id: string; fr16: boolean; drafted: number; dropped: number; shown: number; grounded: number; words: number; tsOk: boolean; judge: Awaited<ReturnType<typeof judgeSummary>> };
const rows: Row[] = [];

for (let x = 0; x < times; x++) {
  for (const c of summaryCases()) {
    const draft = await llm.draftSummary(c.segments);
    const g = ground(c.segments, draft);
    const pts = g.summary.kind === 'points' ? [...g.summary.who, ...g.summary.discussed, ...g.summary.followUp] : [];
    const times = new Set(c.segments.map((s) => s.t));
    const segAt = (t: number) => usable(c.segments).filter((s) => s.t === t);
    // A shown point is grounded when its timestamp is a real speech segment (code re-check of FR17 / NFR5).
    const grounded = pts.filter((p) => segAt(p.t).length > 0).length;
    const words = pts.reduce((n, p) => n + p.text.split(/\s+/).filter(Boolean).length, 0);
    let judge: Row['judge'] = null;
    if (canJudge && g.summary.kind === 'points') {
      const t = usable(c.segments).map((s) => `[${s.t}s] ${s.speaker}: ${s.text}`).join('\n');
      const sm = pts.map((p) => `- ${p.text} [${p.t}s]`).join('\n');
      judge = await judgeSummary(t, sm, c.facts);
    }
    rows.push({
      id: c.id,
      fr16: (g.summary.kind === 'insufficient') === c.expectInsufficient,
      drafted: draft.who.length + draft.discussed.length + draft.followUp.length,
      dropped: g.dropped,
      shown: pts.length,
      grounded,
      words,
      tsOk: pts.every((p) => times.has(p.t)),
      judge,
    });
  }
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 100);
const shown = rows.reduce((n, r) => n + r.shown, 0);
const grounded = rows.reduce((n, r) => n + r.grounded, 0);
const drafted = rows.reduce((n, r) => n + r.drafted, 0);
const dropped = rows.reduce((n, r) => n + r.dropped, 0);
const judged = rows.filter((r) => r.judge);
const good = judged.filter((r) => r.judge!.score >= 4).length;
const facts = judged.flatMap((r) => r.judge!.covered);
const out = [
  `Summary eval  provider=${llm.name}  summaries=${rows.length}`,
  `FR16 insufficient when expected  ${pct(rows.filter((r) => r.fr16).length, rows.length)}%  need 100%`,
  `FR17 drafted points removed      ${dropped}/${drafted} (${pct(dropped, drafted)}%)`,
  `NFR5 shown points grounded       ${grounded}/${shown} (${pct(grounded, shown)}%)  need 100%`,
  `NFR6 <= ${MAX_WORDS} words              ${pct(rows.filter((r) => r.words <= MAX_WORDS).length, rows.length)}%  need 100%`,
  `FR15 timestamps link             ${pct(rows.filter((r) => r.tsOk).length, rows.length)}%  need 100%`,
  canJudge
    ? `NFR4~ judge score 4-5            ${good}/${judged.length} (${pct(good, judged.length)}%)  need 70%   facts covered ${pct(facts.filter(Boolean).length, facts.length)}%   unfaithful ${judged.filter((r) => !r.judge!.faithful).length}`
    : 'NFR4~ judge                       not run (free mode; add --paid for the judge)',
];
console.log(out.join('\n'));
mkdirSync(OUT, { recursive: true });
const file = path.join(OUT, `summary-${llm.name}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
writeFileSync(file, JSON.stringify({ provider: llm.name, rows }, null, 2));
console.log(`\nSaved ${path.relative(process.cwd(), file)}`);
const hardFail = rows.some((r) => !r.fr16 || r.words > MAX_WORDS || !r.tsOk) || grounded !== shown;
process.exit(hardFail ? 1 : 0);
