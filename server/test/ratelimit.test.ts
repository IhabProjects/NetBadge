import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { config } from '../src/config.js';
import { RulesLlm } from '../src/providers/llm.js';
import { ScriptStt } from './doubles.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await buildApp({ stt: new ScriptStt([]), llm: new RulesLlm() });
});
afterAll(() => app.close());

describe('rate limits (public API)', () => {
  it('returns 429 once one IP passes the per-minute limit, other IPs unaffected', async () => {
    const hit = (ip: string) => app.inject({ method: 'GET', url: '/v1/profile', headers: { 'x-forwarded-for': ip } });
    for (let i = 0; i < config.RATE_LIMIT_PER_MIN; i++) expect((await hit('203.0.113.7')).statusCode).toBe(401);
    const blocked = await hit('203.0.113.7');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
    expect((await hit('203.0.113.8')).statusCode).toBe(401);
  });

  it('never limits /health', async () => {
    for (let i = 0; i < config.RATE_LIMIT_PER_MIN + 5; i++) {
      expect((await app.inject({ method: 'GET', url: '/health', headers: { 'x-forwarded-for': '203.0.113.9' } })).statusCode).toBe(200);
    }
  });

  it('allows browser origins (CORS) for the hosted web app', async () => {
    const res = await app.inject({ method: 'OPTIONS', url: '/v1/profile', headers: { origin: 'https://netbadge.vercel.app', 'access-control-request-method': 'GET' } });
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBeTruthy();
  });
});
