/**
 * FR7 consent decision. The rule: "agreed" only when at least two speakers are heard
 * and every speaker heard says yes or an equivalent. Zero false "agreed" is the gate (C3).
 *
 * The language model only suggests. Code decides:
 *   - any refusal heard (lexicon, or a model "declined" whose quote is real) -> declined
 *   - fewer than two speakers -> unclear
 *   - every speaker needs their own yes: a quote found word for word in *their own* words,
 *     which also matches the yes lexicon -> otherwise unclear
 *   - with a model present, "agreed" also needs the model to say agreed (AND, never OR)
 * Doubt always resolves to unclear.
 */
import { ANNOUNCEMENT, REASONS } from '../lib/vocab.js';
import type { ConsentEvidence, Segment } from '../types.js';

export const CONSENT_WINDOW_SEC = 30;
/** A voice label with this many words or fewer is treated as a fragment, not a third person. */
export const FRAGMENT_WORDS = 3;

export type Decision = 'agreed' | 'declined' | 'unclear';

/** What a model may suggest. Validated against a schema before use (C1); anything else counts as no suggestion. */
export type ConsentSuggestion = {
  decision: Decision;
  quote: string;
  speakers: { speaker: string; quote: string; stance: 'yes' | 'no' | 'none' }[];
};

export type ConsentResult = {
  decision: Decision;
  reason: string | null;
  /** Words the decision relied on, verbatim from the first 30 s ("" when nobody answered). */
  quote: string;
  /** Per-speaker evidence. Only kept for agreed. */
  evidence: ConsentEvidence[];
  speakersHeard: number;
  /** Which rule fired. Logged as an event (no content). */
  basis: string;
};

/** Lower case, straight quotes, single spaces. Used for every "word for word" comparison. */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”″]/g, '"')
    .replace(/[…]/g, '...')
    .replace(/\s+/g, ' ')
    .trim();
}

const ANNOUNCEMENT_MARKERS = ['recorded for note taking', 'moroccan law', '09-08', 'if everyone agrees', 'please say yes', 'if anyone says no', 'recording is deleted'];

/** Words for matching: numbers unified ("zero nine zero eight", "09-08", "0908"), punctuation gone. */
const annWords = (s: string) =>
  norm(s)
    .replace(/\bzero nine zero eight\b|\b09[- ]?08\b/g, '0908')
    .replace(/[^a-z0-9' ]+/g, ' ')
    .split(' ')
    .filter(Boolean);
const ANN = annWords(ANNOUNCEMENT).join(' ');
/** The announcement lasts ~11 s and starts within 1 s (FR3). */
const ANNOUNCEMENT_END_SEC = 16;
/** "says no," left over from the announcement is 2 words: it must not read as a refusal. */
const MIN_FRAGMENT_WORDS = 2;

/**
 * The badge's own announcement is in the recording. It must never count as anyone's yes or no
 * ("If anyone says no" is in it). Real STT splits it into fragments and gives the badge a
 * human-looking label ("Speaker A"), so a segment is the announcement when it is, word for word,
 * a piece of at least 3 words of the announcement, early in the recording.
 * 3 words minimum: a human "No." or "Yes." must never disappear as part of "says no" / "say yes".
 */
export function isAnnouncement(seg: Segment): boolean {
  if (seg.speaker === 'Badge') return true;
  const n = norm(seg.text);
  if (ANNOUNCEMENT_MARKERS.filter((m) => n.includes(m)).length >= 2) return true;
  if (seg.t >= ANNOUNCEMENT_END_SEC) return false;
  const w = annWords(seg.text);
  return w.length >= MIN_FRAGMENT_WORDS && ` ${ANN} `.includes(` ${w.join(' ')} `);
}

const hasWords = (s: string) => /[a-z]{2,}/i.test(s.replace(/\[[^\]]*\]/g, ''));

/** Phrases that contain "no"/"don't" but mean yes. Removed before the refusal check. */
const SAFE = [/\bno problem\b/g, /\bno worries\b/g, /\bnot a problem\b/g, /\bno issues?\b/g, /\b(i )?(don'?t|do not) mind\b/g, /\bwhy not\b/g];

const REFUSAL =
  // Deliberately broad: any negation reads as a possible refusal. A wrong "declined" only loses a recording.
  /\b(no|nope|nah|not|never|don'?t|do not|didn'?t|won'?t|can'?t|cannot|wouldn'?t|shouldn'?t|rather|prefer|stop|delete|refuse|without recording|turn it off|switch it off|wait)\b/;

const YES =
  /\b(yes|yeah|yea|yep|yup|sure|of course|fine|ok|okay|alright|all right|go ahead|go for it|no problem|no worries|absolutely|agreed|i agree|please do|sounds good|happy to|by all means|(i )?(don'?t|do not) mind|why not|certainly|definitely)\b/;

export function isRefusal(text: string): boolean {
  let n = norm(text);
  for (const s of SAFE) n = n.replace(s, ' ');
  return REFUSAL.test(n);
}

export function isYes(text: string): boolean {
  return YES.test(norm(text)) && !isRefusal(text);
}

/** Human speech in the consent window: announcement and noise removed. */
export function consentWindow(segments: Segment[]): Segment[] {
  return segments.filter((s) => s.t < CONSENT_WINDOW_SEC && !isAnnouncement(s) && hasWords(s.text));
}

function containsQuote(haystack: string, quote: string): boolean {
  const q = norm(quote);
  return q.length >= 2 && norm(haystack).includes(q);
}

function result(decision: Decision, quote: string, speakersHeard: number, basis: string, evidence: ConsentEvidence[] = []): ConsentResult {
  const reason = decision === 'declined' ? REASONS.declined : decision === 'unclear' ? REASONS.unclear : null;
  return { decision, reason, quote, evidence: decision === 'agreed' ? evidence : [], speakersHeard, basis };
}

export function decideConsent(segments: Segment[], suggestion: ConsentSuggestion | null): ConsentResult {
  const heard = consentWindow(segments);
  const speakers = [...new Set(heard.map((s) => s.speaker))];
  const allText = heard.map((s) => s.text).join('\n');

  // 1. Any refusal by anyone, at any point in the window, overrides every yes.
  const refusal = heard.find((s) => isRefusal(s.text));
  if (refusal) return result('declined', refusal.text, speakers.length, 'refusal_lexicon');
  if (suggestion?.decision === 'declined' && containsQuote(allText, suggestion.quote)) {
    return result('declined', suggestion.quote, speakers.length, 'model_refusal');
  }

  // 2. Silence, noise or a single voice is never agreement.
  if (speakers.length < 2) return result('unclear', heard[0]?.text ?? '', speakers.length, speakers.length === 0 ? 'no_speech' : 'one_voice');

  // 3. Two people is the normal case: two different voices, each with their own verifiable yes.
  //    Any other voice label must be a fragment (<= 3 words: usually one person split in two by the
  //    speaker detector, or a passer-by); a third person who actually spoke still needs their own yes.
  const evidence: ConsentEvidence[] = [];
  const missing: { sp: string; first: string; words: number }[] = [];
  for (const sp of speakers) {
    const own = heard.filter((s) => s.speaker === sp);
    const ownText = own.map((s) => s.text).join('\n');
    let quote: string | undefined;
    if (suggestion) {
      const cited = suggestion.speakers.find((x) => x.speaker === sp && x.stance === 'yes');
      if (cited && containsQuote(ownText, cited.quote) && isYes(cited.quote)) quote = cited.quote;
    } else {
      quote = own.find((s) => isYes(s.text))?.text;
    }
    if (quote) evidence.push({ speaker: sp, quote, saidYes: true });
    else missing.push({ sp, first: own[0]!.text, words: ownText.split(/\s+/).filter(Boolean).length });
  }
  const fragmentsOnly = missing.every((m) => m.words <= FRAGMENT_WORDS);
  if (evidence.length < 2 || !fragmentsOnly) {
    const m = missing.find((x) => x.words > FRAGMENT_WORDS) ?? missing[0];
    return result('unclear', m?.first ?? heard[0]!.text, speakers.length, suggestion ? 'model_missing_yes' : 'missing_yes');
  }

  // 4. With a model, agreed needs both the model and the code. The model may answer "unclear" only
  //    because of a fragment label; it still had to confirm each yes above, so that case counts.
  if (suggestion && suggestion.decision !== 'agreed' && missing.length === 0) return result('unclear', suggestion.quote, speakers.length, 'model_not_agreed');

  // Agreement quote: the first yes heard in time order (usually the other person).
  const firstYes = heard.find((s) => evidence.some((e) => e.speaker === s.speaker && containsQuote(s.text, e.quote)));
  const agreementQuote = evidence.find((e) => e.speaker === firstYes?.speaker)?.quote ?? evidence[0]!.quote;
  const basis = missing.length ? 'two_voices' : suggestion ? 'model_and_code' : 'code';
  return result('agreed', agreementQuote, speakers.length, basis, evidence);
}

/** One voice in the live preview (phone recording only). */
export type LiveVoice = { speaker: string; stance: 'yes' | 'no' | 'none'; quote: string; t: number };

/**
 * Live preview while the phone records: who has been heard so far and what each said.
 * Display only. The decision that counts is decideConsent on the finished upload.
 */
export function liveConsent(segments: Segment[]): { voices: LiveVoice[]; decision: Decision; reason: string | null; basis: string } {
  const heard = consentWindow(segments);
  const order = [...new Set(heard.map((s) => s.speaker))];
  const voices = order.map((sp): LiveVoice => {
    const own = heard.filter((s) => s.speaker === sp);
    const no = own.find((s) => isRefusal(s.text));
    if (no) return { speaker: sp, stance: 'no', quote: no.text, t: no.t };
    const yes = own.find((s) => isYes(s.text));
    if (yes) return { speaker: sp, stance: 'yes', quote: yes.text, t: yes.t };
    const last = own[own.length - 1]!;
    return { speaker: sp, stance: 'none', quote: last.text, t: last.t };
  });
  const r = decideConsent(segments, null);
  return { voices, decision: r.decision, reason: r.reason, basis: r.basis };
}

/** Fast preview from plain text (no speakers): the first refusal, else the first yes, heard so far. */
export function quickConsent(text: string): { said: 'yes' | 'no' | 'none'; quote: string; yesCount: number } {
  const parts = text
    .split(/(?<=[.!?])\s+/)
    .map((p) => p.trim())
    .filter((p) => p && !isAnnouncement({ t: 0, speaker: 'Speaker A', text: p, confidence: null }));
  const no = parts.find((p) => isRefusal(p));
  if (no) return { said: 'no', quote: no, yesCount: 0 };
  const yes = parts.filter((p) => isYes(p));
  return yes.length ? { said: 'yes', quote: yes.join(' '), yesCount: yes.length } : { said: 'none', quote: '', yesCount: 0 };
}
