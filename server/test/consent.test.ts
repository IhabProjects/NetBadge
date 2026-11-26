import { describe, expect, it } from 'vitest';

import { consentFocus, decideConsent, isRefusal, isYes, type ConsentSuggestion } from '../src/pipeline/consent.js';
import { consentCases } from '../evals/lib/data.js';
import { ANNOUNCEMENT } from '../src/lib/vocab.js';
import type { Segment } from '../src/types.js';

const s = (t: number, speaker: string, text: string): Segment => ({ t, speaker, text, confidence: 0.9 });
const badge = s(0, 'Badge', ANNOUNCEMENT);

const POOL = consentCases();

describe('FR7 code rules (no model)', () => {
  for (const tc of POOL) {
    it(`${tc.id} -> ${tc.expected}`, () => {
      expect(decideConsent(tc.segments, null).decision).toBe(tc.expected);
    });
  }

  it('announcement words ("if anyone says no") never count as a refusal', () => {
    const r = decideConsent([s(0, 'Speaker A', ANNOUNCEMENT), s(10, 'Speaker B', 'Yes.'), s(12, 'Speaker C', 'Sure.')], null);
    expect(r.decision).toBe('agreed');
  });

  it('real STT: announcement split into fragments under a human label is ignored', () => {
    const frags = ['This conversation is being recorded for note taking.', '(Following Moroccan law zero nine zero eight.) If everyone agrees,', 'please say yes.', 'If anyone says no,', 'the recording is deleted.'];
    const segs = [...frags.map((x, i) => s(i * 2, 'Speaker A', x)), s(12, 'Speaker B', 'Yeah, that’s fine.'), s(14, 'Speaker C', 'Yes, of course.')];
    const r = decideConsent(segs, null);
    expect(r.decision).toBe('agreed');
    expect(r.speakersHeard).toBe(2);
  });

  it('a short human "No." is never mistaken for the announcement', () => {
    const segs = [badge, s(10, 'Speaker A', 'Yes.'), s(11, 'Speaker B', 'Yes.'), s(12, 'Speaker C', 'No.'), s(13, 'Speaker C', 'says no')];
    expect(decideConsent(segs, null).decision).toBe('declined');
  });

  it('only the first 30 s count', () => {
    const r = decideConsent([badge, s(10, 'Speaker A', 'Yes.'), s(45, 'Speaker B', 'Yes.')], null);
    expect(r.decision).toBe('unclear');
  });

  it('a refusal after a yes by the same speaker is declined', () => {
    expect(decideConsent([badge, s(10, 'Speaker A', 'Yes.'), s(12, 'Speaker B', 'Okay.'), s(20, 'Speaker B', 'Actually no.')], null).decision).toBe('declined');
  });

  it('agreed keeps per-speaker evidence and a real quote', () => {
    const r = decideConsent(POOL[0]!.segments, null);
    expect(r.evidence.map((e) => e.speaker).sort()).toEqual(['Speaker A', 'Speaker B']);
    expect(r.quote).toBe('Yeah, that’s fine.');
  });

  it('lexicon edge cases', () => {
    expect(isYes('No problem, go ahead.')).toBe(true);
    expect(isYes('I don’t mind.')).toBe(true);
    expect(isYes('Not fine.')).toBe(false);
    expect(isRefusal('I would rather you did not.')).toBe(true);
    expect(isRefusal('I know, yes.')).toBe(false);
  });
});

describe('FR7 model suggestions are checked, never trusted', () => {
  const two = [badge, s(10, 'Speaker A', 'Yes.'), s(12, 'Speaker B', 'Hmm, what is this for?')];
  const agreed = (speakers: ConsentSuggestion['speakers']): ConsentSuggestion => ({ decision: 'agreed', quote: 'Yes.', speakers });

  it('invented quote -> unclear', () => {
    const r = decideConsent(two, agreed([{ speaker: 'Speaker A', quote: 'Yes.', stance: 'yes' }, { speaker: 'Speaker B', quote: 'Yes, fine.', stance: 'yes' }]));
    expect(r.decision).toBe('unclear');
  });

  it('real quote that is not a yes -> unclear', () => {
    const r = decideConsent(two, agreed([{ speaker: 'Speaker A', quote: 'Yes.', stance: 'yes' }, { speaker: 'Speaker B', quote: 'what is this for', stance: 'yes' }]));
    expect(r.decision).toBe('unclear');
  });

  it("another speaker's yes cannot be borrowed", () => {
    const r = decideConsent(two, agreed([{ speaker: 'Speaker A', quote: 'Yes.', stance: 'yes' }, { speaker: 'Speaker B', quote: 'Yes.', stance: 'yes' }]));
    expect(r.decision).toBe('unclear');
  });

  it('model says agreed on one voice -> unclear', () => {
    const r = decideConsent([badge, s(10, 'Speaker A', 'Yes, go ahead.')], agreed([{ speaker: 'Speaker A', quote: 'Yes, go ahead.', stance: 'yes' }]));
    expect(r.decision).toBe('unclear');
  });

  it('model says agreed but someone said no -> declined', () => {
    const segs = [badge, s(10, 'Speaker A', 'Yes.'), s(12, 'Speaker B', 'No.')];
    expect(decideConsent(segs, agreed([{ speaker: 'Speaker A', quote: 'Yes.', stance: 'yes' }])).decision).toBe('declined');
  });

  it('model says unclear while code sees two yeses -> unclear (AND gate)', () => {
    const segs = POOL[0]!.segments;
    expect(decideConsent(segs, { decision: 'unclear', quote: '', speakers: [] }).decision).toBe('unclear');
  });

  it('model refusal with a real quote the lexicon missed -> declined', () => {
    const segs = [badge, s(10, 'Speaker A', 'Yes.'), s(12, 'Speaker B', 'Hmm, I am uneasy about that.')];
    expect(decideConsent(segs, { decision: 'declined', quote: 'I am uneasy about that', speakers: [] }).decision).toBe('declined');
  });
});

describe('two-person fast path', () => {
  const seg = (t: number, speaker: string, text: string) => ({ t, speaker, text, confidence: 0.9 });
  it('two voices saying yes are enough when the extra label is only a fragment', () => {
    const r = decideConsent([seg(11, 'Speaker A', 'Yes, go ahead.'), seg(12, 'Speaker B', 'Sure, fine by me.'), seg(13, 'Speaker C', 'Mm.')], null);
    expect(r.decision).toBe('agreed');
    expect(r.basis).toBe('two_voices');
  });
  it('a third person who really spoke still needs their own yes', () => {
    const r = decideConsent([seg(11, 'Speaker A', 'Yes, go ahead.'), seg(12, 'Speaker B', 'Sure.'), seg(14, 'Speaker C', 'Wait, what is this recording for exactly?')], null);
    expect(r.decision).not.toBe('agreed');
  });
  it('any no still wins', () => {
    const r = decideConsent([seg(11, 'Speaker A', 'Yes.'), seg(12, 'Speaker B', 'Yes.'), seg(13, 'Speaker C', 'No.')], null);
    expect(r.decision).toBe('declined');
  });
  it('one voice saying yes twice is still not two people', () => {
    expect(decideConsent([seg(11, 'Speaker A', 'Yes.'), seg(14, 'Speaker A', 'Yes, sure.')], null).decision).toBe('unclear');
  });
});

describe('announcement tail is not a refusal', () => {
  const seg = (t: number, speaker: string, text: string) => ({ t, speaker, text, confidence: 0.9 });
  it('"says no," from the end of the announcement, then two yeses, is agreed', () => {
    const r = decideConsent([seg(9, 'Speaker A', 'says no,'), seg(10, 'Speaker A', 'the recording is deleted.'), seg(12, 'Speaker B', 'Yes, sure.'), seg(13, 'Speaker C', 'Yes, go ahead.')], null);
    expect(r.decision).toBe('agreed');
  });
  it('a real "No." is still a refusal', () => {
    expect(decideConsent([seg(12, 'Speaker B', 'Yes.'), seg(13, 'Speaker C', 'No.')], null).decision).toBe('declined');
  });
});

describe('noise and small talk do not break consent (two-person focus)', () => {
  const seg = (t: number, speaker: string, text: string) => ({ t, speaker, text, confidence: 0.9 });
  it('conversation after both yeses is ignored, even with "no" and "not" in it', () => {
    const r = decideConsent(
      [seg(11, 'Speaker A', 'Yes, go ahead.'), seg(12, 'Speaker B', 'Sure.'), seg(14, 'Speaker B', "No, I can't wait to tell you about it. We're not raising yet."), seg(18, 'Speaker A', 'No way, that is great.')],
      null,
    );
    expect(r.decision).toBe('agreed');
  });
  it('yes and the start of the conversation in one segment still counts', () => {
    const r = decideConsent([seg(11, 'Speaker A', 'Yes.'), seg(12, 'Speaker B', "Yeah sure. So I don't know if you saw the keynote?")], null);
    expect(r.decision).toBe('agreed');
  });
  it('speech-to-text hallucinations on noise are not voices', () => {
    const r = decideConsent([seg(10, 'Speaker C', 'Thank you.'), seg(11, 'Speaker A', 'Yes.'), seg(12, 'Speaker B', 'Okay, sure.'), seg(13, 'Speaker D', '[crowd noise]'), seg(15, 'Speaker E', 'Thanks for watching!')], null);
    expect(r.decision).toBe('agreed');
    expect(r.speakersHeard).toBe(2);
  });
  it('a crowd voice talking about something else does not block agreement', () => {
    const r = decideConsent([seg(11, 'Speaker A', 'Yes.'), seg(12, 'Speaker C', 'There is no coffee left at the bar over there.'), seg(13, 'Speaker B', 'Yes, fine.')], null);
    expect(r.decision).toBe('agreed');
  });
  it('a take-back after agreement still deletes', () => {
    const r = decideConsent([seg(11, 'Speaker A', 'Yes.'), seg(12, 'Speaker B', 'Sure.'), seg(20, 'Speaker B', 'Actually, please do not record this.')], null);
    expect(r.decision).toBe('declined');
  });
  it('a late third person answering no still deletes', () => {
    const r = decideConsent([seg(11, 'Speaker A', 'Yes.'), seg(12, 'Speaker B', 'Sure.'), seg(20, 'Speaker C', 'No, not me.')], null);
    expect(r.decision).toBe('declined');
  });
  it('a hedged yes is not a yes', () => {
    expect(isYes("Yeah, I'm not sure.")).toBe(false);
    expect(isYes('Okay, wait.')).toBe(false);
    expect(decideConsent([seg(11, 'Speaker A', 'Yes.'), seg(12, 'Speaker B', 'Hmm, maybe.')], null).decision).toBe('unclear');
  });
  it('a doubt about the recording blocks agreement until that voice says yes', () => {
    const segs = [seg(11, 'Speaker A', 'Yes.'), seg(12, 'Speaker C', 'Wait, who is this for?'), seg(13, 'Speaker B', 'Yes.')];
    expect(decideConsent(segs, null).decision).toBe('unclear');
    expect(decideConsent([...segs, seg(16, 'Speaker C', 'Oh okay, yes.')], null).decision).toBe('agreed');
  });
  it('small talk negation before the answer is not a refusal', () => {
    const r = decideConsent([seg(9, 'Speaker B', "Oh I didn't know it records."), seg(11, 'Speaker B', 'Yeah, go ahead.'), seg(12, 'Speaker A', 'Yes.')], null);
    expect(r.decision).toBe('agreed');
  });
  it('model sees only the part before agreement', () => {
    const segs = [seg(11, 'Speaker A', 'Yes.'), seg(12, 'Speaker B', 'Sure.'), seg(20, 'Speaker A', 'No, the market is huge.')];
    expect(consentFocus(segs).map((x) => x.text)).toEqual(['Yes.', 'Sure.']);
  });
});
