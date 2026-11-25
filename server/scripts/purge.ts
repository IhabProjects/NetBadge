/**
 * FR21: end of pilot. Deletes every participant's data unless they asked to keep it.
 *   npm run purge -- --yes
 */
import { rm } from 'node:fs/promises';

import { prisma } from '../src/db.js';
import { logEvent } from '../src/events.js';

if (!process.argv.includes('--yes')) {
  console.log('Deletes all pilot data except users with keepAfterPilot. Re-run with --yes.');
  process.exit(1);
}
const users = await prisma.user.findMany({ where: { keepAfterPilot: false }, include: { recordings: { select: { audioPath: true } } } });
for (const u of users) {
  for (const r of u.recordings) if (r.audioPath) await rm(r.audioPath, { force: true });
  await prisma.user.delete({ where: { id: u.id } });
}
await prisma.event.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
await logEvent('pilot_purge', { data: { users: users.length } });
console.log(`Purged ${users.length} participant(s).`);
await prisma.$disconnect();
