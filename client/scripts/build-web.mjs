// Static web build for hosting (Vercel). Usage: node scripts/build-web.mjs <outDir> [--demo]
// - Hosts skip folders named node_modules, so font assets are moved to assets/vendor and every reference rewritten.
// - On wide screens the app sits in a phone-width column instead of stretching edge to edge.
// - vercel.json sends every path to index.html (client-side routes).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const out = path.resolve(process.argv[2] ?? 'dist');
const demo = process.argv.includes('--demo');
// Never bake a local dev sign-in token into a public build: each browser registers its own account.
const env = { ...process.env, EXPO_PUBLIC_DEMO: demo ? '1' : '0', EXPO_PUBLIC_API_TOKEN: '' };
if (!demo && !env.EXPO_PUBLIC_API_URL) throw new Error('Set EXPO_PUBLIC_API_URL for a live build, or pass --demo');

execFileSync('npx', ['expo', 'export', '--platform', 'web', '--clear', '--output-dir', out], { stdio: 'inherit', env });

const from = path.join(out, 'assets', 'node_modules');
if (existsSync(from)) renameSync(from, path.join(out, 'assets', 'vendor'));

const walk = (dir) => readdirSync(dir).flatMap((f) => {
  const p = path.join(dir, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
for (const f of walk(out).filter((f) => /\.(js|html|json|css)$/.test(f))) {
  const s = readFileSync(f, 'utf8');
  const t = s.replaceAll('/assets/node_modules/', '/assets/vendor/');
  if (t !== s) writeFileSync(f, t);
}

const css = `<style id="nb-web">
  html, body { background: #E9E6E0; }
  #root { max-width: 480px; width: 100%; margin: 0 auto; background: #F4F2EE; position: relative; overflow: hidden; }
  @media (min-width: 520px) { #root { box-shadow: 0 0 0 1px rgba(31,59,92,.08), 0 12px 48px rgba(31,59,92,.12); } }
  input, textarea { outline: none; }
</style>
<meta name="theme-color" content="#F4F2EE">
<meta name="description" content="NetBadge: a consent-first networking badge. Remember event conversations, only when everyone agrees.">`;
const html = path.join(out, 'index.html');
writeFileSync(html, readFileSync(html, 'utf8').replace('</head>', `${css}</head>`));

writeFileSync(path.join(out, 'vercel.json'), JSON.stringify({ rewrites: [{ source: '/(.*)', destination: '/index.html' }] }, null, 2));
console.log(`web build (${demo ? 'demo' : 'live: ' + env.EXPO_PUBLIC_API_URL}) -> ${out}`);
