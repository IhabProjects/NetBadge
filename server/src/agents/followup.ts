/**
 * Follow-up drafter (PRD N5): an editable LinkedIn note, email or WhatsApp message that mentions
 * a real detail from the conversation. Code checks the detail quote exists and enforces channel limits.
 */
import { z } from 'zod/v4';

import type { Channel, Contact, Draft, Segment } from '../types.js';
import { cite, think, transcriptLines, type Brain } from './brain.js';

const Schema = z.object({ subject: z.string(), text: z.string(), detailQuote: z.string() });

export const LIMITS: Record<Channel, number> = { linkedin: 300, whatsapp: 600, email: 1200 };

export type DraftInput = {
  channel: Channel;
  language: 'en' | 'fr';
  me: { name?: string; headline?: string };
  eventTitle: string;
  goal: string;
  contact: Contact | null;
  transcript: Segment[];
  summary: string;
};

const SYSTEM = (i: DraftInput) => `You draft a follow-up message the user will edit and send after a networking event.
User: ${i.me.name || 'the user'}${i.me.headline ? `, ${i.me.headline}` : ''}. Event: ${i.eventTitle || 'a networking event'}. User's goal: ${i.goal || 'follow up'}.
Channel: ${i.channel}. ${i.channel === 'linkedin' ? 'A LinkedIn connection note: at most 280 characters, no subject.' : i.channel === 'whatsapp' ? 'A WhatsApp message: short, warm, at most 4 sentences, no subject.' : 'An email: a short subject line and a body of at most 120 words.'}
Language: ${i.language === 'fr' ? 'French' : 'English'}.
Mention ONE specific detail the other person said, and put the exact words it rests on in "detailQuote" (copied character for character from one transcript line by the other person, at least 4 words).
If someone promised something, mention the next step. Do not invent facts, numbers, names or companies that are not in the transcript. Natural tone, no buzzwords, no emojis.
"subject" is "" unless the channel is email.`;

const clip = (s: string, max: number) => {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return (end > max * 0.5 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' ')) + '…').trim();
};

/** Template used when there is no model or the model's detail cannot be verified. */
export function templateDraft(i: DraftInput): Draft {
  const who = i.contact?.name ? ` ${i.contact.name.split(' ')[0]}` : '';
  const quoteItem = i.contact?.needs[0] ?? i.contact?.offers[0] ?? i.contact?.promises.find((p) => p.by === 'them');
  const detail = quoteItem?.quote ?? '';
  const ev = i.eventTitle || (i.language === 'fr' ? "l'événement" : 'the event');
  const text =
    i.language === 'fr'
      ? `Bonjour${who}, ravi d'avoir échangé à ${ev}.${detail ? ` Vous avez mentionné « ${detail} » : j'aimerais en reparler.` : ''} Restons en contact.`
      : `Hi${who}, great talking at ${ev}.${detail ? ` You mentioned "${detail}", and I'd love to continue that conversation.` : ''} Let's stay in touch.`;
  return {
    channel: i.channel,
    language: i.language,
    subject: i.channel === 'email' ? (i.language === 'fr' ? `Suite à ${ev}` : `Following up from ${ev}`) : '',
    text: clip(text, LIMITS[i.channel]),
    detailQuote: detail,
    t: quoteItem?.t ?? 0,
    at: Date.now(),
  };
}

export async function draftFollowUp(b: Brain, i: DraftInput): Promise<Draft> {
  const user = `CONTACT CARD\n${JSON.stringify(i.contact ?? {}, null, 0)}\n\nSUMMARY\n${i.summary}\n\nTRANSCRIPT\n${transcriptLines(i.transcript)}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const d = await think(b, { system: SYSTEM(i), user, schema: Schema, name: 'followup', maxTokens: 3000 }, { fast: true });
    if (!d) break;
    const seg = cite(i.transcript, d.detailQuote, i.contact?.me || undefined);
    if (!seg) continue; // the "real detail" must be real
    return { channel: i.channel, language: i.language, subject: i.channel === 'email' ? d.subject.trim() : '', text: clip(d.text.trim(), LIMITS[i.channel]), detailQuote: d.detailQuote.trim(), t: seg.t, at: Date.now() };
  }
  return templateDraft(i);
}
