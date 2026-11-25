#!/bin/sh
# Offline fallback (macOS say). The shipped prompts come from OpenAI TTS: `cd server && npm run prompts`.
# Builds the two spoken prompts (FR3, FR5) for the badge (raw 16 kHz s16le, embedded in flash)
# and for the phone virtual badge (m4a). Re-run after changing the wording. macOS `say` + ffmpeg.
set -eu
cd "$(dirname "$0")/.."
ANNOUNCE="This conversation is being recorded for note taking, following Moroccan Law 09-08. If everyone agrees, please say yes. If anyone says no, the recording is deleted."
DELETED="Recording deleted"
VOICE="${VOICE:-Samantha}"
tmp=$(mktemp -d)
say -v "$VOICE" -o "$tmp/a.aiff" "$ANNOUNCE"
say -v "$VOICE" -o "$tmp/d.aiff" "$DELETED"
for n in a d; do
  out=$([ $n = a ] && echo announce || echo deleted)
  ffmpeg -hide_banner -loglevel error -y -i "$tmp/$n.aiff" -ac 1 -ar 16000 -f s16le "data/$out.pcm"
  ffmpeg -hide_banner -loglevel error -y -i "$tmp/$n.aiff" -ac 1 -ar 44100 -c:a aac -b:a 96k "../client/assets/audio/$out.m4a"
done
rm -rf "$tmp"
ls -l data ../client/assets/audio
