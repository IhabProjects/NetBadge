/**
 * FR15-17, NFR5-6. A model (or the rules fallback) drafts points; each point must cite a quote.
 * Code then keeps only points whose quote is found word for word in the transcript, links each to
 * that segment's timestamp, caps the summary at 120 words, and filters tags to the shared vocabulary.
 */
import { TAGS } from '../lib/vocab.js';
import type { Point, Segment, Summary } from '../types.js';
import { isAnnouncement, norm } from './consent.js';

export const MAX_WORDS = 120;
const MIN_WORDS = 40;
const MIN_SEGMENTS = 3;

export type DraftPoint = { text: string; quote: string };
export type SummaryDraft = {
  insufficient: boolean;
  title: string;
  who: DraftPoint[];
  discussed: DraftPoint[];
  followUp: DraftPoint[];
  tags: string[];
};

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Speech that can be summarised: not the announcement, not noise. */
export const usable = (transcript: Segment[]) => transcript.filter((s) => !isAnnouncement(s) && /[a-z]{2,}/i.test(s.text));

/** FR16: too little to summarise. Decided by code before any model call. */
export function tooThin(transcript: Segment[]): boolean {
  const u = usable(transcript);
  return u.length < MIN_SEGMENTS || words(u.map((s) => s.text).join(' ')) < MIN_WORDS;
}

/** FR17: find the segment a quote comes from. */
export function locate(transcript: Segment[], quote: string): Segment | undefined {
  const q = norm(quote);
  if (q.length < 3) return undefined;
  return usable(transcript).find((s) => norm(s.text).includes(q));
}

export function ground(transcript: Segment[], draft: SummaryDraft): { summary: Summary; title: string; tags: string[]; dropped: number } {
  const tags = [...new Set(draft.tags.filter((t) => TAGS.includes(t)))];
  const title = draft.title.trim().slice(0, 60) || 'Conversation';
  if (draft.insufficient || tooThin(transcript)) return { summary: { kind: 'insufficient' }, title, tags, dropped: 0 };

  let dropped = 0;
  const keep = (ps: DraftPoint[]): Point[] =>
    ps.flatMap((p) => {
      const seg = locate(transcript, p.quote);
      if (!seg || !p.text.trim()) {
        dropped++;
        return [];
      }
      return [{ text: p.text.trim(), t: seg.t }];
    });

  const parts = { who: keep(draft.who).slice(0, 1), discussed: keep(draft.discussed).slice(0, 3), followUp: keep(draft.followUp).slice(0, 3) };

  // NFR6: at most 120 words. Trim from the end: discussed first, then follow-ups, never the last point standing.
  const total = () => [...parts.who, ...parts.discussed, ...parts.followUp].reduce((n, p) => n + words(p.text), 0);
  while (total() > MAX_WORDS) {
    if (parts.discussed.length > 1) parts.discussed.pop();
    else if (parts.followUp.length > 1) parts.followUp.pop();
    else if (parts.who.length > 0 && parts.discussed.length + parts.followUp.length > 0) parts.who.pop();
    else break;
  }

  if (parts.who.length + parts.discussed.length + parts.followUp.length === 0) return { summary: { kind: 'insufficient' }, title, tags, dropped };
  return { summary: { kind: 'points', ...parts }, title, tags, dropped };
}

// ---------- Rules fallback (no model): extractive, so every point is a transcript sentence. ----------

const firstSentence = (s: string) => (s.match(/^[^.!?]+[.!?]?/)?.[0] ?? s).trim();

const TAG_HINTS: [RegExp, string][] = [
  [/\bfintech|bank|payments?\b/i, 'Fintech'],
  [/\bpayments?|merchants?|checkout\b/i, 'Payments'],
  [/\bagri|farm|crop|harvest\b/i, 'Agritech'],
  [/\bhealth|clinic|patient|hospital\b/i, 'Healthtech'],
  [/\bschool|student|education|edtech\b/i, 'Edtech'],
  [/\be-?commerce|online shop|marketplace\b/i, 'E-commerce'],
  [/\bsaas|subscription software\b/i, 'SaaS'],
  [/\blogistic|shipping|delivery|freight\b/i, 'Logistics'],
  [/\bsolar|energy|climate|clean\s?tech\b/i, 'Cleantech'],
  [/\btouris|hotel|travel\b/i, 'Tourism'],
  [/\bmedia|content|podcast\b/i, 'Media'],
  [/\bfactory|manufactur/i, 'Manufacturing'],
  [/\binvestor|raise|raising|seed round|funding|fundrais/i, 'Fundraising'],
  [/\binvestors?\b/i, 'Meet investors'],
  [/\bco-?founder\b/i, 'Find a co-founder'],
  [/\bcustomers?|clients?|pilot\b/i, 'Find customers'],
  [/\bpartner/i, 'Find partners'],
  [/\bhire|hiring|recruit/i, 'Hiring'],
  [/\bmentor/i, 'Find a mentor'],
  [/\bgo-to-market|sales channel|distribution|onboarding merchants\b/i, 'Go-to-market'],
  [/\bprice|pricing\b/i, 'Pricing'],
  [/\bregulat|licen[cs]e|approval/i, 'Regulation'],
  [/\bexport/i, 'Export'],
  [/\bhardware|device|sensor\b/i, 'Hardware'],
  [/\b(ai|machine learning|model)\b/i, 'AI'],
  [/\bproduct\b/i, 'Product'],
];

export function rulesDraft(transcript: Segment[]): SummaryDraft {
  const u = usable(transcript).filter((s) => s.t >= 30 || !/^(yes|yeah|sure|ok)/i.test(s.text));
  const used = new Set<Segment>();
  const pick = (re: RegExp, n: number) =>
    u
      .filter((s) => !used.has(s) && re.test(s.text))
      .slice(0, n)
      .map((s) => {
        used.add(s);
        const q = firstSentence(s.text);
        return { text: q, quote: q };
      });

  const who = pick(/\b(i run|i'm the|i am the|i work|i lead|my name|we are|we're a|i founded|i'm a|i am a)\b/i, 1);
  const followUp = pick(/\b(send|follow up|email|call me|meet|next week|tomorrow|tonight|connect|introduce)\b/i, 2);
  const discussed = u
    .filter((s) => !used.has(s) && !/\?$/.test(s.text.trim()))
    .sort((a, b) => words(b.text) - words(a.text))
    .slice(0, 2)
    .sort((a, b) => a.t - b.t)
    .map((s) => ({ text: firstSentence(s.text), quote: firstSentence(s.text) }));

  const all = u.map((s) => s.text).join(' ');
  const tags = [...new Set(TAG_HINTS.filter(([re]) => re.test(all)).map(([, t]) => t))].slice(0, 5);
  const title = tags.length ? `${tags[0]} conversation` : 'Conversation';
  return { insufficient: false, title, who, discussed, followUp, tags };
}
