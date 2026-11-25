/**
 * Dev sign-in: creates (or updates) one user whose bearer token is a chosen password, with a profile.
 *   npm run seed:user -- --password <pw> --profile seed/ihab.json
 * The app uses it when client/.env sets EXPO_PUBLIC_API_TOKEN=<pw>. Pilot users register normally.
 */
import { readFileSync } from 'node:fs';

import { prisma } from '../src/db.js';
import { sha256 } from '../src/lib/crypto.js';

const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

const password = arg('password');
const profilePath = arg('profile');
if (!password || password.length < 6) throw new Error('--password <at least 6 chars> is required');

const profile = profilePath ? JSON.parse(readFileSync(profilePath, 'utf8')) : undefined;
const tokenHash = sha256(password);
const user = await prisma.user.upsert({ where: { tokenHash }, update: { profile }, create: { tokenHash, profile } });
console.log(`User ${user.id} ready${profile?.name ? ` (${profile.name})` : ''}. Set EXPO_PUBLIC_API_TOKEN in client/.env to the password.`);
await prisma.$disconnect();
