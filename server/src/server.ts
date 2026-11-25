import { config } from './config.js';
import { buildApp } from './app.js';
import { brainFor } from './agents/brain.js';
import { backfillEvents } from './agents/library.js';
import { weeklyScout } from './agents/scout.js';
import { resumePending, sweepStale } from './pipeline/run.js';
import { makeLlm } from './providers/llm.js';
import { makeStt } from './providers/stt.js';

const deps = { stt: makeStt(), llm: makeLlm() };
const app = await buildApp(deps, { logger: true });

await app.listen({ port: config.PORT, host: config.HOST });
app.log.info({ stt: deps.stt.name, llm: deps.llm.name }, 'NetBadge API ready');

const resumed = await resumePending(deps);
const backfilled = await backfillEvents();
if (backfilled) app.log.info({ backfilled }, 'conversations grouped into events');
if (resumed) app.log.info({ resumed }, 'resumed unfinished recordings');

// NFR12 safety net, every 5 minutes.
const sweep = () => sweepStale().then((n) => n && app.log.warn({ n }, 'stale recordings closed as unclear')).catch((e) => app.log.error(e));
void sweep();
setInterval(sweep, 5 * 60 * 1000).unref();

// Weekly scout: checks every 6 h which user cities are due (not scanned for 7 days) and scans them.
const scout = () => weeklyScout(brainFor(deps.llm), (m, d) => app.log.info(d, m)).catch((e) => app.log.error(e));
setTimeout(scout, 30_000).unref();
setInterval(scout, 6 * 3600_000).unref();
