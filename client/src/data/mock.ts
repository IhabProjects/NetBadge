import { REASONS } from './consent';
import type { Agreed, Conversation, NotRecorded } from './types';

// The badge announcement (FR3), verbatim from the SRD.
export const ANNOUNCEMENT =
  'This conversation is being recorded for note taking, following Moroccan Law 09-08. If everyone agrees, please say yes. If anyone says no, the recording is deleted.';

const today = (h: number, m: number, daysAgo = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(h, m, 0, 0);
  return d.getTime();
};

const fintech: Agreed = {
  id: 'c-1842',
  startedAt: today(18, 42),
  decision: 'agreed',
  title: 'Fintech founder, Casablanca',
  durationSec: 372,
  consent: [
    { speaker: 'Speaker B', quote: 'Yeah, that’s fine.', saidYes: true },
    { speaker: 'Speaker A', quote: 'Yes, of course.', saidYes: true },
  ],
  agreementQuote: 'Yeah, that’s fine.',
  tags: ['Fintech', 'Payments', 'Find customers', 'Go-to-market'],
  summary: {
    kind: 'points',
    who: [{ text: 'Founder of a payments startup based in Casablanca.', t: 41 }],
    discussed: [
      { text: 'Merchant onboarding is their main bottleneck.', t: 134 },
      { text: 'Pilot with two retailers planned for next month.', t: 220 },
    ],
    followUp: [{ text: 'Send the incubator application link.', t: 302 }],
  },
  transcript: [
    { t: 0, speaker: 'Badge', text: 'This conversation is being recorded for note taking, following Moroccan Law 09-08. If everyone agrees, please say yes. If anyone says no, the recording is deleted.', confidence: 0.98 },
    { t: 12, speaker: 'Speaker B', text: 'Yeah, that’s fine.', confidence: 0.96 },
    { t: 14, speaker: 'Speaker A', text: 'Yes, of course.', confidence: 0.97 },
    { t: 41, speaker: 'Speaker B', text: 'So I run a small payments startup, we are based in Casablanca.', confidence: 0.93 },
    { t: 88, speaker: 'Speaker A', text: 'What is the hardest part right now?', confidence: 0.95 },
    { t: 134, speaker: 'Speaker B', text: 'Honestly, onboarding merchants. Every shop wants a visit before they sign.', confidence: 0.91 },
    { t: 180, speaker: 'Speaker A', text: 'Have you tried working through the trade associations?', confidence: 0.62 },
    { t: 220, speaker: 'Speaker B', text: 'We start a pilot with two retailers next month, depending on approvals.', confidence: 0.54 },
    { t: 268, speaker: 'Speaker A', text: 'That sounds promising. Are you applying to any programmes?', confidence: 0.94 },
    { t: 302, speaker: 'Speaker B', text: 'Yes, if you can send me the incubator application link, that would help.', confidence: 0.92 },
    { t: 340, speaker: 'Speaker A', text: 'I will send it tonight.', confidence: 0.97 },
  ],
};

const notRecorded: NotRecorded = {
  id: 'c-1820',
  startedAt: today(18, 20),
  decision: 'unclear',
  reason: REASONS.unclear,
};

const agritech: Agreed = {
  id: 'c-1755',
  startedAt: today(17, 55),
  decision: 'agreed',
  title: 'Agritech pilot, Meknes',
  durationSec: 245,
  consent: [
    { speaker: 'Speaker B', quote: 'Sure, go ahead.', saidYes: true },
    { speaker: 'Speaker A', quote: 'Yes.', saidYes: true },
  ],
  agreementQuote: 'Sure, go ahead.',
  tags: ['Agritech', 'Hardware', 'Find a co-founder'],
  summary: {
    kind: 'points',
    who: [{ text: 'Runs an irrigation sensor pilot near Meknes.', t: 30 }],
    discussed: [{ text: 'Looking for a hardware co-founder.', t: 95 }],
    followUp: [{ text: 'Intro to the maker space at the incubator.', t: 190 }],
  },
  transcript: [
    { t: 0, speaker: 'Badge', text: 'This conversation is being recorded for note taking, following Moroccan Law 09-08. If everyone agrees, please say yes. If anyone says no, the recording is deleted.', confidence: 0.98 },
    { t: 10, speaker: 'Speaker B', text: 'Sure, go ahead.', confidence: 0.95 },
    { t: 12, speaker: 'Speaker A', text: 'Yes.', confidence: 0.97 },
    { t: 30, speaker: 'Speaker B', text: 'We run an irrigation sensor pilot on three farms near Meknes.', confidence: 0.9 },
    { t: 95, speaker: 'Speaker B', text: 'The missing piece is a hardware co-founder.', confidence: 0.88 },
    { t: 190, speaker: 'Speaker A', text: 'I can introduce you to the maker space at the incubator.', confidence: 0.93 },
  ],
};

const investor: Agreed = {
  id: 'c-1730',
  startedAt: today(17, 30, 1),
  decision: 'agreed',
  title: 'Short chat, name not given',
  durationSec: 48,
  consent: [
    { speaker: 'Speaker B', quote: 'Yes, no problem.', saidYes: true },
    { speaker: 'Speaker A', quote: 'Yes.', saidYes: true },
  ],
  agreementQuote: 'Yes, no problem.',
  tags: [],
  summary: { kind: 'insufficient' },
  transcript: [
    { t: 0, speaker: 'Badge', text: 'This conversation is being recorded for note taking, following Moroccan Law 09-08. If everyone agrees, please say yes. If anyone says no, the recording is deleted.', confidence: 0.98 },
    { t: 11, speaker: 'Speaker B', text: 'Yes, no problem.', confidence: 0.94 },
    { t: 13, speaker: 'Speaker A', text: 'Yes.', confidence: 0.96 },
    { t: 30, speaker: 'Speaker B', text: 'Sorry, I have to run, let’s talk later.', confidence: 0.7 },
  ],
};

export const seed: Conversation[] = [fintech, notRecorded, agritech, investor];

/**
 * Demo outcomes for a new recording, cycling through the SRD evaluation cases:
 * 1 Typical (agreed), 2 Edge (yes then no -> declined), 3 Don't know (one voice -> unclear).
 */
export function demoOutcome(n: number, startedAt: number, durationSec: number): Conversation {
  const id = `c-${startedAt}`;
  switch (n % 3) {
    case 0:
      return {
        ...fintech,
        id,
        startedAt,
        durationSec,
        title: 'New conversation',
        tags: [],
        summary: { kind: 'insufficient' },
        transcript: fintech.transcript.slice(0, 3),
      };
    case 1:
      return { id, startedAt, decision: 'declined', reason: REASONS.declined };
    default:
      return { id, startedAt, decision: 'unclear', reason: REASONS.unclear };
  }
}
