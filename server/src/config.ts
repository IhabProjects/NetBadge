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
  /** openai (uses OPENAI_API_KEY) | anthropic (Claude) | rules = deterministic code only, no model. */
  LLM_PROVIDER: z.enum(['openai', 'anthropic', 'rules']).default('openai'),
  /** Heavy model (ranking, event search). Defaults: gpt-5.5 / claude-opus-5-5. */
  LLM_MODEL: z.string().optional(),
  /** Judge for evals (C5, summary quality). Same vendor as LLM_PROVIDER (openai when rules). Defaults: gpt-5.4-mini / claude-sonnet-5-5. */
  JUDGE_MODEL: z.string().optional(),
  /** Daily cap (USD, estimated) for optional AI features. Recording processing is never capped. */
  AI_DAILY_BUDGET_USD: z.coerce.number().min(0).default(1),
  /** Light model: consent, summary, Ask, prep, contact, follow-up. Ranking/finder stay on LLM_MODEL. */
  FAST_MODEL: z.string().default('gpt-5.4-mini'),
  /** Comma-separated browser origins allowed to call the API, or * for any. */
  CORS_ORIGINS: z.string().default('*'),
  /** Requests per minute per IP, all routes. */
  RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).default(120),
  /** New accounts per hour per IP. */
  REGISTER_PER_HOUR: z.coerce.number().int().min(1).default(10),
  /** Requests per minute per IP to routes that call a paid model. */
  AI_PER_MIN: z.coerce.number().int().min(1).default(15),
});

export const config = Env.parse(process.env);
export type Config = typeof config;
