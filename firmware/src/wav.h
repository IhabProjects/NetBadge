// WAV header for mono IMA ADPCM. 60 bytes: RIFF(12) + fmt(8+20) + fact(8+4) + data(8).
#pragma once
#include <stdint.h>
#include <string.h>

#include "adpcm.h"

namespace wav {

constexpr int HEADER_BYTES = 60;

static inline void put16(uint8_t* p, uint16_t v) { p[0] = v & 0xFF; p[1] = v >> 8; }
static inline void put32(uint8_t* p, uint32_t v) { for (int i = 0; i < 4; i++) p[i] = (v >> (8 * i)) & 0xFF; }

// dataBytes: bytes of ADPCM blocks after the header. samples: real (unpadded) sample count.
static inline void header(uint8_t* h, uint32_t sampleRate, uint32_t dataBytes, uint32_t samples) {
  memcpy(h, "RIFF", 4);
  put32(h + 4, HEADER_BYTES - 8 + dataBytes);
  memcpy(h + 8, "WAVE", 4);
  memcpy(h + 12, "fmt ", 4);
  put32(h + 16, 20);
  put16(h + 20, 0x11);  // IMA ADPCM
  put16(h + 22, 1);     // mono
  put32(h + 24, sampleRate);
  put32(h + 28, sampleRate * adpcm::BLOCK_BYTES / adpcm::SAMPLES_PER_BLOCK);
  put16(h + 32, adpcm::BLOCK_BYTES);
  put16(h + 34, 4);  // bits per sample
  put16(h + 36, 2);  // cbSize
  put16(h + 38, adpcm::SAMPLES_PER_BLOCK);
  memcpy(h + 40, "fact", 4);
  put32(h + 44, 4);
  put32(h + 48, samples);
  memcpy(h + 52, "data", 4);
  put32(h + 56, dataBytes);
}

}  // namespace wav
