# Backend handoff (server/)

Node 22+ · TypeScript · Fastify 5 · Prisma 7 (driver adapter `@prisma/adapter-pg`) · PostgreSQL 17 in Docker (port 5433) · vitest.
Replaces the FastAPI + SQLite default in the master prompt (user decision, 2026-11-25).

## Run
```
cd server
cp .env.example .env            # then set DATA_KEY: openssl rand -base64 32
npm install                     # also runs prisma generate
npm run db:up                   # docker compose: netbadge-db on localhost:5433
npm run db:migrate              # apply prisma/migrations
npm run dev                     # http://0.0.0.0:8787 (watch mode)
npm run check                   # tsc + vitest (uses a separate netbadge_test DB)
npm run eval:consent            # FR7, 100 runs, C1-C5 (C5 judge after calibration: npm run eval:judge)
npm run eval:summary            # FR15-17, NFR5-6 by code; NFR4 proxy by judge
npm run eval:audio              # spoken clips (say + noise) -> real STT -> consent agent
npm run eval:pilot              # NFR1/3/4/7/11/12 from the live DB
npm run purge -- --yes          # FR21 end-of-pilot delete
```
Client: `EXPO_PUBLIC_API_URL=http://<LAN-IP>:8787` in client/.env. Badge input needs a dev build (BLE). Firmware: firmware/README.md.

## Providers (NFR15)
| Env | Values | Note |
|---|---|---|
| STT_PROVIDER | `openai` (required, OPENAI_API_KEY) | gpt-4o-transcribe-diarize for speakers + whisper-1 verbose_json for per-segment confidence (exp(avg_logprob), weighted by overlap) |
| LLM_PROVIDER | `openai` (default) · `anthropic` · `rules` | Light `FAST_MODEL` (gpt-5.4-mini / Claude Sonnet) for consent, summary, Ask, prep, contact, follow-up. Heavy `LLM_MODEL` (gpt-5.5 / Claude Opus) for ranking and event search. `rules` = code only. JUDGE_MODEL defaults to gpt-5.4-mini. |
NFR10: confirm both provider orgs are set not to train on pilot data before the first event.

## Pipeline (src/pipeline/run.ts)
upload (encrypted, AES-256-GCM) -> ffmpeg first 30 s -> STT -> consent -> declined/unclear: delete audio, keep time + reason (FR8-9)
-> agreed: full STT -> store transcript (encrypted) -> delete audio (FR20) -> summary -> grounding -> done.
Stages persist; restart resumes. Sweep every 5 min: undecided after 1 h -> audio deleted, "Not recorded" (NFR12).
Agent trace (src/pipeline/trace.ts): every step is written to `Recording.trace` as it starts and ends: agent (intake, consent, librarian, transcriber, privacy, summarizer, contact), label, detail, tool (STT/model/rules), ms, state. Counts and rule codes only, never content (FR22; test asserts no transcript words leak). Steps cut by a restart show as "Interrupted, resuming".

## FR7 consent (src/pipeline/consent.ts) — the model suggests, code decides
- Read in time order, sentence by sentence. Agreed the moment 2 different voices each said a clear yes (no hedge: not/wait/maybe) and no voice is left doubting the recording ("wait, who is this for?").
- While answering: a plain "no" (sentence start, short answer, or after own yes), a recording refusal ("don't record", "turn it off", "rather not", "not comfortable") or an answer-shaped no ("not today", "no way") -> declined. Negations inside small talk/noise ("I can't wait", "there's no coffee") are not refusals.
- After agreement: ordinary talk is ignored. Only a take-back counts: a recording refusal by anyone, "actually no" (<= 4 words) by a yes-voice, or a late voice answering "no" -> declined.
- Noise and STT hallucinations ("Thank you.", "Thanks for watching", "[music]") are dropped before counting voices. < 2 voices -> unclear.
- With a model: the model sees only speech up to the agreement point (consentFocus); each yes must be cited by the model, word for word in that voice's own words, AND match the yes lexicon. Model "declined" counts only with a real quote from the answering part. Bad model output / error -> code rules alone.
- Eval (rules): C1 100, C2 100, C3 0 false agreed, C4 100. C5 needs a judge validated by a teammate (not built).
- Pool: server/evals/data/consent.jsonl (38 transcripts incl. noise/small-talk cases, team-editable). Add team-written ones and rerun, also with LLM_PROVIDER=openai.
- Real audio (eval:audio): STT splits the announcement into fragments under a human label; fragments of >= 3 announcement words in the first 16 s are ignored, so "If anyone says no" is not a refusal.

## Summary (src/pipeline/summary.ts)
Code decides "Not enough to summarise" (<3 usable segments or <40 words). Each point must cite a quote found in the transcript (announcement excluded) or it is dropped (FR17); point `t` = that segment's time (FR15). Max 1/3/3 points, <= 120 words (NFR6). Tags filtered to the client vocabulary.

## Endpoints (all /v1 need `Authorization: Bearer <token>` except register)
| Method | Path | Notes |
|---|---|---|
| POST | /v1/auth/register | -> {userId, token}. Token stored hashed (sha256). |
| GET/PUT | /v1/profile | interests filtered to vocab, max 3/3/5 |
| PUT | /v1/profile/keep-after-pilot | {keep} (FR21) |
| POST | /v1/profile/linkedin-pdf | multipart `file`; parsed in memory, PDF not stored -> {name, headline, skills, roles, suggestedIndustries, suggestedTopics} |
| POST | /v1/recordings | multipart: fields `clientUploadId`, `startedAt` (ms), `source` (badge/phone), `crc32` (hex) BEFORE the `audio` file part. 202 {id,status}; same clientUploadId -> 200 duplicate; CRC mismatch -> 422 (NFR7) |
| POST | /v1/live/consent | phone only: multipart `audio` = recording so far (WAV/ADTS). -> {voices[{speaker, stance yes/no/none, quote, t}], decision, reason, basis}. Display only; audio in temp dir for one STT call; 429 while a check for that user is running |
| GET | /v1/recordings, /v1/recordings/:id | unfinished list; {status, conversationId, steps} (live agent trace) |
| GET | /v1/conversations/:id/steps | agent trace that produced this conversation |
| GET | /v1/conversations, /:id | client `Conversation` contract, newest first, finished only |
| DELETE | /v1/conversations/:id | audio file + all rows (FR19) |
| POST | /v1/conversations/:id/ratings | {target: transcript|summary, score 1-5} -> event only |
| POST | /v1/logs | client log events (badge_transfer, badge_transfer_failed, badge_declined, upload_queued, phone_declined); numbers/codes only |

## Data (prisma/schema.prisma)
User · Recording (status, encrypted audio path, idempotency key) · Conversation (decision, reason, encrypted `payload` bytes) · Event (FR22: ids, decisions, rule names, scores; never content).

## Not done / open
- "User confirm" step from plan 4.2 not built (needs a product decision: confirm what, and when).
- Claude refusal fallbacks (server-side `fallbacks`) not enabled: a refusal already fails safe (consent -> code rules, summary -> rules draft).
- TLS (NFR8 in transit): put the API behind HTTPS (reverse proxy / host) before the pilot. Token kept in AsyncStorage; move to expo-secure-store.
- NFR11: Postgres frees deleted rows on autovacuum; run `VACUUM` daily in production to be sure within 24 h.
- OpenAI path verified 2026-11-25 (gpt-5.5 + gpt-5.4-mini judge): consent C1 100, C2 99, C3 0, C4 100, C5 98; audio e2e 25/30, 0 false agreed. A failed model call falls back to code rules.

## Dev sign-in
- `npm run seed:user -- --password <pw> --profile seed/ihab.json` creates/updates a user whose bearer token is `<pw>`.
- client/.env `EXPO_PUBLIC_API_TOKEN=<pw>`: the app uses that account and loads its profile from the server. Unset = one new account per install (pilot).
- Dev only: the token is a weak password and the server is plain HTTP on the LAN.

## Agentic layer (src/agents/, src/routes/agentic.ts)
- Events: every conversation belongs to one. Auto events group conversations < 3 h apart; a named event (calendar/web/manual) adopts conversations within ±1 h of its time and removes emptied auto events. Model `Event` (table NetworkEvent); analytics model is `Log` (table "Event", endpoint /v1/logs).
- Contact card (pipeline, after the summary): name/role/company kept only if said; needs/offers/promises need a word-for-word quote (needs/offers from the other speaker). The summary and contact agents get the user's profile so they describe the OTHER person.
- Ranking (POST /v1/events/:id/rank, cached by goal + conversation set): ranked only with the other person's verbatim quote; rules mode abstains. Follow-up (POST /v1/conversations/:id/followup): detail quote verified, else retry, else template; LinkedIn ≤ 300 chars.
- Finder (POST /v1/events/find) and Discover use OpenAI web_search. Discover is a job: 4 lanes in parallel (≤5 events each, flyer = page og:image), GET /v1/events/discover/:job streams results as lanes finish (first in ~20-30 s); page 2-5 with exclude list. Jobs live in memory 15 min.
- Ask (POST /v1/ask): OpenAI function-calling loop (list_events, search, get_conversation, list_promises), ≤ 6 steps; citations verified.
- Live consent: two lanes. `mode=fast` gpt-4o-mini-transcribe text → yes/no in ~1-2 s; `mode=voices` diarized → per-voice stance. Phone plays the announcement first, then records, so `skip` is 0.
- Live prep: POST /v1/live/prep every ~30 s with the audio so far (`prepId` = later `clientUploadId`). Consent + transcript are reused when the finished file is uploaded.
- Weekly scout (src/agents/scout.ts): every 6 h, user cities not scanned for 7 days are searched (4 lanes, next 30 days) into CityEvent; GET /v1/discover (flyers first client-side, For you = 2 topics or an industry named), POST /v1/discover/refresh (1/h/city), POST /v1/discover/:id/plan. Profile has `city`.
- Ask streaming: POST /v1/ask/stream (SSE step/delta/done/error, answer read from partial JSON); chats stored on the phone (client/src/data/chats.ts).
- Agent e2e: `npm run eval:agents -- --token <test token>` (TTS conversations → real pipeline → every agent). 2026-11-25: investor ranked first with her own quote; drafts cite real details; promises found; synthetic per-line TTS voices sometimes split into 3-4 diarized speakers → unclear (fails safe).
- I'm attending: User.attendingEventId/attendingSince. While set, assignEvent puts any recording started after check-in (−1 h) into that event and stretches its times; leaving stretches endsAt to now so later badge transfers still match by time. Auto-expires 6 h after the end. POST /v1/events/:id/attend {attending}. Allowed from 12 h before start to 6 h after end (409 otherwise).
