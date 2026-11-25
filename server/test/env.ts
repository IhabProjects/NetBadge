// Tests never touch the dev database. Set before config.ts loads dotenv (dotenv does not override).
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://netbadge:netbadge@localhost:5433/netbadge_test?schema=public';
process.env.STORAGE_DIR = './storage-test';
process.env.LLM_PROVIDER = 'rules';
