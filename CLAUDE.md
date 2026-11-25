# NetBadge (CSC 3324, team of 5)

Consent-first networking badge (hardware prototype: NBeta) + mobile app.
Master prompt: ~/Downloads/NetBadge_ClaudeCode_Prompt.md. Plan: docs/plan.md.

## Status
Phases 0-2 done (docs/phase-2.md). Frontend built early (client/, mock data): docs/frontend.md = routes, data contract, endpoints, device vs app input.
Next: backend + pipelines (server/), device/app input, replace mock store with API. Wait for "go".
Open: 7-image Higgsfield retry approved (9.75 cr) but blocked by daily limit (design/phase2-prompts.md).

## Key files
- docs/context.md — PRD + SRD source. Read once; do not reread. Use summaries below.
- docs/plan.md — phase plan
- docs/phase-N.md — 15-line summary per finished phase (start next phase from these)
- docs/frontend.md — client map + API contract the backend must serve
- design/brand-brief.md — brand brief
- design/brand-lock.md — Brand Lock (Phase 1 output; paste verbatim into every generation prompt)
- design/credits.md — Higgsfield credit ledger (project cap 120: P1 60, P2 40, reserve 20)
- design/tokens.json — UI tokens (Phase 2 output)

## Layout
- client/ — Expo app (built: src/app routes, src/data, src/theme, src/components)
- server/ — FastAPI + SQLite (Phase 4)

## Commands (client/)
- `npm start` then scan QR in Expo Go (Android). `npm run web` for browser.
- `npm run check` = typecheck + lint + tests (run before every commit)
- `npm test` (FR7 consent guard, LinkedIn helpers) · `npm run typecheck` · `npm run lint`
- `npm run tokens` after editing design/tokens.json

## Rules
- Wait for "go" before every phase. Stop at every Higgsfield approval gate.
- Green = "recording, everyone agreed" only. Never decorative.
- FR7: "agreed" only with >=2 speakers and a clear yes from every one. Zero false "agreed".
- No recording kept without heard agreement (P3 stop rule).
