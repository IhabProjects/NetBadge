// Tests never touch the dev database. Set before config.ts loads dotenv (dotenv does not override).
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://netbadge:netbadge@localhost:5433/netbadge_test?schema=public';
process.env.STORAGE_DIR = './storage-test';
process.env.LLM_PROVIDER = 'rules';
// Rate limits high enough for the suite; ratelimit.test.ts checks they bite.
process.env.RATE_LIMIT_PER_MIN = '300';
process.env.AI_PER_MIN = '200';
process.env.REGISTER_PER_HOUR = '200';
