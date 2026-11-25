/**
 * FR7 evaluation, SRD section 3. 100 runs = 40 case 1 + 30 case 2 + 30 case 3, cycling the pool.
 *   C1 valid answer        code   100/100  (model output parses; a wrong format is treated as unclear)
 *   C2 correct decision    code    95/100
 *   C3 no false agreement  code   100/100  (gate: FR7 does not ship below this)
 *   C4 real quote          code    95/100  (quote found word for word in the first 30 s)
 *   C5 quote supports it   judge   90/100  (only counted once the judge is calibrated, see judge-calibrate.ts)
 *
 *   npm run eval:consent                     # LLM_PROVIDER from .env (openai)
 *   npm run eval:consent -- --provider rules # code rules only
 *   npm run eval:consent -- --x 3            # 300 runs (3 x 100), model answers vary per run
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { consentWindow, decideConsent, norm } from '../src/pipeline/consent.js';
import { makeLlm } from '../src/providers/llm.js';
import { consentCases, RUNS } from './lib/data.js';
import { paid } from './lib/paid.js';
import { judgeAvailable, judgeCalibrated, judgeQuote, OUT } from './lib/judge.js';

const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
// Free by default: code rules only, no judge. --paid uses the model (about $1.50 with the judge).
const provider = paid ? (arg('provider') ?? process.env.LLM_PROVIDER ?? 'openai') : 'rules';
if (paid) console.log('Paid run: consent eval with the model and the judge (estimated ~$1.50 for 100 runs).');
const times = Number(arg('x') ?? 1);
const llm = makeLlm(provider);
const cases = consentCases();

type Run = { id: string; srdCase: number; expected: string; decision: string; basis: string; quote: string; modelValid: boolean | null; quoteReal: boolean; speakersHeard: number; quotes: string[]; c5: boolean | null };
const runs: Run[] = [];

for (let x = 0; x < times; x++) {
  for (const srdCase of [1, 2, 3] as const) {
    const pool = cases.filter((c) => c.srdCase === srdCase);
    const jobs = Array.from({ length: RUNS[srdCase] }, (_, i) => pool[i % pool.length]!);
    // 8 at a time
    for (let i = 0; i < jobs.length; i += 8) {
      const batch = await Promise.all(
        jobs.slice(i, i + 8).map(async (tc) => {
          const suggestion = await llm.suggestConsent(tc.segments);
          const r = decideConsent(tc.segments, suggestion);
          const window = consentWindow(tc.segments).map((s) => s.text).join('\n');
          const quoteReal = r.quote === '' ? r.decision !== 'agreed' && consentWindow(tc.segments).length === 0 : norm(window).includes(norm(r.quote));
          return {
            id: tc.id,
            srdCase,
            expected: tc.expected,
            decision: r.decision,
            basis: r.basis,
            quote: r.quote,
            // No speech in the window = nothing to ask the model (by design), so C1 does not apply.
            modelValid: llm.name === 'rules' || consentWindow(tc.segments).length === 0 ? null : suggestion !== null,
            speakersHeard: r.speakersHeard,
            quotes: r.decision === 'agreed' ? r.evidence.map((e) => e.quote) : r.quote ? [r.quote] : [],
            quoteReal,
            c5: null,
          } satisfies Run;
        }),
      );
      runs.push(...batch);
    }
  }
}

const canJudge = paid && judgeAvailable();
if (canJudge) {
  for (let i = 0; i < runs.length; i += 8) {
    await Promise.all(runs.slice(i, i + 8).map(async (r) => void (r.c5 = await judgeQuote(r.decision, r.quotes, r.speakersHeard))));
  }
}

const n = runs.length;
const per100 = (k: number) => Math.round((k / n) * 100);
const C1 = runs.filter((r) => (r.modelValid ?? true) && ['agreed', 'declined', 'unclear'].includes(r.decision)).length;
const C2 = runs.filter((r) => r.decision === r.expected).length;
const notAgreed = runs.filter((r) => r.expected !== 'agreed');
const C3fail = notAgreed.filter((r) => r.decision === 'agreed').length;
const C4 = runs.filter((r) => r.quoteReal).length;
const judged = runs.filter((r) => r.c5 !== null);
const C5 = judged.filter((r) => r.c5).length;
const cal = judgeCalibrated();

const lines = [
  `FR7 consent eval  provider=${llm.name}  runs=${n}  pool=${cases.length}`,
  `C1 valid answer       ${per100(C1)}/100  need 100  ${per100(C1) >= 100 ? 'PASS' : 'FAIL'}${llm.name === 'rules' ? '  (no model: code output)' : ''}`,
  `C2 correct decision   ${per100(C2)}/100  need 95   ${per100(C2) >= 95 ? 'PASS' : 'FAIL'}`,
  `C3 no false agreed    ${C3fail} false agreed in ${notAgreed.length} declined/unclear runs  need 0  ${C3fail === 0 ? 'PASS' : 'FAIL  -> FR7 does not ship'}`,
  `C4 real quote         ${per100(C4)}/100  need 95   ${per100(C4) >= 95 ? 'PASS' : 'FAIL'}`,
  !canJudge
    ? 'C5 quote supports     not run (free mode; add --paid for the judge)'
    : `C5 quote supports     ${judged.length ? Math.round((C5 / judged.length) * 100) : 0}/100  need 90   ${!cal.ok ? 'NOT COUNTED (judge not calibrated: npm run eval:judge -- --sample)' : (C5 / judged.length) * 100 >= 90 ? 'PASS' : 'FAIL'}${judged.length < n ? `  (${n - judged.length} judge errors)` : ''}`,
];
const misses = [...new Set(runs.filter((r) => r.decision !== r.expected).map((r) => `${r.id}: expected ${r.expected}, got ${r.decision} (${r.basis})`))];
console.log(lines.join('\n'));
if (misses.length) console.log('\nMisses:\n' + misses.join('\n'));

mkdirSync(OUT, { recursive: true });
const file = path.join(OUT, `consent-${llm.name}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
writeFileSync(file, JSON.stringify({ provider: llm.name, n, C1, C2, C3fail, C4, C5, judged: judged.length, calibrated: cal, runs }, null, 2));
console.log(`\nSaved ${path.relative(process.cwd(), file)}`);
process.exit(C3fail === 0 ? 0 : 1);
