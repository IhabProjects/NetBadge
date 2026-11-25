/**
 * SRD 3.4 C5: "A team member first checks 20 verdicts, and the judge is used only if it agrees on at least 18."
 *   npm run eval:judge -- --sample   writes evals/out/judge-sample.csv (20 verdicts, "human" column empty)
 *   (a teammate fills "human" with yes/no: does the quote support the decision?)
 *   npm run eval:judge -- --check    compares and writes evals/out/judge-calibration.json
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { judgeQuote, OUT } from './lib/judge.js';
import { requirePaid } from './lib/paid.js';

const csv = path.join(OUT, 'judge-sample.csv');
const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;

if (process.argv.includes('--sample')) {
  requirePaid('Judge calibration sample: 20 judge calls', '~$0.05');
  const latest = readdirSync(OUT).filter((f) => f.startsWith('consent-')).sort().pop();
  if (!latest) throw new Error('Run npm run eval:consent first.');
  const { runs } = JSON.parse(readFileSync(path.join(OUT, latest), 'utf8')) as { runs: { id: string; decision: string; quote: string; quotes?: string[]; speakersHeard?: number }[] };
  const seen = new Set<string>();
  const uniq = runs.filter((r) => !seen.has(`${r.decision}|${r.quote}|${r.speakersHeard}`) && seen.add(`${r.decision}|${r.quote}|${r.speakersHeard}`));
  // Add deliberately wrong pairs so the sample tests both verdicts.
  const wrong = uniq.slice(0, 6).map((r) => ({ ...r, id: r.id + '-swapped', decision: r.decision === 'agreed' ? 'declined' : 'agreed' }));
  const sample = [...uniq.slice(0, 14), ...wrong].slice(0, 20);
  const rows = ['id,decision,people_heard,quotes,judge,human'];
  for (const r of sample) rows.push([r.id, r.decision, r.speakersHeard ?? 0, esc((r.quotes ?? [r.quote]).join(' / ')), (await judgeQuote(r.decision, r.quotes ?? [r.quote], r.speakersHeard ?? 0)) ? 'yes' : 'no', ''].join(','));
  writeFileSync(csv, rows.join('\n') + '\n');
  console.log(`Wrote ${path.relative(process.cwd(), csv)}. A teammate fills "human" (yes/no) without looking at "judge", then run --check.`);
} else if (process.argv.includes('--check')) {
  if (!existsSync(csv)) throw new Error('No sample. Run with --sample first.');
  const rows = readFileSync(csv, 'utf8').trim().split('\n').slice(1);
  let agree = 0;
  let of = 0;
  for (const row of rows) {
    const cols = row.match(/("([^"]|"")*"|[^,]*)(,|$)/g)!.map((c) => c.replace(/,$/, ''));
    const judge = cols[4]?.trim();
    const human = cols[5]?.trim().toLowerCase();
    if (human !== 'yes' && human !== 'no') continue;
    of++;
    if (judge === human) agree++;
  }
  const ok = of >= 20 && agree >= 18;
  writeFileSync(path.join(OUT, 'judge-calibration.json'), JSON.stringify({ agree, of, ok, at: new Date().toISOString() }, null, 2));
  console.log(`Judge agrees with the teammate on ${agree}/${of}. ${ok ? 'Calibrated: C5 counts.' : 'Not calibrated (need 18 of 20): C5 is not used.'}`);
} else {
  console.log('Use --sample or --check.');
}
