// Host test for the badge encoder: PCM (s16le mono 16 kHz) on stdin -> ADPCM WAV on stdout,
// plus "crc32 <hex>" on stderr. test/host/run.sh decodes it with ffmpeg and checks quality.
#include <cstdio>
#include <vector>

#include "../../src/adpcm.h"
#include "../../src/crc32.h"
#include "../../src/wav.h"

int main() {
  std::vector<int16_t> pcm;
  int16_t s;
  while (fread(&s, 2, 1, stdin) == 1) pcm.push_back(s);
  const size_t n = pcm.size();
  const size_t blocks = (n + adpcm::SAMPLES_PER_BLOCK - 1) / adpcm::SAMPLES_PER_BLOCK;
  pcm.resize(blocks * adpcm::SAMPLES_PER_BLOCK, n ? pcm[n - 1] : 0);  // pad like the badge does

  std::vector<uint8_t> out(wav::HEADER_BYTES + blocks * adpcm::BLOCK_BYTES);
  wav::header(out.data(), 16000, blocks * adpcm::BLOCK_BYTES, n);
  adpcm::State st;
  for (size_t b = 0; b < blocks; b++)
    adpcm::encodeBlock(st, &pcm[b * adpcm::SAMPLES_PER_BLOCK], &out[wav::HEADER_BYTES + b * adpcm::BLOCK_BYTES]);
  fwrite(out.data(), 1, out.size(), stdout);
  fprintf(stderr, "crc32 %08x\n", crc32_update(0, out.data(), out.size()));
  return 0;
}
