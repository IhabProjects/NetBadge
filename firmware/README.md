# NBeta firmware (ESP32-S3)

The badge only captures (SRD 1.2). It records with a spoken announcement, stores files on microSD and
hands them to the phone over Bluetooth. It never uploads and never decides consent: the cloud does.

## Hardware (one unit, target <= 400 DH, PRD B6)

| Part | Notes |
|---|---|
| Seeed Studio XIAO ESP32-S3 **Sense** | ESP32-S3 + 8 MB PSRAM, built-in PDM mic and microSD slot on the camera/mic board |
| microSD card, FAT32, 8-32 GB | ~2.4 MB per 5 min of audio (IMA ADPCM, 16 kHz mono) |
| MAX98357A I2S amp + 8 ohm 1-2 W speaker | announcement and "Recording deleted" |
| Momentary push button | the only control |
| Green 3 mm/5 mm LED + 220 ohm | on = recording (FR2). Green is never used for anything else |
| LiPo 3.7 V, >= 1000 mAh | P6: >= 4 h recording. XIAO charges it over USB-C (BAT+/BAT- pads) |
| 2 x 100 k resistors | battery voltage divider (optional; without it battery reads -1) |

### Wiring

| Signal | XIAO pin | GPIO |
|---|---|---|
| Button (to GND, internal pull-up) | D0 | 1 |
| Amp BCLK | D1 | 2 |
| Amp LRC (WS) | D2 | 3 |
| Amp DIN | D3 | 4 |
| LED (+220 ohm to GND) | D4 | 5 |
| Battery divider midpoint (BAT+ -100k- mid -100k- GND) | D5 | 6 |
| Amp SD (enable, low = off to save battery) | D7 | 44 |
| Amp VIN / GND | 5V or 3V3 / GND | |
| PDM mic | built-in | CLK 42, DATA 41 |
| microSD | built-in | SPI SCK 7, MISO 8, MOSI 9, CS 21 |

D8-D10 are shared with the SD card: do not use them. Pins live in `src/config.h`.

## Build and flash

```
pip install platformio        # or: uv tool install platformio
cd firmware
pio run                       # build
pio run -t upload             # flash (hold BOOT while plugging in if the port does not show up)
pio device monitor            # serial log, 115200
./test/host/run.sh            # host test of the encoder + CRC (no board needed)
./tools/make_prompts.sh       # rebuild the spoken prompts (macOS `say` + ffmpeg)
```

## Behaviour

| Action | Result | Req |
|---|---|---|
| Press (idle) | Opens a new file, LED on, starts the mic, plays the announcement into the recording | FR1-FR4 |
| Press (recording) | After 400 ms with no second press: stops, LED off, file finalised | FR1 |
| Double press (recording) | Stops, deletes the file, LED off, plays "Recording deleted", < 1 s | FR5, NFR2 |
| Hold 5 s (idle) | Forgets the paired phone; LED blinks; any phone may pair for 2 minutes | FR10 |
| No SD card | Press blinks the LED 3 times and records nothing | |

Files: `/rec/NB_YYYYMMDD_HHMMSS_NNNN.wav` (UTC) + a `.txt` sidecar (start time, samples).
Before the phone has set the clock: `NB_unsynced_b<boot>_<seq>.wav`, renamed when the phone sends `TIME`.

## Bluetooth protocol (same constants in `client/src/badge/protocol.ts`)

Service `6e420001-b5a3-f393-e0a9-e50e24dc4e42`, device name `NBeta`. Bonded, encrypted (LE Secure Connections, Just Works).

| Characteristic | UUID suffix | Use |
|---|---|---|
| CTRL | `...0002...` write (encrypted) | ASCII command |
| TX | `...0003...` notify | ASCII reply / status line |
| DATA | `...0004...` notify | `[u32 little-endian offset][bytes]` |

| Command | Reply |
|---|---|
| `STAT` | `S rec=0 files=3 batt=87 sync=1 sd=1 declined=0 v=1.0.0` (also pushed on start/stop) |
| `TIME <unix ms>` | `T ok`. Sets the clock; renames unsynced files from this boot |
| `LIST` | one `F <name> <size> <start ms or 0> <seconds>` per file, then `E <count>` |
| `GET <name> <offset> <len>` | DATA notifications for that range, then `W <name> <end> <size>` |
| `ACK <name> <crc32 hex>` | `D <name>` (deleted) or `X crc <name>` (kept) — FR12 |
| `ABORT` | stops a running GET |
| errors | `X busy <name>` (recording), `X missing <name>`, `X name`, `X unknown` |

Resume (FR11): the phone keeps the partial file and asks `GET name <bytes it has> <window>`. Any gap in the
offsets means "ask again from the last good byte". Pressing the button during a transfer stops the
transfer: capture always wins.

## Test on the bench (before an event)

1. Flash, open the monitor: `NBeta 1.0.0 boot N sd=1`.
2. Press: LED on, announcement plays within 1 s. Talk 30 s. Press: LED off.
3. Press, then double press within 2 s of the announcement: LED off, "Recording deleted", no new file (check with `LIST`).
4. Phone app (dev build) -> Badge tab -> Pair -> Transfer: file arrives, badge `LIST` no longer shows it.
5. Pull the phone out of range mid-transfer, come back, Transfer again: resumes, same CRC, file deleted only after.
6. Battery: record continuously from full charge, note minutes until brown-out (P6 target 240).

## Known limits / to measure on the real board

- MIC_GAIN (x4) is a guess: check levels on the serial plot and in the uploaded audio.
- Bluetooth throughput: expect 20-60 KB/s, i.e. a 5 min conversation (2.4 MB) in about 1-2 minutes.
- Power: CPU stays at 240 MHz; drop to 80 MHz when idle if P6 is short.
