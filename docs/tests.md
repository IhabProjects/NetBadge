# NetBadge test plan

Automated checks run on every change; manual tests TC-01..TC-05 run on the real badge before each event (plan 4.5).

## Automated

| Command | What it proves |
|---|---|
| `cd server && npm run check` | 65 tests: consent rules (FR7), grounding (FR15-17), upload CRC + idempotent resume (FR11, NFR7), audio deleted (FR8, FR20), FR9 shape, owner-only access (NFR9), delete (FR19), content-free events (FR22), NFR12 sweep |
| `cd server && npm run eval:consent` (free; `-- --paid` for model + judge) | FR7 SRD criteria C1-C5 over 100 runs (40/30/30). C3 = 0 false agreed is the ship gate |
| `cd server && npm run eval:judge -- --sample / --check` | C5 judge calibration: a teammate labels 20 verdicts, judge counts only at >= 18/20 |
| `cd server && npm run eval:summary` | FR15, FR16, FR17, NFR5, NFR6 by code; NFR4 proxy by the calibrated judge |
| `cd server && npm run eval:audio -- --paid` | spoken clips (announcement + voices + room noise) -> real STT -> consent. Catches what text evals cannot (diarization, announcement fragments) |
| `cd server && npm run eval:pilot` | NFR1, NFR3, NFR4, NFR7, NFR11, NFR12, R5 from the live database during and after the pilot |
| `cd client && npm run check` | typecheck, lint, FR7 display guard, CRC/base64/protocol parity with firmware |
| `cd firmware && ./test/host/run.sh` | badge encoder: ADPCM quality (SNR > 20 dB), WAV header, CRC-32 equals zlib |
| `cd firmware && pio run` | firmware compiles for XIAO ESP32-S3 |

## Manual (real badge, dev build of the app, server running)

Record PASS/FAIL, date, tester, and the badge firmware + app versions.

### TC-01 Agreed conversation, end to end
Covers FR1-FR4, FR6-FR7, FR10-FR13, FR15-FR18, FR20, NFR1.
1. Pair the badge (Badge tab -> Pair). Clock shows "Set by phone".
2. Press the button once. LED on, announcement plays within 1 s.
3. Two people each say "yes". Talk 2 minutes, mention a role, a topic and a follow-up.
4. Press once. LED off after ~0.4 s.
5. Badge tab -> Transfer. Progress reaches 100%; "On badge" drops to 0.
6. Within 10 minutes the conversation appears on top of the home screen with "Everyone agreed", a 3-part summary, each point opening the transcript at its time; low-confidence parts are marked.
7. `npm run eval:pilot`: the recording has an agreed decision logged and its audio is deleted.
PASS when every step holds.

### TC-02 Someone says no
Covers FR7-FR9, NFR12, NFR14.
1. Record; one person says "yes", the other says "no, I'd rather not".
2. Stop, transfer.
3. Home shows "Not recorded", time and "Someone said no" only: no title, quote, transcript or name.
4. `eval:pilot`: no audio or transcript left for it; audio removed within 1 h of the decision.
Repeat with only one person speaking (expected "No clear yes from everyone").

### TC-03 Double press deletes on the badge
Covers FR5, NFR2.
1. Press once to record. After 5 s, double press (two presses within 0.4 s).
2. Within 1 s: LED off, "Recording deleted" plays.
3. Transfer: nothing new arrives; `STAT` declined count +1; `eval:pilot` R5 counts it.
PASS when the file never reaches the phone and the timing holds (film it to measure).

### TC-04 Offline queue and interrupted transfer
Covers FR11, FR12, NFR7.
1. Record two conversations on the badge (both agreed).
2. Phone in airplane mode with Bluetooth on. Transfer: both move to "On phone", badge shows 0.
3. Start another transfer of a long recording and walk away mid-transfer; come back, Transfer again: it resumes (progress does not restart at 0) and the badge keeps the file until the phone confirms.
4. Turn airplane mode off. "On phone" goes to 0, "Checking" goes up, then both conversations appear.
PASS when nothing is lost or duplicated, and the badge never deletes a file before the phone has it.

### TC-05 Delete from the app
Covers FR19, NFR11.
1. Open an agreed conversation, tap the trash icon, confirm (two taps). It disappears; Undo restores it within 5 s.
2. Delete again and wait 5 s.
3. `eval:pilot` NFR11: no audio file left; the conversation is gone from the API (`GET /v1/conversations/<id>` = 404).
PASS when it is gone everywhere.
