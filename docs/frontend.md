# Frontend handoff (client/)

Expo SDK 58 · expo-router (src/app) · TypeScript strict · React Compiler on · Android first (Expo Go), iOS works.
Run: `cd client && npm start` (Expo Go) · `npm test` · `npm run typecheck` · `npm run tokens`.

## Routes
| Route | File | FR |
|---|---|---|
| /onboarding (?edit=1, ?step=N) | app/onboarding.tsx | profile |
| / Conversations (tab) | app/(tabs)/(home)/index.tsx | FR9, FR18, FR19 |
| /conversation/[id] | app/(tabs)/(home)/conversation/[id]/index.tsx | FR15-17, FR19 |
| /conversation/[id]/transcript?t= | .../transcript.tsx | FR13-14 |
| /badge, /badge/how-it-works (tab) | app/(tabs)/badge/* | FR10-12 |
| /you (tab) | app/(tabs)/you/index.tsx | profile |
| /record (full-screen modal) | app/record.tsx | FR1-5 |
| /consent/[id] (full-screen modal) | app/consent/[id].tsx | FR7-9 |
Root guard: Stack.Protected on profile.onboarded (app/_layout.tsx).

## State (to replace with API)
- src/data/store.tsx: conversations, remove (soft delete + 5 s undo, then commit), upload worker, processing poll, toast.
- src/data/profile.tsx: profile in AsyncStorage key `netbadge.profile.v1`.
- src/data/announcement.ts: FR3 text. assets/audio/announce.m4a + deleted.m4a: same prompts as the badge.
- src/data/consent.ts: FR7 display guard. Keep it even when the server decides.

## Data contract the backend must serve (src/data/types.ts)
```ts
Conversation = NotRecorded | Agreed
NotRecorded = { id, startedAt(ms), decision: 'declined'|'unclear', reason }        // FR9: nothing else
Agreed = { id, startedAt, decision:'agreed', title, durationSec,
  consent: {speaker, quote, saidYes}[], agreementQuote,
  summary: {kind:'points', who:Point[], discussed:Point[], followUp:Point[]} | {kind:'insufficient'},
  transcript: {t(sec), speaker, text, confidence: 0..1|null}[],   // FR13; null = unrated
  tags: string[] }                                                 // industry/goal/topic labels from profile lists
Point = { text, t }                                                // t links to transcript (FR15); verified against transcript (FR17)
Profile = { name, headline, linkedinUrl, linkedinPdf, industries[], goals[], topics[], consentPledge, onboarded }
```
Tag vocabulary = INDUSTRIES / GOALS / TOPICS in src/data/profile.tsx (server should emit the same strings).

## Endpoints the app will need (proposal for Phase 3/4)
- POST /recordings (multipart audio + startedAt + deviceId) -> {id, status:'processing'}; idempotent on client upload id (resume, FR11).
- GET /conversations -> Conversation[] newest first; GET /conversations/{id}.
- DELETE /conversations/{id} -> removes summary, transcript, audio, all copies (FR19, NFR11 <24 h).
- PUT /profile; POST /profile/linkedin-pdf (parse headline, roles, skills server-side; never scrape LinkedIn).
- Events log (FR22): consent decision, deletions, ratings. No content.

## Input sources (device vs app)
- Badge (NBeta): BLE transfer of microSD files, resume, delete-after-ack (FR10-12). Native BLE => dev build, not Expo Go.
- Phone mic fallback: works in Expo Go (expo-audio). Plays the announcement first, then starts the mic (FR3). While recording, a snapshot goes up every 30 s so Stop is not starting from zero. Same pipeline as the badge.
- Both feed one pipeline: upload -> 30 s diarised consent check (FR6-7) -> declined/unclear: delete audio+transcript, keep time+reason (FR8-9) -> agreed: full transcript w/ confidence (FR13) -> summary w/ timestamps, grounded (FR15-17) -> delete audio (FR20).

## States and quality (done)
- Data: src/data/api.ts (server, EXPO_PUBLIC_API_URL required) · src/data/uploads.ts (persistent upload queue + processing poll) · src/badge/ (BLE link, protocol, BadgeProvider: pair, resumable transfer, CRC ack). No mock data. Server: docs/backend.md.
- Store status: loading (ListSkeleton) / ready / error (ErrorState + retry). Refresh failure -> toast. Delete failure after undo window -> restored + toast.
- Offline: NetInfo -> OfflineBanner on home; recordings wait in the upload queue (FR11).
- Empty states (components/States.tsx EmptyState): home (none, no search results), detail/transcript missing, 404 (+not-found.tsx), You (unset focus -> "Add").
- Crash screen: ErrorBoundary export in app/_layout.tsx (plain language + retry).
- A11y: labels/roles/hints, live regions for toasts/banners, maxFontSizeMultiplier 1.3 on display/title (1.8 body), 44 px+ targets, reduced motion.
- Keyboard: KeyboardAvoidingView (onboarding), keyboardDismissMode on-drag (home search).
- Quality gate: `npm run check` = tsc + eslint (expo config, react-hooks purity rules) + tests. Currently 0 errors, 0 warnings, 9 tests pass.

## Design rules in code
- Theme: src/theme (tokens.json copy), platform.ts (stack header, haptics, confirmDestructive).
- Components: ui.tsx (T, Button, Card, ListGroup/ListRow, Chip, Pill, TimeChip, Tag, Logo), Options.tsx (TileGrid, OptionList), BadgeArt.tsx, Snackbar.tsx.
- color.agreed only in record.tsx (LED dot) and BadgeArt recording=true. No red anywhere; destructive = Ink.

## Known gaps
- LinkedIn PDF picked on the phone; server parser exists (POST /v1/profile/linkedin-pdf) but onboarding does not upload it yet. BLE and phone recording not yet run on a device. Android not run on device. Onboarding modal logs a harmless "first screen in stack" warning when deep-linked cold.

## Agent transparency
`components/AgentSteps.tsx`: timeline of every agent step (agent, what it does, outcome, model/tool, time; queued steps greyed). Record screen polls `/v1/recordings/:id` every 1 s while checking; consent result shows the final trace; conversation detail has "How NetBadge handled this" (expands). Ask shows each tool step live as a checklist.

## Demo mode
`EXPO_PUBLIC_DEMO=1`: `data/api.ts` `call()` → `data/demo.ts` (in-memory sample events, conversations, promises, discover, Ask, live consent, recording steps). Uploads and live checks never leave the phone; a phone take becomes a sample conversation. Home shows a demo banner. Off by default. Tests: `data/demo.test.ts`.
