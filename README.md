<p align="center">
  <img src="assets/lockup-horizontal.svg" alt="NetBadge" height="64">
</p>

<p align="center">
  <b>A consent-first networking badge.</b><br>
  Press once to record a conversation at an event. Get a grounded AI summary only if everyone said yes.
</p>

<p align="center">
  <img alt="Status" src="https://img.shields.io/badge/status-pilot%20prototype-1F3B5C">
  <img alt="App" src="https://img.shields.io/badge/app-Expo%20SDK%2058-1F3B5C">
  <img alt="Server" src="https://img.shields.io/badge/server-Fastify%205%20%C2%B7%20Prisma%207%20%C2%B7%20Postgres%2017-1F3B5C">
  <img alt="Firmware" src="https://img.shields.io/badge/badge-ESP32--S3%20%C2%B7%20NimBLE-1F3B5C">
  <img alt="Consent eval" src="https://img.shields.io/badge/false%20%22agreed%22-0%20%2F%20160-1E9E5A">
</p>

---

## Live app

| | Link | What it is |
|---|---|---|
| **Web app (live)** | **https://netbadge.vercel.app** | The real app connected to the hosted API and AI. Each browser gets its own account automatically, no login needed. |
| Web app (demo) | https://netbadge-demo.vercel.app | Same app with hand-written sample data: every screen filled in, nothing sent anywhere. Best first look. |
| API | https://api-production-03cb63e7.up.railway.app/health | Fastify API on Railway (PostgreSQL 17). `/health` shows the AI providers and today's AI spend. |

**Notes for testing**

- **No login.** Open the live link, fill in onboarding (any name, pick an industry and a goal, tick the promise). Your account lives in that browser; a private window starts a fresh one.
- **Start with the demo link** to see a full event: ranked follow-ups, promises, a conversation with consent evidence, summary with cited quotes, the transcript, and Ask (try *"Who can help me find an internship?"*).
- **Live link, things to try:** *Plan an upcoming event* (paste a Luma or Eventbrite link), *Discover* (events near your city), *Ask*, and *Record* (allow the microphone; say the announcement, then two people each say *"yes, you can record"*).
- **Badge tab** needs the NBeta hardware and the Android/iOS build (Bluetooth). On the web it says the badge is unavailable.
- **Limits** (public API): 120 requests/min per IP, 15/min on AI routes, 10 new accounts/hour per IP, and a $1/day AI budget for optional features. You may see *"try again later"* if many people test at once.
- Unit tests: `cd server && npm test` (119 tests) and `cd client && npm test`. See [Testing](#testing).

---

## Contents

- **[Live app and notes for testing](#live-app)**
0. **[Try it in 5 minutes (demo mode, no key)](#try-it-in-5-minutes-demo-mode)**
1. [What it is](#what-it-is)
2. [App tour](#app-tour)
3. [How it works](#how-it-works)
4. [Architecture](#architecture)
5. [AI workflows](#ai-workflows)
6. [Privacy and compliance](#privacy-and-compliance)
7. [Evaluation results](#evaluation-results) · [Cost control](#cost-control)
8. [Data model](#data-model)
9. [API](#api)
10. [Badge firmware and Bluetooth protocol](#badge-firmware-and-bluetooth-protocol)
11. [Getting started](#getting-started)
12. [Repository layout](#repository-layout)
13. [Testing](#testing)
14. [What has been built](#what-has-been-built)
15. [Roadmap](#roadmap)
16. [Team](#team)

---

## Try it in 5 minutes (demo mode)

You can open every screen of the app **without an OpenAI key, a server or a database**. Demo mode answers every request on the phone with sample data.

**You need:** Node 22+ on your computer, and the **Expo Go** app on your phone (App Store / Play Store). Phone and computer on the same Wi-Fi.

```bash
git clone https://github.com/IhabProjects/NetBadge.git
cd NetBadge/client
npm install
echo "EXPO_PUBLIC_DEMO=1" > .env
npx expo start --go
```

Scan the QR code: with the iPhone camera, or from inside Expo Go on Android. The app opens in Expo Go. No phone? Press `i` (iOS simulator, needs Xcode) or `a` (Android emulator) in the same terminal.

**What to try**

| Screen | What you see |
|---|---|
| Onboarding | Profile, goals, LinkedIn link, and the consent pledge. Fill it in with anything you like. |
| Home → My events | Three sample events: one today (you are attending it), one past, one upcoming. A banner says you are in demo mode. |
| An event | Its brief, your goal, people ranked against that goal, open promises, and two conversations marked **Not recorded** (time and reason only, no content). Tap **Prepare me for this event** for a pitch, openers and questions. |
| A conversation | The consent evidence (each voice's own yes), the summary with cited points, the contact card, and the transcript. Tap a point to jump to the moment it was said. **Draft a follow-up** writes a message in English or French. |
| **Record** (on the event you are attending, or the Home toolbar) | The full phone flow: spoken announcement, live consent (two yeses appear after about 6 seconds), Stop, the agent steps, then the new conversation. In demo mode your audio is deleted on the phone and a sample conversation is shown instead. |
| Ask | Ask about your conversations, for example *"Who can help me find an internship?"* or *"What did I promise?"*. Answers cite the transcript. |
| Home → Discover / Find an event | Sample event search across sources, then add an event to your plan. |
| Badge tab | Needs the real NBeta badge and a development build (Bluetooth). In Expo Go it shows that the badge is unavailable. |

**What demo mode is not.** The sample answers are written by hand, not by AI. Nothing is uploaded, and the data resets when the app restarts. To see the real AI pipeline (speech-to-text, consent decision, summaries, agents), run the server: see [Getting started](#getting-started). It needs an OpenAI API key; ask the team if you need one.

Demo mode is off unless `EXPO_PUBLIC_DEMO=1` is set. The code for it is in [`client/src/data/demo.ts`](client/src/data/demo.ts) and is tested in `demo.test.ts`.

---

## What it is

Entrepreneurs meet dozens of people at startup events and forget most of what was said within days. NetBadge has two parts:

| Part | What it does |
|---|---|
| **NBeta badge** (ESP32-S3 hardware prototype) | One press starts recording. A light and a spoken announcement tell everyone. A double press deletes the recording on the spot. |
| **NetBadge app** (iOS and Android) | Pulls recordings from the badge over Bluetooth, uploads them, and shows a short summary for every conversation where everyone agreed. |

**Consent comes first.** Under Moroccan Law 09-08, a conversation is kept only if every voice heard says yes. Anything else is deleted and shown as **Not recorded** with the time and reason only. The system is built so that a wrong "agreed" never happens: the AI model can only suggest a decision, and the code has the final say.

### Key features

- **One-press capture** on the badge, or with the phone microphone when the badge is not at hand.
- **Spoken announcement** at the start of every recording, captured in the audio itself. This is the evidence that people were told.
- **Delete in one second** with a double press on the badge, or one tap in the app.
- **Cloud consent check** of the first 30 seconds. Each speaker needs their own audible yes.
- **Grounded summaries.** Every point cites words from the transcript and opens the transcript at that moment. Points without a source are dropped.
- **Offline-first.** Recordings wait safely on the phone and upload when the phone is back online. The badge deletes a file only after the phone confirms it arrived intact (CRC-32).
- **Live consent check (phone).** While the phone records, a fast pass shows each yes or no within about 2 seconds. A second pass labels every voice. If someone says no, the main button becomes **Delete now**.
- **Events, ready before you look.** Every week a scout agent searches the city in each user's profile (Luma, Meetup, Eventbrite, incubators, universities, LinkedIn) and fills the **Discover** tab with upcoming events and their flyers. One tap, **Plan to go**, adds an event with its brief.
- **"I'm attending".** Check in on the event page and every conversation you record, on the phone or the badge, is grouped into that event until you leave. Home shows a **You are at…** banner with Record one tap away.
- **Find any event.** Search a city by field and keyword: four search agents run in parallel and results arrive one by one, flyers first. You can also pick an entry from your calendar, or add an event yourself with a custom date and time sheet.
- **Agentic after the event.** Conversations are grouped into events automatically. Contact cards record who the person is, what they need and offer, and what each side promised. People are ranked against your goal, with the words that justify it. A follow-up (LinkedIn, email or WhatsApp, in English or French) is drafted with a real detail from the talk.
- **Ask NetBadge.** A chat agent searches your own events and conversations and answers as it types, with quotes you can open. It supports chat history, stop, regenerate, copy and feedback. Chats stay on the phone.
- **Privacy by default.** Audio is encrypted at rest and deleted as soon as it has been processed. Analytics events never contain content.

---

## App tour

| Events home | Discover (weekly scout) | Event · follow up first |
|---|---|---|
| <img src="docs/screenshots/events.png" width="240" alt="Events home"> | <img src="docs/screenshots/discover.png" width="240" alt="Discover"> | <img src="docs/screenshots/event-ranking.png" width="240" alt="Event ranking"> |
| Your events, open promises and the top of the latest ranking. | Upcoming events in your city with flyers, "For you" matches, **Plan to go**. | People ranked against your goal, each with the quote and the time it was said. |

| Follow-up drafter | Find an event | Live search |
|---|---|---|
| <img src="docs/screenshots/follow-up.png" width="240" alt="Follow-up"> | <img src="docs/screenshots/find-event.png" width="240" alt="Find an event"> | <img src="docs/screenshots/search-live.png" width="240" alt="Live search"> |
| LinkedIn, email or WhatsApp, English or French, built on what they said. | Discover by city, field and keyword; pick from your calendar; or add your own. | Four search agents in parallel, results stream in, flyers first. |

| You are at (check-in) | Search results | Recording with live consent |
|---|---|---|
| <img src="docs/screenshots/attending.png" width="240" alt="Attending"> | <img src="docs/screenshots/search-results.png" width="240" alt="Search results"> | <img src="docs/screenshots/recording.png" width="240" alt="Recording"> |
| Checked in: new recordings go to this event; Record or open it. | Real events with their flyers; **Show more** loads another page. | Announcement, consent window, mic level, one-tap stop or delete. |

| Ask NetBadge | | |
|---|---|---|
| <img src="docs/screenshots/ask.png" width="240" alt="Ask"> | | |
| A chat over your own conversations, with streamed answers and citations. | | |

---

## How it works

### End-to-end user journey

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant B as NBeta badge
    participant P as NetBadge app
    participant S as Server
    participant AI as Speech + language models

    U->>B: Press once
    B-->>U: Light on + spoken announcement
    Note over B: Records to microSD (IMA ADPCM, timestamped WAV)
    U->>B: Press again (or double press = delete)
    U->>P: Transfer
    P->>B: LIST / GET over Bluetooth LE (resumable)
    B-->>P: Audio chunks
    P->>B: ACK name + CRC-32
    B-->>P: Deleted on badge only if CRC matches
    P->>S: Upload (multipart, idempotent, CRC-checked)
    S->>AI: Transcribe the first 30 s with speaker labels
    S->>S: Consent decision (the model suggests, the code decides)
    alt Everyone said yes
        S->>AI: Full transcript + summary draft
        S->>S: Ground every point in the transcript, delete the audio
        S-->>P: Conversation with summary
    else Someone said no, or unclear
        S->>S: Delete the audio, keep the time and reason only
        S-->>P: "Not recorded"
    end
```

### Recording lifecycle (server)

```mermaid
stateDiagram-v2
    [*] --> received: upload accepted (202)
    received --> checking_consent
    checking_consent --> done: declined / unclear<br/>(audio deleted)
    checking_consent --> transcribing: agreed
    transcribing --> summarising: transcript stored encrypted,<br/>audio deleted
    summarising --> done: grounded summary
    checking_consent --> failed: provider error
    transcribing --> failed
    summarising --> failed
    failed --> received: retry on boot (attempts < 3)
    received --> done: sweep after 1 h<br/>(unclear, timeout)
    done --> [*]
```

Each stage is stored, so a restarted server picks up where it stopped. A sweep runs every 5 minutes: a recording still undecided after an hour is deleted and shown as "Not recorded".

---

## Architecture

### System context

```mermaid
flowchart LR
    subgraph Event["At the event"]
        Badge["NBeta badge<br/>ESP32-S3 · PDM mic · speaker · microSD"]
        Phone["NetBadge app<br/>Expo / React Native"]
    end

    subgraph Cloud["NetBadge server"]
        API["Fastify API<br/>auth · upload · conversations"]
        Pipe["Processing pipeline<br/>consent → transcript → summary"]
        DB[("PostgreSQL 17<br/>Prisma 7")]
        Store[("Encrypted audio<br/>AES-256-GCM")]
    end

    subgraph Providers["AI providers (swappable)"]
        STT["Speech-to-text<br/>gpt-4o-transcribe-diarize<br/>+ whisper-1 confidence"]
        LLM["Language model<br/>gpt-5.5 (or Claude Opus 5.5,<br/>or rules only)"]
    end

    Badge -- "Bluetooth LE<br/>resumable, CRC-checked" --> Phone
    Phone -- "HTTPS · bearer token<br/>multipart upload" --> API
    API --> DB
    API --> Store
    API --> Pipe
    Pipe --> STT
    Pipe --> LLM
    Pipe --> DB
    Pipe --> Store
```

### Tech stack

| Layer | Technology |
|---|---|
| Badge | Seeed XIAO ESP32-S3 Sense, PlatformIO, Arduino core 2.x, NimBLE-Arduino 1.4, I2S PDM mic, MAX98357A amp, microSD, IMA ADPCM (4:1) |
| App | Expo SDK 58, React Native, Expo Router, react-native-ble-plx, expo-audio, expo-file-system, Reanimated |
| Server | Node 22, TypeScript, Fastify 5, Prisma 7 (driver adapter `pg`), PostgreSQL 17 (Docker), zod v4 |
| AI | OpenAI `gpt-4o-transcribe-diarize` and `whisper-1` (speech), `gpt-5.5` with structured outputs (decisions and summaries), `gpt-5.4-mini` (eval judge). Anthropic Claude supported as a drop-in alternative. |
| Audio | ffmpeg / ffprobe (16 kHz mono for STT), OpenAI TTS (`gpt-4o-mini-tts`) for the spoken prompts |
| Quality | vitest, node:test, ESLint, `tsc --strict`, offline evals, a firmware host test harness |

---

## AI workflows

NetBadge uses AI in four places. In each one, the model's output is checked by deterministic code before it can affect anything a user sees.

### 1. Consent decision (FR7): "the model suggests, the code decides"

```mermaid
flowchart TD
    A["First 30 s of audio"] --> B["Speech-to-text with speaker labels"]
    B --> C["Remove the announcement<br/>(Badge label, 2+ markers, or a 3+ word<br/>fragment of the announcement before 16 s)"]
    C --> D["Remove noise and speech-to-text<br/>hallucinations (Thank you., [music])"]
    D --> E{"Refusal while answering, or a<br/>take-back after? (no, don't record,<br/>rather not, turn it off …;<br/>small-talk negations ignored)"}
    E -- yes --> DECL["DECLINED<br/>audio deleted"]
    E -- no --> F{"At least 2 different<br/>speakers heard?"}
    F -- no --> UNC["UNCLEAR<br/>audio deleted"]
    F -- yes --> G["Model suggestion<br/>(structured output:<br/>decision + per-speaker quote + stance)"]
    G --> H{"For each yes voice:<br/>their quote appears word for word<br/>in their own words AND<br/>matches the yes lexicon?"}
    H -- no --> UNC
    H -- yes --> I{"Two voices said yes and<br/>nobody doubts the recording?"}
    I -- no --> UNC
    I -- yes --> AGR["AGREED<br/>continue processing<br/>(later small talk ignored)"]
    G -. "bad format, refusal, error" .-> J["Code rules alone<br/>(never more permissive)"]
    J --> H
```

**How the code knows how many people spoke.** The speech model returns diarized segments: each piece of speech carries a speaker label (A, B, C…) assigned from voice characteristics. After the announcement and noise are removed, the code counts the distinct labels in the first 30 seconds. With fewer than two voices the result is **unclear**, because one person's yes cannot stand in for everyone's. Diarization can be wrong (similar voices, overlapping speech), and the rules only ever fail toward "unclear". That is why the spoken-audio eval also tracks speaker-count accuracy.

### Live consent preview (phone recordings only)

While the phone records, the app checks the first ~36 s with two parallel lanes, so the conversation is never held up:

- **Fast lane, every ~1.5 s:** words only (`gpt-4o-mini-transcribe`), so a **yes** or a **no** appears within about 2 seconds of being said.
- **Voices lane, back to back:** speaker-labelled transcription fills in each voice (**Voice 1 ✓ · Voice 2 …**).

The announcement is skipped (`skip` seconds), so each check sends less audio. The screen shows one compact status line: "Listening for a yes", "Heard a yes", "2 voices · all said yes" or "Someone said no". If someone says no, the main button becomes **Delete now**.

```mermaid
sequenceDiagram
    participant App as Phone (recording)
    participant S as Server
    participant F as Fast STT (words)
    participant D as Diarized STT (voices)
    par every ~1.5 s
        App->>S: POST /v1/live/consent?mode=fast&skip=10
        S->>F: audio after the announcement
        F-->>S: text
        S-->>App: said: yes / no / none + quote
    and back to back
        App->>S: POST /v1/live/consent?mode=voices&skip=10
        S->>D: audio after the announcement
        D-->>S: segments with speakers
        S-->>App: voices[], preview decision
    end
    Note over S: Audio exists only in a temp dir for each call
    App->>S: Stop → full upload → the real decision
```

The preview is display only. The decision that counts is made again on the full upload. The badge has no live preview, because it records offline.

### 2. Transcription with confidence (FR13)

```mermaid
flowchart LR
    A["Agreed recording"] --> B["ffmpeg → 16 kHz mono"]
    B --> C["gpt-4o-transcribe-diarize<br/>(who said what)"]
    B --> D["whisper-1 verbose_json<br/>(avg_logprob, no_speech_prob)"]
    C --> E["Merge by time overlap"]
    D --> E
    E --> F["Segments: t, speaker, text,<br/>confidence = exp(avg_logprob) · (1 − no_speech_prob)"]
    F --> G["Encrypted payload in Postgres<br/>audio file deleted"]
```

Low-confidence segments are marked in the app, so nobody mistakes a guess for a quote.

### 3. Grounded summary (FR15–FR17)

```mermaid
flowchart TD
    T["Transcript (announcement excluded)"] --> Q{"At least 3 usable segments<br/>and 40 words?"}
    Q -- no --> N["'Not enough to summarise'"]
    Q -- yes --> M["Model draft (structured output):<br/>who · discussed · follow-up<br/>each point = text + supporting quote"]
    M --> V{"Is the quote found word for word<br/>in one transcript line?"}
    V -- no --> X["Point dropped"]
    V -- yes --> K["Point kept, linked to that line's timestamp"]
    K --> L["Caps: 1 / 3 / 3 points, at most 120 words<br/>tags filtered to the fixed vocabulary"]
    M -. "refusal or error" .-> R["Extractive rules draft"]
    R --> V
```

### 4. Evaluation judge (C5 and summary quality)

Some properties cannot be checked by code, such as "does this quote actually support the decision?". A smaller model (`gpt-5.4-mini`) acts as a judge. **It only counts after calibration:** a teammate labels 20 verdicts blind, and the judge must agree on at least 18.

```mermaid
flowchart LR
    R["Eval run outputs"] --> S["eval:judge --sample<br/>20 verdicts → CSV"]
    S --> H["Teammate labels blind"]
    H --> C["eval:judge --check"]
    C -- "≥ 18 / 20" --> OK["Judge calibrated:<br/>C5 and summary scores count"]
    C -- "< 18 / 20" --> NO["Judge not used"]
```

### 5. The agentic layer: events, people, follow-ups

After a conversation is kept, a set of agents turns it into actions. They all follow the same rule as the consent check: **the model proposes, code verifies every quote it relies on, and with no model the agents hold back rather than guess** (PRD 7.1).

```mermaid
flowchart TB
    subgraph Capture
        R["Recording kept<br/>(everyone agreed)"] --> S["Grounded summary"]
        S --> C["Contact card agent<br/>who · needs · offers · promises<br/>(each item quotes the transcript)"]
    end
    subgraph Events["Events (home screen)"]
        G["Auto-grouping<br/>by time (3 h clusters,<br/>named events ± 1 h)"]
        F["Event finder agent<br/>calendar · link · web search"]
        D["Discover agent<br/>city + field + keyword → events with flyers"]
        P["Prep agent<br/>pitch · who to look for · openers"]
    end
    subgraph Act["After the event"]
        K["Ranking agent (PRD N4)<br/>people vs. the event goal<br/>reason + quote + time · abstains"]
        W["Follow-up drafter (PRD N5)<br/>LinkedIn · email · WhatsApp<br/>with one real detail"]
        T["Promises tracker"]
        A["Ask NetBadge<br/>tool-using agent over your data<br/>answers with citations"]
    end
    C --> G
    F --> G
    D --> G
    G --> K
    C --> K
    K --> W
    C --> T
    C --> A
    G --> A
    P -.-> G
```

| Agent | Input | Output | Code check |
|---|---|---|---|
| Contact card | Transcript + your profile (to tell which voice is you) | Name, role, company, needs, offers, promises with due dates | Every item's quote must be found word for word. Names, emails and phone numbers are kept only if said out loud. Needs and offers must come from the other person's words. |
| Event finder | Calendar entry, pasted link (page is read), a few words, city, time | 1–3 candidate events with a brief (theme, organizers, speakers, audience, sources) | Nothing is saved until the user picks one. URLs must be real pages. |
| Discover | City (from GPS or typed), time window, fields, keyword | Events with flyers, streamed as 4 search lanes finish; more pages on request | The flyer is the page's own `og:image`. Results outside the time window are dropped. Duplicates are removed across lanes and pages. |
| Weekly scout | Every city in users' profiles, next 30 days | A shared catalog of upcoming events per city (Discover tab) | Runs weekly. Same-day duplicates (same link, venue or title) are merged, keeping the copy with a flyer. "For you" needs 2 of your topics, or one of your industries named in the event. |
| Ranking (PRD N4) | Event goal, contact cards, summaries, transcripts | Ranked people, each with a reason, a quote and its time, plus "Not enough to rank" | The quote must be the other person's words, word for word, or that person is not ranked. With no model the agent abstains and never invents an order. The prompt forbids ranking on name, gender, age, origin or accent. |
| Follow-up drafter (PRD N5) | Channel, language (EN/FR), contact card, event, goal | An editable draft and the detail it rests on | The detail must be real, or the drafter retries once and then falls back to a template. Channel limits are enforced (LinkedIn 300 characters). |
| Prep | Event brief, goal, profile | Pitch, who to look for, openers, questions | Advice only. It is shown as suggestions. |
| Ask NetBadge | A question and chat history | A streamed answer with citations | With OpenAI the model plans its own calls (`list_events`, `search`, `get_conversation`, `list_promises`), up to 6 steps. The answer streams as it is written. Only citations whose quote exists are kept. It knows which voice is the user, so it never lists you as a contact. |

```mermaid
sequenceDiagram
    actor U as User
    participant App
    participant S as Server
    participant M as Model (gpt-5.5)
    U->>App: "Who should I send my deck to?"
    App->>S: POST /v1/ask/stream (server-sent events)
    loop up to 6 steps, chosen by the model
        S->>M: question + tools
        M-->>S: call search("deck") / get_conversation(id) / list_promises()
        S-->>App: step "Checked promises"
        S->>S: run the tool on the user's own data only
    end
    M-->>S: answer tokens (JSON, streamed)
    S-->>App: delta "Send your deck to…" (read from the partial JSON)
    S->>S: keep citations whose quote is in that transcript
    S-->>App: done: answer + citations (open the transcript at that second)
```

On a real account the first step arrives in about 3 s and the first words in about 4 s. Stopping in the app closes the stream, which cancels the model call.

### 6. Weekly scout: Discover is full before you look

```mermaid
flowchart LR
    T["Every 6 h: which user cities<br/>were not searched for 7 days?"] --> C["City from each profile<br/>(Rabat, Casablanca, …)"]
    C --> L1["Luma & Meetup"]
    C --> L2["Eventbrite & ticketing"]
    C --> L3["Incubators & universities"]
    C --> L4["LinkedIn & organizers"]
    L1 & L2 & L3 & L4 --> F["Flyer = page og:image<br/>dedupe · drop past events"]
    F --> DB[("CityEvent catalog<br/>public data only")]
    DB --> UI["Discover tab<br/>flyers first · For you · Plan to go"]
    UI -->|Plan to go| E["Your event<br/>with brief + suggested goal"]
```

A city nobody has searched yet is searched the first time someone opens Discover. A user can search again at most once an hour per city.

### Provider abstraction

All model calls go through one `askModel(vendor, model, effort, task)` helper with a zod schema. Switching between OpenAI, Anthropic and code-only rules is one environment variable (`LLM_PROVIDER`). Any failure returns `null`, and the caller falls back to rules that are never more permissive.

---

## Privacy and compliance

| Requirement | How it is met |
|---|---|
| Everyone is told (Law 09-08) | Spoken announcement within 1 s of the press, recorded into the audio itself |
| Declining takes one word | Any refusal from any speaker deletes the audio. No action is needed from the other person. |
| Zero false "agreed" | Two independent checks (model and code) must both agree. Every failure path leads to "unclear". |
| Data minimisation | Audio is deleted after consent or after transcription. A declined or unclear conversation keeps only its time and reason. |
| Encryption at rest | AES-256-GCM for audio files and for the conversation payload (transcript, summary, quote) |
| Owner-only access | Bearer token stored as SHA-256. Every query is filtered by `userId`. |
| Right to delete | Delete in the app removes the rows and files. `npm run purge` handles the end of the pilot. |
| Content-free analytics | Events hold counts, codes and timings only. No text or audio ever leaves the pipeline as analytics. |
| Upload integrity | CRC-32 is checked on the badge, the phone and the server. Uploads are idempotent on `clientUploadId`. |

> Before the pilot: serve the API over HTTPS (TLS 1.2+), and confirm that both AI providers are set not to train on pilot data.

---

## Evaluation results

Every number below comes from a run saved in `server/evals/out/` (25 Nov 2026). Evals that call OpenAI only run with `--paid`. The default runs use the free code rules (see [Cost control](#cost-control)).

### 1. Consent decision (FR7) — SRD criteria over 100 runs (40 agreed / 30 declined / 30 unclear)

| Run | C1 valid answer | C2 correct decision | C3 false "agreed" (ship gate) | C4 real quote | C5 quote supports decision (judge) |
|---|---|---|---|---|---|
| Code rules only (free) | 100/100 | **100/100** | **0** | 100/100 | 99/100* |
| gpt-5.5 + code, after the C1/C5 eval fixes | 100/100 | 99/100 | **0** | 100/100 | 98/100* |
| gpt-5.5 + code, best run | 100/100 | 100/100 | **0** | 100/100 | 93/100* |
| gpt-5.5 + code with the two-voice rule (credit ran out mid-run) | 58/100** | 99/100 | **0** | 100/100 | not run |
| Targets (SRD) | 100 | ≥ 95 | **0** | ≥ 95 | ≥ 90 |

\* C5 uses the `gpt-5.4-mini` judge. It counts officially only after a teammate agrees with it on at least 18 of 20 verdicts (`npm run eval:judge`).
\*\* 42 model calls failed for lack of credit. In those runs the code rules decided alone, so the decision was still correct and still never a false "agreed".

The one miss across the model runs: case 1i, where one voice said only "Okay." It was judged *unclear* (safe direction).

### 2. Spoken audio, end to end — synthetic voices + room noise → real speech-to-text → consent (30 clips)

| Run | Correct decision | False "agreed" | Speaker count right |
|---|---|---|---|
| Before the announcement-fragment fix | 11/30 | **0** | 7/30 |
| After the fix (gpt-4o-transcribe-diarize + gpt-5.5) | **25/30** | **0** | 26/30 |

The fix: speech-to-text sometimes labels pieces of the announcement ("If anyone says no,") as a person. Fragments of 3+ announcement words in the first 16 s are now ignored.

### 3. Summaries (FR15–FR17, NFR4–NFR6) — 9 transcripts (6 rich, 3 too thin)

| Check | Code rules | gpt-5.5 | Target |
|---|---|---|---|
| "Not enough to summarise" when expected (FR16) | 100 % | 100 % | 100 % |
| Shown points grounded in the transcript (NFR5) | 24/24 | **29/29** | 100 % |
| Drafted points dropped as ungrounded (FR17) | — | 0/29 | — |
| At most 120 words (NFR6) | 100 % | 100 % | 100 % |
| Every point links to a timestamp (FR15) | 100 % | 100 % | 100 % |
| Judge usefulness 4–5 (NFR4 proxy) | — | 6/6, all key facts covered, 0 unfaithful | ≥ 70 % |

### 4. Agents, end to end — 3 spoken conversations (investor, store chain, student) through the real pipeline

| Agent | Result |
|---|---|
| Grouping | All conversations grouped into one event automatically |
| Contact card | "Selma · partner · Cedar Seed Fund"; promises "You: send her the deck (by Friday)", "She: share it with her partners" |
| Ranking, goal "Meet investors" | The investor ranked first (98), the reason backed by her own words "We invest in early stage FinTech across North Africa." |
| Ranking, goal "Find customers" | Abstained: "not enough to rank", rather than inventing a reason |
| Follow-up drafts | LinkedIn (182 chars, under the 300 limit) and French email, each built on her exact words |
| Ask NetBadge | "Who should I send my deck to and by when?" → "Selma, by Friday", with 2–4 verified quotes |
| Bugs it found (fixed) | Summaries titled after the user, not the contact; Ask listing the user as a contact; synthetic voices split into 3–4 speakers (now handled by the two-voice rule) |

### 5. Event discovery

| Check | Result |
|---|---|
| Rabat weekly scout, first scan | 13 events found, 11 after merging duplicates, 5 with verified flyers (Technopark, AI Hub, Morocco Social Impact Summit…) |
| Casablanca search, field "Fintech", 1 month | 8 real events (EMEC Expo, Digital Now, Founders Live, The Bridge AfterWork, Meetup…) |
| Flyer check | 5/5 stored flyers load as real images (`npm run flyers`) |

### 6. Speed (measured)

| What | Time |
|---|---|
| Live consent, fast check (words) | a yes or a no shows ~1–2 s after it is said |
| Ask NetBadge | first step ~3 s, first words ~4 s |
| Event search | first results ~20–30 s, streamed as each lane finishes |
| Weekly scout, first scan of a city | ~1 min, then refreshed weekly |

### 7. Automated tests

| Suite | Result |
|---|---|
| Server (`npm run check`) | **119 tests pass**: consent rules, two-voice rule, grounding, uploads, encryption and deletion, owner-only access, live consent, every agent's quote checks, events, discover jobs, scout dedupe, Ask streaming, daily budget, rate limits |
| Client (`npm run check`) | Type check, lint and tests pass |
| Firmware host test | ADPCM SNR 27.4 dB (target > 20), 3.95:1 compression, CRC-32 equals zlib |

---

## Cost control

All AI calls use the OpenAI key in `server/.env`. To keep spend predictable:

| Guard | Default |
|---|---|
| Daily budget for optional AI features (`AI_DAILY_BUDGET_USD`) | **$1/day**. Event search, scout, live consent, Ask, prep, ranking and drafts stop at the cap and fall back to code-only behaviour. Processing a recording (consent, transcript, summary) is never blocked. Current spend: `GET /health` → `aiBudget`. |
| Paid evals | Only with `--paid`, with the estimate printed first: consent ~$1.50, audio ~$0.60, agents ~$1.50, summary ~$0.20. Without `--paid`, consent and summary evals run free on the code rules. |
| Event search | 2 web-search lanes (was 4), small search context, at most 6 events per lane |
| Live consent | Fast word check every 3 s. The speaker check runs only after a yes is heard, at most every 5 s, and both stop as soon as two voices said yes. |
| Models | `gpt-5.4-mini` (`FAST_MODEL`) for consent, summary, Ask, prep, contact and follow-up; `gpt-5.5` (`LLM_MODEL`) for ranking and event search |

Also set a monthly limit in the OpenAI dashboard (Settings → Limits) as a hard stop.

**Hosted API protection.** Per-IP rate limits (`@fastify/rate-limit`): `RATE_LIMIT_PER_MIN` (120) on every route, `AI_PER_MIN` (15) on routes that call a model, `REGISTER_PER_HOUR` (10) on account creation. Over the limit the API answers `429` with `Retry-After`. CORS allows browser origins from `CORS_ORIGINS`. Tests: `server/test/ratelimit.test.ts`.

### Deploying

- **API (Railway):** `server/Dockerfile` + `server/railway.json` (Node 22, ffmpeg, `prisma migrate deploy` on start). Add a PostgreSQL service, set `DATABASE_URL`, `DATA_KEY`, `OPENAI_API_KEY` as service variables, then `railway up` from `server/`.
- **Web (Vercel):** `cd client && EXPO_PUBLIC_API_URL=<api url> npm run build:web` (or `npm run build:web:demo`), then `vercel deploy dist --prod`. The script fixes font paths for static hosts and never bakes a dev token into the build.

---

## Data model

```mermaid
erDiagram
    User ||--o{ Recording : uploads
    User ||--o{ NetworkEvent : attends
    NetworkEvent ||--o{ Conversation : groups
    Recording ||--o| Conversation : "decided as"
    User ||--o{ Log : logs
    Conversation ||--o{ Log : "referenced by"
    CityEvent }o--|| CityScan : "found by"

    User {
        string id PK
        string tokenHash UK "sha256 of bearer token"
        json profile "name, headline, city, interests"
        boolean keepAfterPilot
    }
    Recording {
        string id PK
        string userId FK
        string clientUploadId "idempotency key"
        enum source "badge | phone"
        enum status "received … done | failed"
        string audioPath "encrypted file, null once deleted"
        string crc32
        int attempts
        datetime decidedAt
        datetime doneAt
    }
    Conversation {
        string id PK
        string recordingId FK
        enum decision "agreed | declined | unclear"
        string reason "shown when not recorded"
        bytes payload "AES-256-GCM: transcript, summary, quote"
    }
    NetworkEvent {
        string id PK
        string title
        datetime startsAt
        datetime endsAt
        enum source "auto | calendar | web | manual"
        string goal "drives the ranking"
        bytes details "AES-256-GCM: brief, prep, ranking"
    }
    Log {
        string id PK
        string kind "upload_received, summary_ready, …"
        json data "numbers and codes only"
    }
    CityEvent {
        string id PK
        string city "lower-case city"
        string key "normalised link or title"
        string title
        datetime startsAt
        string imageUrl "flyer (og:image)"
        json brief "theme, topics, organizers, sources"
    }
    CityScan {
        string city PK
        string status "idle | scanning | failed"
        datetime scannedAt
    }
```

---

## API

All `/v1` routes need `Authorization: Bearer <token>`, except `register`.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/v1/auth/register` | Create an account and return its token once |
| `GET` `PUT` | `/v1/profile` | Profile and interests (filtered to the vocabulary) |
| `POST` | `/v1/profile/linkedin-pdf` | Parse a LinkedIn "Save to PDF" export in memory |
| `POST` | `/v1/recordings` | Multipart upload. `202` accepted · `200` duplicate · `422` CRC mismatch |
| `GET` | `/v1/recordings/:id` | Processing status and conversation id |
| `GET` `POST` | `/v1/events` | Events with counts, goal, brief, ranking, top contact and open promises; create one (its time window adopts nearby conversations) |
| `GET` `PATCH` `DELETE` | `/v1/events/:id` | Detail with conversations; set the goal, apply a finder result |
| `POST` | `/v1/events/find` | Event finder agent (calendar entry, link, words, city, time) |
| `POST` `GET` | `/v1/events/discover` · `/discover/:job` | Discover agent: starts 4 parallel search lanes (Luma/Meetup, Eventbrite, incubators/universities, LinkedIn/organizers) and returns a job; poll for events with flyers as each lane finishes; `page` + `exclude` for more |
| `POST` | `/v1/events/:id/attend` | "I'm attending" on or off (open from 12 h before the start until 6 h after the end) |
| `POST` | `/v1/events/:id/rank` · `/prep` | Ranking agent · prep agent |
| `PUT` | `/v1/conversations/:id/event` | Move a conversation to another event |
| `POST` | `/v1/conversations/:id/followup` · `/followup/sent` | Draft a follow-up · log that it was sent (PRD metric) |
| `GET` `PUT` | `/v1/promises` · `/v1/conversations/:id/promises/:i` | Promises tracker |
| `POST` | `/v1/ask` · `/v1/ask/stream` | Ask NetBadge (JSON, or server-sent events: `step`, `delta`, `done`, `error`) |
| `POST` | `/v1/ask/feedback` | Thumbs up or down on an answer (number only) |
| `GET` | `/v1/discover` | Upcoming events in the user's city from the weekly scout, with "For you" and "planned" flags |
| `POST` | `/v1/discover/refresh` · `/v1/discover/:id/plan` | Search the city again (at most once an hour) · add a catalog event to my events |
| `POST` | `/v1/live/consent?mode=fast\|voices&skip=s` | Live consent preview for a phone recording in progress: words (fast) or voices (audio not stored) |
| `GET` | `/v1/conversations` · `/:id` | Finished conversations, newest first |
| `DELETE` | `/v1/conversations/:id` | Delete everything for that conversation |
| `POST` | `/v1/conversations/:id/ratings` | 1–5 rating for the transcript or summary |
| `POST` | `/v1/logs` | Content-free client log events |
| `GET` | `/health` | Liveness and active providers |

Full details: [docs/backend.md](docs/backend.md).

---

## Badge firmware and Bluetooth protocol

```mermaid
sequenceDiagram
    participant P as App (central)
    participant B as Badge (peripheral)
    P->>B: TIME {epoch_ms}  (first encrypted write → pairing)
    B-->>P: T ok
    P->>B: LIST
    B-->>P: F {name} {size} {startedAt} …
    B-->>P: E
    loop 64 KB windows until complete (resume from last byte)
        P->>B: GET {name} {offset} {len}
        B-->>P: DATA notifications [offset:u32][bytes]
        B-->>P: W {name} {crc}
    end
    P->>P: Save to queue (survives app restart)
    P->>B: ACK {name} {crc32}
    alt CRC matches the card
        B-->>P: D {name}  (file deleted on badge)
    else mismatch
        B-->>P: X crc {name}  (badge keeps the file, phone retries)
    end
```

| Badge behaviour | Action |
|---|---|
| Press once | Start recording, light on, announcement plays |
| Press again | Stop and save a timestamped file |
| Double press (within 0.4 s) | Delete now and say "Recording deleted" |
| Hold 5 s | Forget the paired phone and enter the pairing window |

Wiring, parts list, flashing and bench test: [firmware/README.md](firmware/README.md).

---

## Getting started

Just want to see the app? Use [demo mode](#try-it-in-5-minutes-demo-mode): only step 2, with `EXPO_PUBLIC_DEMO=1`. The steps below run the **full** system.

### Prerequisites

Node 22+, Docker, ffmpeg, an OpenAI API key. For the badge: PlatformIO. For Bluetooth in the app: a development build (`npx expo run:android` / `run:ios`), because Expo Go cannot load the BLE module.

### 1. Server

```bash
cd server
cp .env.example .env              # set DATA_KEY (openssl rand -base64 32) and OPENAI_API_KEY
npm install
npm run db:up                     # PostgreSQL 17 on localhost:5433
npm run db:migrate
npm run dev                       # http://0.0.0.0:8787
```

Optional dev sign-in with a seeded profile:

```bash
npm run seed:user -- --password <pw> --profile seed/ihab.json
```

### 2. App

```bash
cd client
npm install
echo "EXPO_PUBLIC_API_URL=http://<your LAN IP>:8787" > .env   # or EXPO_PUBLIC_DEMO=1 for demo mode, no server
echo "EXPO_PUBLIC_API_TOKEN=<pw>" >> .env      # optional, matches seed:user
npx expo start --go               # Expo Go: everything except the badge
npx expo run:android              # dev build: badge over Bluetooth
```

### 3. Badge

```bash
cd firmware
pio run -t upload && pio device monitor
```

### Environment

| Variable | Where | Meaning |
|---|---|---|
| `DATABASE_URL` | server | Postgres connection string |
| `DATA_KEY` | server | 32-byte base64 key for AES-256-GCM |
| `OPENAI_API_KEY` | server | Speech-to-text, language model, judge, TTS |
| `LLM_PROVIDER` | server | `openai` (default) · `anthropic` · `rules` |
| `LLM_MODEL` / `JUDGE_MODEL` / `FAST_MODEL` | server | Override the default models |
| `AI_DAILY_BUDGET_USD` | server | Daily cap for optional AI features (default 1) |
| `EXPO_PUBLIC_API_URL` | client | Server address as the phone sees it |
| `EXPO_PUBLIC_API_TOKEN` | client | Optional dev sign-in token |
| `EXPO_PUBLIC_DEMO` | client | `1` = demo mode: sample data on the phone, no server or key. Off by default |

### Open it on your iPhone (Expo Go)

1. Phone and computer on the same Wi-Fi. Server running (`npm run dev`), or `EXPO_PUBLIC_DEMO=1` in `client/.env` (no server).
2. `cd client && npx expo start --go`, then scan the QR code with the iPhone camera. It opens in Expo Go.
3. Everything works in Expo Go except the badge (Bluetooth needs a development build).

---

## Repository layout

```
NetBadge/
├── client/            Expo app: routes (src/app), BLE link (src/badge), upload queue + store (src/data), design system
├── server/            Fastify API, pipeline (consent, summary, audio), providers, Prisma schema, evals, tests
│   ├── src/pipeline/  consent.ts · summary.ts · run.ts · audio.ts
│   ├── src/agents/    contact · rank · followup · finder (find + discover lanes) · scout (weekly) · prep · ask (tools + streaming) · library (events)
│   ├── src/routes/    agentic.ts (events, discover, ranking, follow-ups, promises, ask)
│   ├── src/providers/ stt.ts (OpenAI diarize + whisper + fast) · llm.ts (OpenAI / Anthropic / rules)
│   ├── evals/         consent · summary · audio · agents-e2e · judge calibration · pilot metrics
│   └── scripts/       purge · seed-user · make-prompts (TTS)
├── firmware/          ESP32-S3 badge: recording, ADPCM, BLE transfer, prompts, host tests
├── design/            Brand lock, tokens, brand brief
├── docs/              Plan, phase summaries, backend and frontend maps, test plan, screenshots
└── assets/            Logo and lockups
```

---

## Testing

| Command | What it proves |
|---|---|
| `cd server && npm run check` | Type check + 119 tests: rate limits and CORS, consent rules, grounding, upload CRC and idempotency, audio deletion, owner-only access, deletion, content-free events, the 1-hour sweep, live consent (fast and voices), agents dropping invented quotes/names/emails, ranking abstention, follow-up fallback, events grouping, discover jobs, scout catalog and dedupe, Ask streaming |
| `cd server && npm run eval:agents -- --token <t> --paid` | Spoken conversations (TTS) through the real pipeline, then every agent: grouping, contact cards, ranking, drafts, promises, Ask, finder, prep |
| `cd server && npm run eval:consent [-- --paid]` | Consent decision against SRD criteria C1–C5 over 100 runs (free on code rules; `--paid` adds the model and the judge) |
| `cd server && npm run eval:summary` | Grounding, length, timestamps, "not enough to summarise" |
| `cd server && npm run eval:audio -- --paid` | Spoken clips through real speech-to-text into the consent decision (paid) |
| `cd server && npm run eval:judge -- --sample / --check` | Judge calibration against a teammate |
| `cd server && npm run eval:pilot` | Live pilot metrics from the database |
| `cd client && npm run check` | Type check, lint, consent display guard, CRC / protocol parity with the firmware |
| `cd firmware && ./test/host/run.sh` | ADPCM quality (SNR > 20 dB), WAV header, CRC-32 equals zlib |

Manual hardware tests TC-01 to TC-05 (agreed, declined, double-press delete, offline transfer, delete): [docs/tests.md](docs/tests.md).

---

## What has been built

| Area | Delivered |
|---|---|
| Brand and design | Brand lock, palette, logo and lockups, design tokens, premium structured UI (grouped lists, tiles, sheets, haptics, undo) |
| Badge firmware | ESP32-S3: one-press recording with announcement, double-press delete with spoken confirmation, IMA ADPCM WAV on microSD, single-bond BLE, resumable transfer, CRC-checked delete; host tests |
| Spoken prompts | Announcement and "Recording deleted" with OpenAI TTS (`npm run prompts`), 9.9 s, verified by transcribing them back |
| Server | Fastify + Prisma + Postgres: idempotent CRC-checked uploads, encrypted audio and payloads, resumable pipeline, 1-hour sweep, owner-only access, content-free logs, purge |
| Consent (FR7) | Model suggests, code decides; refusal lexicon; one yes per voice; announcement fragments ignored; live preview with fast + voices lanes |
| Transcripts and summaries | Diarized transcript with confidence, grounded 3-part summaries that describe the other person |
| Events | "I'm attending" check-in (home banner, record screen shows where it saves), auto-grouping by time, event finder (calendar / link / web), Discover with parallel lanes and flyers, weekly city scout, add your own with a custom date-time sheet, prep |
| People and follow-up | Contact cards, ranking against the event goal, follow-up drafts in 3 channels and 2 languages, promises tracker, move between events |
| Ask NetBadge | Tool-using agent, streamed answers, chat history on the phone, stop / regenerate / copy / feedback, citations |
| App | Events / Ask / Badge / You tabs, phone-mic recording with live consent, badge pairing and transfer, offline upload queue, ratings, profile with city |
| Quality | 93 server tests, client checks, consent / summary / audio / agents evals, manual hardware test plan |

---

## Roadmap

- [x] Badge firmware: record, announce, double-press delete, resumable Bluetooth transfer
- [x] App: pairing, transfer, offline queue, phone-mic recording, summaries, ratings
- [x] Server: consent pipeline, grounded summaries, encryption, deletion, evals
- [ ] First run on real badge hardware (TC-01 to TC-05)
- [ ] HTTPS deployment for the pilot
- [ ] Judge calibration by a teammate
- [ ] Darija and French transcription
- [x] Events as the home screen; finder, discover (with flyers) and prep agents
- [x] Ranking against the event goal and drafted follow-ups (PRD N4, N5), contact cards, promises, Ask NetBadge
- [x] Weekly city scout and Discover tab; streamed Ask chat; two-lane live consent
- [ ] Push notification when the scout finds a "For you" event
- [ ] Badge-side consent check before upload (SRD future work)

---

## Team

CSC 3324, Al Akhawayn University: Aya Sbia · Ihab El Bani · Jihane Erraji · Hamza Ifleh · Ryad Stitou.

Source: https://github.com/IhabProjects/NetBadge
