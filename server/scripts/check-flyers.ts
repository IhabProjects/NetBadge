/** Re-checks every flyer in the scout catalog; clears the ones that do not load as a real image. */
import { usableImage } from '../src/agents/finder.js';
import { prisma } from '../src/db.js';

const rows = await prisma.cityEvent.findMany({ where: { imageUrl: { not: '' } }, select: { id: true, title: true, imageUrl: true } });
let cleared = 0;
for (const r of rows) {
  if (await usableImage(r.imageUrl)) continue;
  await prisma.cityEvent.update({ where: { id: r.id }, data: { imageUrl: '' } });
  console.log(`cleared: ${r.title.slice(0, 60)}`);
  cleared++;
}
console.log(`${rows.length - cleared} flyers ok, ${cleared} cleared`);
await prisma.$disconnect();
