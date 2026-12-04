import { describe, expect, it } from 'vitest';

import { modelsFor } from '../src/providers/llm.js';
import { mergeConfidence } from '../src/providers/stt.js';

describe('model routing', () => {
  it('uses the light model for consent/summary work and keeps ranking heavy', () => {
    expect(modelsFor('openai').light).toMatch(/mini/);
    expect(modelsFor('openai').heavy).not.toMatch(/mini/);
    expect(modelsFor('anthropic').light).toMatch(/sonnet/);
  });
});

describe('FR13 confidence merge', () => {
  it('weights whisper confidence by overlap, keeps diarized speakers', () => {
    const out = mergeConfidence(
      [
        { start: 0, end: 4, speaker: 'A', text: ' Hello there. ' },
        { start: 4, end: 8, speaker: 'B', text: 'Hi.' },
        { start: 20, end: 22, speaker: 'B', text: 'Bye.' },
      ],
      [
        { start: 0, end: 4, avg_logprob: Math.log(0.9), no_speech_prob: 0 },
        { start: 4, end: 8, avg_logprob: Math.log(0.5), no_speech_prob: 0.5 },
      ],
    );
    expect(out).toEqual([
      { t: 0, speaker: 'Speaker A', text: 'Hello there.', confidence: 0.9 },
      { t: 4, speaker: 'Speaker B', text: 'Hi.', confidence: 0.25 },
      { t: 20, speaker: 'Speaker B', text: 'Bye.', confidence: null },
    ]);
  });
});
