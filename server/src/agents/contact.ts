/**
 * Contact card agent: who the other person is, what they need, what they offer, what each side
 * promised. Every item must quote the transcript word for word (code check) or it is dropped.
 * Names, roles and companies are kept only if they appear in the transcript.
 */
import { z } from 'zod/v4';

import { norm } from '../pipeline/consent.js';
import { usable } from '../pipeline/summary.js';
import type { Cited, Contact, Promise_, Segment } from '../types.js';
import { cite, think, transcriptLines, type Brain } from './brain.js';

const Item = z.object({ text: z.string(), quote: z.string() });
const Schema = z.object({
  me: z.string(),
  name: z.string(),
  role: z.string(),
  company: z.string(),
  needs: z.array(Item),
  offers: z.array(Item),
  promises: z.array(Item.extend({ by: z.enum(['me', 'them']), due: z.string() })),
  email: z.string(),
  linkedin: z.string(),
  phone: z.string(),
});

export type UserHint = { name?: string; headline?: string };

const system = (me: UserHint) => `You read the transcript of a networking conversation recorded by the user's badge and fill a contact card for the OTHER person.
The user is ${me.name || 'the badge wearer'}${me.headline ? ` (${me.headline})` : ''}. "me" = the speaker label that is the user (from what they say about themselves), or "" if you cannot tell.
- name, role, company: only if said out loud in the transcript, else "".
- needs: what the other person is looking for (max 3). offers: what they can give (max 3).
- promises: concrete things someone said they will do (max 4). by = "me" if the user promised it, "them" if the other person did. due = the deadline as said ("by Friday", "next week") or "".
- email, linkedin, phone: only if spelled out in the transcript, else "".
Every item: "text" is one short plain-English line; "quote" is words copied character for character from ONE transcript line (at least 4 words).
Never guess. Leave a field empty rather than invent it. Judge only what was said, never accent, gender or origin.`;

const inTranscript = (t: Segment[], value: string) => {
  const v = norm(value);
  return v.length >= 2 && usable(t).some((s) => norm(s.text).includes(v));
};

export const emptyContact = (): Contact => ({ me: '', name: '', role: '', company: '', needs: [], offers: [], promises: [], email: '', linkedin: '', phone: '' });

/** Builds a grounded contact card, or null when there is no model or nothing usable came back. */
export async function contactCard(b: Brain, transcript: Segment[], me: UserHint): Promise<Contact | null> {
  if (usable(transcript).length < 2) return null;
  const d = await think(b, { system: system(me), user: transcriptLines(transcript), schema: Schema, name: 'contact', maxTokens: 4000 }, { fast: true });
  if (!d) return null;
  const speakers = new Set(usable(transcript).map((s) => s.speaker));
  const meLabel = speakers.has(d.me) ? d.me : '';
  const ground = (items: { text: string; quote: string }[], max: number, notBy?: string): Cited[] =>
    items
      .map((i) => {
        const seg = cite(transcript, i.quote, notBy);
        return seg ? { text: i.text.trim(), quote: i.quote.trim(), t: seg.t } : null;
      })
      .filter((x): x is Cited => x !== null && x.text.length > 0)
      .slice(0, max);
  const promises: Promise_[] = d.promises
    .map((p) => {
      const seg = cite(transcript, p.quote);
      return seg ? { text: p.text.trim(), quote: p.quote.trim(), t: seg.t, by: p.by, due: p.due.trim(), done: false } : null;
    })
    .filter((x): x is Promise_ => x !== null)
    .slice(0, 4);
  return {
    me: meLabel,
    name: inTranscript(transcript, d.name) ? d.name.trim() : '',
    role: inTranscript(transcript, d.role) ? d.role.trim() : '',
    company: inTranscript(transcript, d.company) ? d.company.trim() : '',
    // Needs and offers belong to the other person: a quote spoken by the user cannot support them.
    needs: ground(d.needs, 3, meLabel || undefined),
    offers: ground(d.offers, 3, meLabel || undefined),
    promises,
    email: inTranscript(transcript, d.email) ? d.email.trim() : '',
    linkedin: inTranscript(transcript, d.linkedin) ? d.linkedin.trim() : '',
    phone: inTranscript(transcript, d.phone) ? d.phone.trim() : '',
  };
}
