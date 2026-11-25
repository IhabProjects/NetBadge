#!/bin/sh
# Encodes real speech with the badge encoder, decodes with ffmpeg, checks SNR and CRC.
set -eu
cd "$(dirname "$0")"
tmp=$(mktemp -d)
c++ -std=c++17 -O2 -o "$tmp/enc" encode_test.cpp
cp ../../data/announce.pcm "$tmp/in.pcm"
"$tmp/enc" < "$tmp/in.pcm" > "$tmp/out.wav" 2> "$tmp/crc.txt"
ffmpeg -hide_banner -loglevel error -y -i "$tmp/out.wav" -f s16le -ac 1 -ar 16000 "$tmp/dec.pcm"
python3 - "$tmp/in.pcm" "$tmp/dec.pcm" "$tmp/out.wav" "$(cut -d' ' -f2 < "$tmp/crc.txt")" <<'PY'
import array, math, sys, zlib
a = array.array('h', open(sys.argv[1], 'rb').read())
b = array.array('h', open(sys.argv[2], 'rb').read())
assert 0 <= len(b) - len(a) < 1017, f"length {len(b)} vs {len(a)}: more than one block of padding"; b = b[:len(a)]
sig = sum(x * x for x in a); err = sum((x - y) ** 2 for x, y in zip(a, b))
snr = 10 * math.log10(sig / max(err, 1))
crc = zlib.crc32(open(sys.argv[3], 'rb').read())
assert f"{crc:08x}" == sys.argv[4], "crc32 mismatch with zlib"
print(f"samples {len(a)}  SNR {snr:.1f} dB  ratio {len(a)*2/ (len(open(sys.argv[3],'rb').read())):.2f}:1  crc32 ok")
assert snr > 20, "ADPCM quality too low"
PY
rm -rf "$tmp"
