import { execSync } from 'node:child_process';

import pg from 'pg';

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://netbadge:netbadge@localhost:5433/netbadge_test?schema=public';
  const admin = new pg.Client({ connectionString: url.replace('/netbadge_test', '/postgres') });
  await admin.connect();
  const exists = await admin.query("select 1 from pg_database where datname = 'netbadge_test'");
  if (exists.rowCount === 0) await admin.query('create database netbadge_test');
  await admin.end();
  execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: url }, stdio: 'ignore' });
}
