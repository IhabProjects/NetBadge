# NetBadge (CSC 3324, team of 5)

Consent-first networking badge (hardware prototype: NBeta) + mobile app.
Master prompt: ~/Downloads/NetBadge_ClaudeCode_Prompt.md. Plan: docs/plan.md.

## Status
Phases 0-2 done (docs/phase-2.md). Frontend built early (client/): docs/frontend.md.
Backend built (server/, Node + Fastify + Prisma + Postgres in Docker): docs/backend.md. 4.1 consent agent + 4.2 pipeline done; FR7 eval passes (rules).
Next: phone-mic upload from the app, BLE badge input, team-written FR7 pool + run with anthropic. Wait for "go".
Open: 7-image Higgsfield retry approved (9.75 cr) but blocked by daily limit (design/phase2-prompts.md).

## Key files
- docs/context.md — PRD + SRD source. Read once; do not reread. Use summaries below.
- docs/plan.md — phase plan
- docs/phase-N.md — 15-line summary per finished phase (start next phase from these)
- docs/frontend.md — client map + data contract
- docs/backend.md — server run, endpoints, pipeline, FR7 rules, open items
- design/brand-brief.md — brand brief
- design/brand-lock.md — Brand Lock (Phase 1 output; paste verbatim into every generation prompt)
- design/credits.md — Higgsfield credit ledger (project cap 120: P1 60, P2 40, reserve 20)
- design/tokens.json — UI tokens (Phase 2 output)

## Layout
- client/ — Expo app (built: src/app routes, src/data, src/theme, src/components)
- server/ — Fastify + Prisma 7 + PostgreSQL 17 (docker compose, port 5433)

## Commands (client/)
- `npm start` then scan QR in Expo Go (Android). `npm run web` for browser.
- `npm run check` = typecheck + lint + tests (run before every commit)
- `npm test` (FR7 consent guard, LinkedIn helpers) · `npm run typecheck` · `npm run lint`
- `npm run tokens` after editing design/tokens.json

## Commands (server/)
- `npm run db:up` (Docker) · `npm run db:migrate` · `npm run dev` (port 8787)
- `npm run check` = tsc + vitest (separate netbadge_test DB) · `npm run eval:consent` (FR7)
- Client against server: `EXPO_PUBLIC_API_URL=http://<LAN-IP>:8787 npm start`

## Rules
- Wait for "go" before every phase. Stop at every Higgsfield approval gate.
- Green = "recording, everyone agreed" only. Never decorative.
- FR7: "agreed" only with >=2 speakers and a clear yes from every one. Zero false "agreed".
- No recording kept without heard agreement (P3 stop rule).
