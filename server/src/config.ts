import 'dotenv/config';
import { z } from 'zod';

const Env = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().default(8787),
  HOST: z.string().default('0.0.0.0'),
  DATA_KEY: z.string().refine((k) => Buffer.from(k, 'base64').length === 32, 'DATA_KEY must be 32 bytes, base64'),
  STORAGE_DIR: z.string().default('./storage'),
  STT_PROVIDER: z.enum(['openai']).default('openai'),
  OPENAI_API_KEY: z.string().optional(),
  /** anthropic = Claude; rules = deterministic code only (no model), for running without an LLM key. */
  LLM_PROVIDER: z.enum(['anthropic', 'rules']).default('anthropic'),
  LLM_MODEL: z.string().default('claude-opus-5-5'),
  /** Judge for evals (C5, summary quality). */
  JUDGE_MODEL: z.string().default('claude-sonnet-5-5'),
});

export const config = Env.parse(process.env);
export type Config = typeof config;
