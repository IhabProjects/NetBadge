import { describe, expect, it } from 'vitest';

import { ground, MAX_WORDS, rulesDraft, tooThin } from '../src/pipeline/summary.js';
import { summaryCases } from '../evals/lib/data.js';

const transcript = summaryCases().find((c) => c.id === 's1')!.segments;

describe('FR15-17 grounding', () => {
  it('keeps real quotes, links them to the segment time, drops invented ones', () => {
    const g = ground(transcript, {
      insufficient: false,
      title: 'Fintech founder, Casablanca',
      who: [{ text: 'Runs a payments startup.', quote: 'I run a small payments startup' }],
      discussed: [
        { text: 'Merchant onboarding is hard.', quote: 'onboarding merchants' },
        { text: 'They raised 2M.', quote: 'we raised two million' },
      ],
      followUp: [{ text: 'Send the incubator link.', quote: 'send me the incubator application link' }],
      tags: ['Fintech', 'Payments', 'Crypto'],
    });
    expect(g.dropped).toBe(1);
    expect(g.tags).toEqual(['Fintech', 'Payments']);
    expect(g.summary.kind).toBe('points');
    if (g.summary.kind !== 'points') return;
    expect(g.summary.who[0]!.t).toBe(41);
    expect(g.summary.discussed.map((p) => p.t)).toEqual([134]);
    expect(g.summary.followUp[0]!.t).toBe(302);
  });

  it('the announcement cannot ground a point', () => {
    const g = ground(transcript, { insufficient: false, title: 'x', who: [], discussed: [{ text: 'Recorded.', quote: 'being recorded for note taking' }], followUp: [], tags: [] });
    expect(g.summary.kind).toBe('insufficient');
  });

  it('caps at 120 words', () => {
    const long = 'word '.repeat(50).trim();
    const pt = { text: long, quote: 'onboarding merchants' };
    const g = ground(transcript, { insufficient: false, title: 't', who: [pt], discussed: [pt, pt, pt], followUp: [pt], tags: [] });
    if (g.summary.kind !== 'points') throw new Error('expected points');
    const n = [...g.summary.who, ...g.summary.discussed, ...g.summary.followUp].reduce((a, p) => a + p.text.split(' ').length, 0);
    expect(n).toBeLessThanOrEqual(MAX_WORDS);
  });

  it('FR16: thin transcript -> insufficient', () => {
    const thin = transcript.slice(0, 4);
    expect(tooThin(thin)).toBe(true);
    expect(ground(thin, rulesDraft(thin)).summary).toEqual({ kind: 'insufficient' });
  });

  it('rules draft is fully grounded', () => {
    const g = ground(transcript, rulesDraft(transcript));
    expect(g.dropped).toBe(0);
    expect(g.summary.kind).toBe('points');
    expect(g.tags).toContain('Payments');
  });
});

describe('eval pool sanity', () => {
  it('thin cases are insufficient, full cases are not (rules)', () => {
    for (const c of summaryCases()) expect(ground(c.segments, rulesDraft(c.segments)).summary.kind === 'insufficient').toBe(c.expectInsufficient);
  });
});
