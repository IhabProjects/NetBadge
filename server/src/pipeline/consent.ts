/**
 * FR7 consent decision, built for the normal case: a two-person conversation.
 * "agreed" as soon as two different voices have each said their own clear yes (and nobody is left
 * doubting). Zero false "agreed" is the gate (C3).
 *
 * The language model only suggests. Code decides:
 *   - a refusal heard while people answer (a plain "no" or "don't record me"), or a real take-back
 *     later in the window -> declined. Ordinary negations in small talk or noise are not refusals.
 *   - fewer than two voices -> unclear
 *   - each yes must be that voice's own; with a model, the model must cite a real yes for that voice
 *     (word for word in their own words, matching the yes lexicon) -> otherwise unclear
 *   - noise and speech-to-text hallucinations ("Thank you.", "[music]") are not voices
 * Doubt always resolves to unclear.
 */
import { ANNOUNCEMENT, REASONS } from '../lib/vocab.js';
import type { ConsentEvidence, Segment } from '../types.js';

export const CONSENT_WINDOW_SEC = 30;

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

/**
 * Speech-to-text invents these on noise, music or silence. They are never anyone's answer, and
 * counting them as a voice made noisy rooms look like a third person.
 */
const HALLUCINATION = /^(thank you( (so much|very much))?|thanks( for watching)?|thanks for watching!?|you|bye( bye)?|okay bye|please subscribe.*|subtitles? (by|from).*|transcribed by.*|amara\.org.*|www\..*|\.+|♪.*)$/;
const isNoise = (text: string) => {
  const n = norm(text).replace(/[.,!?;:"]+/g, ' ').replace(/\s+/g, ' ').trim();
  return !n || HALLUCINATION.test(n) || /^\[[^\]]*\]$/.test(norm(text));
};

/** Phrases that contain "no"/"not"/"don't" but mean yes. Removed before any refusal or hedge check. */
const SAFE = [/\bno problem\b/g, /\bno worries\b/g, /\bnot a problem\b/g, /\bno issues?\b/g, /\b(i )?(don'?t|do not) mind\b/g, /\bwhy not\b/g, /\bno objection\b/g, /\bnot at all\b/g];
const unsafe = (text: string) => {
  let n = norm(text);
  for (const s of SAFE) n = n.replace(s, ' ');
  return n;
};

/** A plain answer "no": "No.", "Nope", "Nah, not today", "No thanks". */
const BARE_NO = /\b(no|nope|nah)\b/;
const STARTS_NO = /^[^a-z]*(no|nope|nah)\b/;

/**
 * Refusals that mean "do not record me" wherever they appear in a sentence.
 * Deliberately specific: "not", "can't", "wait" in ordinary talk ("I can't wait to hear about it")
 * used to read as a refusal and threw away good recordings on any noise or small talk.
 */
const RECORDING_NO =
  /\b((please )?(don'?t|do not|not) (record|be recorded|want (to be |this |it |that )?record\w*)|not (be )?recorded|no recording|without (a |the )?recording|stop (it|that|this|recording|the recording)|(turn|switch|shut) (it|that|this) off|delete (it|that|this|the recording)|i (don'?t|do not|didn'?t) (agree|consent)|i refuse|(i'?d|i would) rather (not|you did(n'?t| not))|rather not|prefer (not|you did(n'?t| not)|if you did(n'?t| not))|not comfortable|uncomfortable|(don'?t|do not) want (this|it|that|you to)|changed? my mind|on second thought)\b/;

/** Answer-shaped refusals: count while people answer the question, not in later small talk. */
const ANSWER_NO = /\b(not (ok|okay|fine|now|today|happy|really)|absolutely not|of course not|no way|actually,? no)\b/;
/** A short take-back after agreement: "Actually no.", "Wait, no." (not "Actually no, it was March"). */
const TAKE_BACK = /\b(actually|wait|hmm|um|uh),? no\b/;

/** Words that make a sentence not a clear yes (they never make it a no on their own). */
const HEDGE = /\b(not|never|wait|hold on|hang on|maybe|unless|i guess|not sure)\b|n'?t\b/;

/** A doubt about the recording itself: blocks agreement until that voice says yes. */
const DOUBT = /\b(wait|hold on|hang on|not sure|what is this|what'?s this|what for|why (are|is|do)|who(?: is|'?s) (it|this) for|record\w*\?)/;

const YES =
  /\b(yes|yeah|yea|yep|yup|sure|of course|fine|ok|okay|alright|all right|go ahead|go for it|no problem|no worries|absolutely|agreed|i agree|please do|sounds good|happy to|by all means|(i )?(don'?t|do not) mind|why not|certainly|definitely|no objection|that'?s good|good with me|fine (by|with) me)\b/;

/** Any refusal heard from someone answering the question: a plain "no" or a recording refusal. */
export function isRefusal(text: string): boolean {
  const n = unsafe(text);
  return BARE_NO.test(n) || RECORDING_NO.test(n) || ANSWER_NO.test(n);
}

/** A clear yes: a yes word and nothing that weakens it. */
export function isYes(text: string): boolean {
  const n = unsafe(text);
  return YES.test(norm(text)) && !BARE_NO.test(n) && !RECORDING_NO.test(n) && !ANSWER_NO.test(n) && !HEDGE.test(n);
}

/** Human speech in the consent window: announcement, STT hallucinations and noise removed. */
export function consentWindow(segments: Segment[]): Segment[] {
  return segments
    .filter((s) => s.t < CONSENT_WINDOW_SEC && !isAnnouncement(s) && hasWords(s.text) && !isNoise(s.text))
    .map((s, i) => ({ s, i }))
    .sort((a, b) => a.s.t - b.s.t || a.i - b.i)
    .map((x) => x.s);
}

/** Sentences: STT often puts "Yes. So anyway, I don't think..." in one segment. Each is read on its own. */
const sentences = (text: string) =>
  text
    .split(/(?<=[.!?…])\s+|(?<=…)/)
    .map((x) => x.trim())
    .filter((x) => hasWords(x));
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

function containsQuote(haystack: string, quote: string): boolean {
  const q = norm(quote);
  return q.length >= 2 && norm(haystack).includes(q);
}

function result(decision: Decision, quote: string, speakersHeard: number, basis: string, evidence: ConsentEvidence[] = []): ConsentResult {
  const reason = decision === 'declined' ? REASONS.declined : decision === 'unclear' ? REASONS.unclear : null;
  return { decision, reason, quote, evidence: decision === 'agreed' ? evidence : [], speakersHeard, basis };
}

type Voice = { speaker: string; yes?: { quote: string; t: number }; no?: { quote: string; t: number }; doubt?: { quote: string; t: number }; last: { quote: string; t: number } };

/**
 * Reads the window once, in time order, sentence by sentence, the way a person would:
 *
 * Before two voices have said yes, every voice is answering the question:
 *   - a plain "no" (starting the sentence, a short answer, or after their own yes) or a recording
 *     refusal -> declined. A "no" inside a long unrelated sentence is not an answer.
 *   - a clear yes -> that voice agreed (with a model: only if the model cites a real yes for that voice).
 *   - a doubt about the recording ("wait, what is this for?") -> that voice must still say yes.
 * Once two different voices have each said yes (and no doubt is open), consent is reached: the
 * two-person conversation has started and ordinary talk ("No, the market is...") no longer counts.
 * Only a real take-back still counts: a recording refusal by anyone, or a plain "no" / doubt from a
 * voice that had not spoken yet (a third person answering late).
 */
function analyse(segments: Segment[], suggestion: ConsentSuggestion | null) {
  const heard = consentWindow(segments);
  const voices = new Map<string, Voice>();
  const yesVoices: string[] = [];
  let agreedAt: { t: number; idx: number } | null = null;
  let declined: { quote: string; basis: string } | null = null;
  let seen = 0;
  const preText: string[] = [];

  const modelYes = (sp: string, sentence: string, ownText: string) => {
    if (!suggestion) return true;
    const cited = suggestion.speakers.find((x) => x.speaker === sp && x.stance === 'yes');
    return !!cited && containsQuote(ownText, cited.quote) && isYes(cited.quote) && (containsQuote(sentence, cited.quote) || containsQuote(cited.quote, sentence) || isYes(sentence));
  };

  for (const seg of heard) {
    const v = voices.get(seg.speaker) ?? { speaker: seg.speaker, last: { quote: seg.text, t: seg.t } };
    voices.set(seg.speaker, v);
    v.last = { quote: seg.text, t: seg.t };
    const ownText = heard.filter((x) => x.speaker === seg.speaker).map((x) => x.text).join('\n');
    for (const sentence of sentences(seg.text)) {
      seen += 1;
      const n = unsafe(sentence);
      const plainNo = STARTS_NO.test(n) || (BARE_NO.test(n) && (words(sentence) <= 6 || !!v.yes));
      const recNo = RECORDING_NO.test(n);
      const answerNo = ANSWER_NO.test(n);
      if (!agreedAt) {
        preText.push(sentence);
        if (plainNo || recNo || answerNo) {
          v.no = { quote: sentence, t: seg.t };
          declined = { quote: sentence, basis: 'refusal_lexicon' };
          break;
        }
        if (isYes(sentence) && modelYes(seg.speaker, sentence, ownText)) {
          if (!v.yes) {
            v.yes = { quote: sentence, t: seg.t };
            yesVoices.push(seg.speaker);
          }
          v.doubt = undefined;
        } else if (DOUBT.test(n) && !v.yes) {
          v.doubt = { quote: sentence, t: seg.t };
        }
        const open = [...voices.values()].some((x) => x.doubt && !x.yes);
        if (yesVoices.length >= 2 && !open) agreedAt = { t: seg.t, idx: seen };
      } else {
        // After agreement: only a real take-back, or a late third voice answering no / doubting.
        const takeBack = !!v.yes && TAKE_BACK.test(n) && words(sentence) <= 4;
        if (recNo || takeBack || (!v.yes && (STARTS_NO.test(n) || answerNo) && words(sentence) <= 8)) {
          v.no = { quote: sentence, t: seg.t };
          declined = { quote: sentence, basis: 'take_back' };
          break;
        }
        if (!v.yes && isYes(sentence) && modelYes(seg.speaker, sentence, ownText)) v.yes = { quote: sentence, t: seg.t };
        else if (!v.yes && DOUBT.test(n)) v.doubt = { quote: sentence, t: seg.t };
      }
    }
    if (declined) break;
  }
  return { heard, voices: [...voices.values()], yesVoices, agreedAt, declined, preText: preText.join('\n') };
}

export function decideConsent(segments: Segment[], suggestion: ConsentSuggestion | null): ConsentResult {
  const a = analyse(segments, suggestion);
  const n = new Set(a.heard.map((s) => s.speaker)).size;

  // 1. A refusal heard while people were answering (or a real take-back) overrides every yes.
  if (a.declined) return result('declined', a.declined.quote, n, a.declined.basis);
  // The model may catch a refusal the lexicon missed, but only in what was said while answering.
  if (suggestion?.decision === 'declined' && containsQuote(a.agreedAt ? a.preText : a.heard.map((s) => s.text).join('\n'), suggestion.quote)) {
    return result('declined', suggestion.quote, n, 'model_refusal');
  }

  // 2. Silence, noise or a single voice is never agreement.
  if (n < 2) return result('unclear', a.heard[0]?.text ?? '', n, n === 0 ? 'no_speech' : 'one_voice');

  // 3. Two different voices, each with their own verifiable yes, and nobody left doubting.
  const doubting = a.voices.find((v) => v.doubt && !v.yes);
  if (!a.agreedAt || doubting) {
    const m = doubting ?? a.voices.find((v) => !v.yes) ?? a.voices[0]!;
    return result('unclear', m.doubt?.quote ?? m.last.quote, n, doubting ? 'doubt' : suggestion ? 'model_missing_yes' : 'missing_yes');
  }

  const evidence: ConsentEvidence[] = a.voices.filter((v) => v.yes).map((v) => ({ speaker: v.speaker, quote: v.yes!.quote, saidYes: true }));
  // Agreement quote: the first yes heard in time order (usually the other person).
  const agreementQuote = a.voices.find((v) => v.speaker === a.yesVoices[0])!.yes!.quote;
  const basis = evidence.length < n ? 'two_voices' : suggestion ? 'model_and_code' : 'code';
  return result('agreed', agreementQuote, n, basis, evidence);
}

/**
 * What the model should read: the window up to the moment two voices agreed (plus nothing after).
 * Later conversation is not about consent and only confuses it. The code still checks the rest.
 */
export function consentFocus(segments: Segment[]): Segment[] {
  const a = analyse(segments, null);
  if (!a.agreedAt) return a.heard;
  return a.heard.filter((s) => s.t <= a.agreedAt!.t);
}

/** One voice in the live preview (phone recording only). */
export type LiveVoice = { speaker: string; stance: 'yes' | 'no' | 'none'; quote: string; t: number };

/**
 * Live preview while the phone records: who has been heard so far and what each said.
 * Display only. The decision that counts is decideConsent on the finished upload.
 */
export function liveConsent(segments: Segment[]): { voices: LiveVoice[]; decision: Decision; reason: string | null; basis: string } {
  const a = analyse(segments, null);
  const voices = a.voices.map((v): LiveVoice => {
    if (v.no) return { speaker: v.speaker, stance: 'no', quote: v.no.quote, t: v.no.t };
    if (v.yes) return { speaker: v.speaker, stance: 'yes', quote: v.yes.quote, t: v.yes.t };
    return { speaker: v.speaker, stance: 'none', quote: v.last.quote, t: v.last.t };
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
  // Plain text has no voices: only an answer-shaped "no" or a recording refusal is shown (still unconfirmed).
  const no = parts.find((p) => !isNoise(p) && (STARTS_NO.test(unsafe(p)) || RECORDING_NO.test(unsafe(p)) || ANSWER_NO.test(unsafe(p)) || (BARE_NO.test(unsafe(p)) && words(p) <= 4)));
  if (no) return { said: 'no', quote: no, yesCount: 0 };
  const yes = parts.filter((p) => !isNoise(p) && isYes(p));
  return yes.length ? { said: 'yes', quote: yes.join(' '), yesCount: yes.length } : { said: 'none', quote: '', yesCount: 0 };
}
