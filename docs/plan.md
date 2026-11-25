# NetBadge plan

| Phase | What | Credits cap | Status |
|---|---|---|---|
| 0 | Prep: CLAUDE.md, plan, credits ledger, brand brief, open decisions | 0 | done |
| 1 | Brand identity (Higgsfield brand-asset-creation): palette -> 3 vector logos -> typography | 60 | done (7.5 spent) |
| 2 | Product visuals: NBeta render (<=2), UI direction board (5 screens), tokens.json | 40 | done (6.0 spent; tokens + frontend; image retry blocked) |
| 3 | Build plan: stack, layout, milestones, verifications | 0 | not started |
| 4 | Execute: 4.1 consent agent, 4.2 pipeline, 4.3 screens, 4.4 offline queue, 4.5 TC-01..05 | — | not started |

## Decisions
- Hero line: "Connect Better, Remember More." (brand/UI only; never inside generated images)
- Platform: Android first (team has Android phones), Expo Go. Run in Expo Go while possible. Caveat: BLE (4.4 badge input) is a native module and cannot run in Expo Go; phone-mic AudioSource works in Expo Go. Dev build needed only if/when BLE lands.
- STT: OpenAI transcribe behind provider interface. Speaker labels (FR6) via gpt-4o-transcribe-diarize; per-segment confidence (FR13) to verify in Phase 3 (fallback: logprob-derived score or mark all segments "unrated").
- Persona: Mahmoud Tatari name approved.
- Context doc = NetBadge_PRD_Final.docx + NetBadge_SRD (1).docx -> docs/context.md.
- Note: TC-01..TC-05 not defined in context doc; define in Phase 3 from SRD sec. 3.5 + FR list.

- Frontend (4.3 screens + onboarding/profile) built in Phase 2 on user request. See docs/frontend.md.

## Phase 3 detail
_Written in Phase 3._
