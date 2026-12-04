# NetBadge (CSC 3324, team of 5)

Consent-first networking badge (hardware prototype: NBeta) + mobile app.
Master prompt: ~/Downloads/NetBadge_ClaudeCode_Prompt.md. Plan: docs/plan.md.

## Status
Phases 0-2 done (docs/phase-2.md). Backend + evals + firmware + real app flow built. Demo mode only behind EXPO_PUBLIC_DEMO=1 (client/src/data/demo.ts, sample data on the phone, for the professor); real flow has no mock data. Agentic layer: events home, finder/discover/prep, contact cards, ranking, follow-ups, promises, Ask (docs/backend.md).
- server/ (docs/backend.md), firmware/ (firmware/README.md, XIAO ESP32-S3 Sense), app BLE transfer + upload queue + phone mic.
- Tests/evals: docs/tests.md (TC-01..05 manual). FR7 text eval passes (rules); real-audio eval found + fixed the announcement-fragment bug.
- Repo: github.com/IhabProjects/NetBadge (private).
Open: OpenAI credit (flouss key exhausted; STT + LLM gpt-5.5 + judges all use it), firmware not yet run on hardware, judge calibration by a teammate.
Open: 7-image Higgsfield retry approved (9.75 cr) but blocked by daily limit (design/phase2-prompts.md).

## Key files
- docs/context.md — PRD + SRD source. Read once; do not reread. Use summaries below.
- docs/plan.md — phase plan
- docs/phase-N.md — 15-line summary per finished phase (start next phase from these)
- docs/frontend.md — client map + data contract
- docs/backend.md — server run, endpoints, pipeline, FR7 rules, open items
- docs/tests.md — automated checks, evals, manual TC-01..TC-05
- firmware/README.md — wiring, BLE protocol, flashing, bench test
- design/brand-brief.md — brand brief
- design/brand-lock.md — Brand Lock (Phase 1 output; paste verbatim into every generation prompt)
- design/credits.md — Higgsfield credit ledger (project cap 120: P1 60, P2 40, reserve 20)
- design/tokens.json — UI tokens (Phase 2 output)

## Layout
- client/ — Expo app (built: src/app routes, src/data, src/theme, src/components)
- server/ — Fastify + Prisma 7 + PostgreSQL 17 (docker compose, port 5433)
- firmware/ — PlatformIO, Arduino, NimBLE (badge)

## Commands (client/)
- Badge needs a dev build (BLE): `npx expo run:android`. Expo Go works for everything except the badge.
- `client/.env`: EXPO_PUBLIC_API_URL=http://<LAN-IP>:8787
- Demo (no server/key): `EXPO_PUBLIC_DEMO=1` in client/.env. Keep demo.ts in step when an API route or type changes (demo.test.ts covers every route).
- `npm run check` = typecheck + lint + tests (run before every commit)
- `npm test` (FR7 consent guard, LinkedIn helpers, CRC/protocol parity) · `npm run typecheck` · `npm run lint`
- `npm run tokens` after editing design/tokens.json

## Commands (server/)
- `npm run prompts` (OpenAI TTS announcement + "Recording deleted" for badge + phone)
- `npm run db:up` (Docker) · `npm run db:migrate` · `npm run dev` (port 8787) · `npm run seed:user -- --password <pw> --profile seed/ihab.json` (dev sign-in)
- `npm run check` = tsc + vitest (separate netbadge_test DB)
- Evals: free by default (code rules); anything calling OpenAI needs `--paid` and prints a cost estimate first. NEVER run paid evals without the user saying so. `eval:consent` · `eval:summary` · `eval:audio --paid` · `eval:agents --paid` · `eval:judge` · `eval:pilot`
- AI spend: daily cap `AI_DAILY_BUDGET_USD` (default $1) on optional features; see README Cost control

## Commands (firmware/)
- `pio run` · `pio run -t upload` · `pio device monitor` · `./test/host/run.sh`

## Rules
- Wait for "go" before every phase. Stop at every Higgsfield approval gate.
- Green = "recording, everyone agreed" only. Never decorative.
- FR7: "agreed" as soon as >=2 voices each said their own clear yes and nobody doubts the recording; later small talk ignored, only take-backs count. Zero false "agreed".
- No recording kept without heard agreement (P3 stop rule).
