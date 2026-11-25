// IMA ADPCM encoder (WAV format 0x11), mono. 4:1 compression: 16 kHz speech = ~8 KB/s,
// so a 5 minute conversation is ~2.4 MB on the SD card and over Bluetooth (Q7, P7).
#pragma once
#include <stdint.h>
#include <string.h>

namespace adpcm {

constexpr int BLOCK_BYTES = 512;
constexpr int SAMPLES_PER_BLOCK = (BLOCK_BYTES - 4) * 2 + 1;  // 1017

static const int16_t STEP[89] = {
    7,     8,     9,     10,    11,    12,    13,    14,    16,    17,    19,    21,    23,    25,    28,    31,    34,    37,
    41,    45,    50,    55,    60,    66,    73,    80,    88,    97,    107,   118,   130,   143,   157,   173,   190,   209,
    230,   253,   279,   307,   337,   371,   408,   449,   494,   544,   598,   658,   724,   796,   876,   963,   1060,  1166,
    1282,  1411,  1552,  1707,  1878,  2066,  2272,  2499,  2749,  3024,  3327,  3660,  4026,  4428,  4871,  5358,  5894,  6484,
    7132,  7845,  8630,  9493,  10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767};
static const int8_t INDEX[16] = {-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8};

struct State {
  int32_t predictor = 0;
  int index = 0;
};

static inline uint8_t encodeSample(State& s, int16_t sample) {
  int step = STEP[s.index];
  int diff = sample - s.predictor;
  uint8_t nib = 0;
  if (diff < 0) {
    nib = 8;
    diff = -diff;
  }
  int delta = step >> 3;
  if (diff >= step) { nib |= 4; diff -= step; delta += step; }
  step >>= 1;
  if (diff >= step) { nib |= 2; diff -= step; delta += step; }
  step >>= 1;
  if (diff >= step) { nib |= 1; delta += step; }
  s.predictor += (nib & 8) ? -delta : delta;
  if (s.predictor > 32767) s.predictor = 32767;
  if (s.predictor < -32768) s.predictor = -32768;
  s.index += INDEX[nib];
  if (s.index < 0) s.index = 0;
  if (s.index > 88) s.index = 88;
  return nib;
}

// Encodes exactly SAMPLES_PER_BLOCK samples into BLOCK_BYTES bytes.
// Each block restarts from its first sample, so a damaged block never corrupts the rest.
static inline void encodeBlock(State& s, const int16_t* in, uint8_t* out) {
  s.predictor = in[0];
  out[0] = (uint8_t)(in[0] & 0xFF);
  out[1] = (uint8_t)((uint16_t)in[0] >> 8);
  out[2] = (uint8_t)s.index;
  out[3] = 0;
  for (int i = 0; i < (BLOCK_BYTES - 4); i++) {
    uint8_t lo = encodeSample(s, in[1 + 2 * i]);
    uint8_t hi = encodeSample(s, in[2 + 2 * i]);
    out[4 + i] = (uint8_t)(lo | (hi << 4));
  }
}

}  // namespace adpcm
