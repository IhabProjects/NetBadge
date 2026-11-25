/**
 * Pilot metrics from the live database (events and timestamps only, never content).
 *   NFR1  summary within 10 min of upload, >= 90%      P8  within 5 min (PRD)
 *   NFR3  transcript ratings 4-5, >= 70%               NFR4 summary ratings 4-5, >= 70%
 *   NFR7  agreed recordings transcribed without loss, >= 95%
 *   NFR12 every kept recording has a logged agreed decision; declined/unclear: no audio/transcript, removed <= 1 h
 *   NFR11 no recording or audio file left for deleted conversations
 *   R5    declines on the badge and on the phone (double press / delete)
 *   npm run eval:pilot
 */
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { config } from '../src/config.js';
import { prisma } from '../src/db.js';

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : 'n/a');
const line = (k: string, v: string, pass?: boolean) => console.log(`${k.padEnd(52)} ${v}${pass === undefined ? '' : pass ? '  PASS' : '  FAIL'}`);

const recs = await prisma.recording.findMany({ include: { conversation: { select: { id: true, decision: true, payload: true } } } });
const done = recs.filter((r) => r.status === 'done' && r.doneAt);
const agreedDone = done.filter((r) => r.conversation?.decision === 'agreed');
const lat = agreedDone.map((r) => r.doneAt!.getTime() - r.createdAt.getTime());
const within = (ms: number) => lat.filter((x) => x <= ms).length;

console.log(`NetBadge pilot metrics  recordings=${recs.length}  done=${done.length}\n`);
line('NFR1 summary <= 10 min after upload', `${within(600_000)}/${lat.length} ${pct(within(600_000), lat.length)}`, lat.length ? within(600_000) / lat.length >= 0.9 : undefined);
line('P8   summary <= 5 min after sync', `${within(300_000)}/${lat.length} ${pct(within(300_000), lat.length)}`);

const ratings = await prisma.event.findMany({ where: { kind: 'rating' } });
for (const [id, target] of [['NFR3', 'transcript'], ['NFR4', 'summary']] as const) {
  const rs = ratings.filter((e) => (e.data as { target?: string }).target === target);
  const good = rs.filter((e) => Number((e.data as { score?: number }).score) >= 4).length;
  line(`${id} ${target} rated 4-5`, `${good}/${rs.length} ${pct(good, rs.length)}`, rs.length ? good / rs.length >= 0.7 : undefined);
}

const agreedAll = recs.filter((r) => r.conversation?.decision === 'agreed');
const lost = agreedAll.filter((r) => r.status === 'failed').length;
line('NFR7 agreed recordings transcribed without loss', `${agreedAll.length - lost}/${agreedAll.length} ${pct(agreedAll.length - lost, agreedAll.length)}`, agreedAll.length ? (agreedAll.length - lost) / agreedAll.length >= 0.95 : undefined);
const tx = await prisma.event.findMany({ where: { kind: { in: ['badge_transfer', 'badge_transfer_failed'] } } });
line('     badge transfers ok / failed', `${tx.filter((e) => e.kind === 'badge_transfer').length} / ${tx.filter((e) => e.kind === 'badge_transfer_failed').length}`);

const decisions = await prisma.event.findMany({ where: { kind: 'consent_decision' } });
const logged = new Set(decisions.filter((e) => (e.data as { decision?: string }).decision === 'agreed').map((e) => e.conversationId));
const keptWithoutLog = agreedAll.filter((r) => r.conversation && !logged.has(r.conversation.id)).length;
line('NFR12 kept recordings with a logged agreed decision', `${agreedAll.length - keptWithoutLog}/${agreedAll.length}`, keptWithoutLog === 0);
const notAgreed = recs.filter((r) => r.conversation && r.conversation.decision !== 'agreed');
const leftovers = notAgreed.filter((r) => r.audioPath || r.conversation?.payload).length;
const slow = notAgreed.filter((r) => r.decidedAt && r.audioDeletedAt && r.audioDeletedAt.getTime() - r.decidedAt.getTime() > 3_600_000).length;
line('NFR12 declined/unclear with audio or transcript left', `${leftovers}/${notAgreed.length}`, leftovers === 0);
line('NFR12 declined/unclear audio removed > 1 h after decision', `${slow}`, slow === 0);
const undecidedOld = recs.filter((r) => !r.conversation && Date.now() - r.createdAt.getTime() > 3_600_000).length;
line('NFR12 undecided recordings older than 1 h', `${undecidedOld}`, undecidedOld === 0);

const audioDir = path.resolve(config.STORAGE_DIR, 'audio');
const known = new Set(recs.map((r) => r.audioPath).filter(Boolean).map((p) => path.basename(p!)));
const orphans = existsSync(audioDir) ? readdirSync(audioDir).filter((f) => !known.has(f)).length : 0;
line('NFR11 audio files with no recording (deleted data left)', `${orphans}`, orphans === 0);

const declines = await prisma.event.findMany({ where: { kind: { in: ['badge_declined', 'phone_declined'] } } });
const n = declines.reduce((s, e) => s + Number((e.data as { count?: number }).count ?? 1), 0);
line('R5   declines by double press / phone delete', `${n}`);
const byDecision = (d: string) => done.filter((r) => r.conversation?.decision === d).length;
line('FR7  decisions agreed / declined / unclear', `${byDecision('agreed')} / ${byDecision('declined')} / ${byDecision('unclear')}`);
await prisma.$disconnect();
