/** Wire contract. Mirrors client/src/data/types.ts. */
export type Segment = { t: number; speaker: string; text: string; confidence: number | null };
export type Point = { text: string; t: number };
export type Summary =
  | { kind: 'points'; who: Point[]; discussed: Point[]; followUp: Point[] }
  | { kind: 'insufficient' };
export type ConsentEvidence = { speaker: string; quote: string; saidYes: boolean };

export type NotRecorded = { id: string; startedAt: number; decision: 'declined' | 'unclear'; reason: string; eventId: string | null };
export type Agreed = {
  id: string;
  startedAt: number;
  decision: 'agreed';
  title: string;
  durationSec: number;
  consent: ConsentEvidence[];
  agreementQuote: string;
  summary: Summary;
  transcript: Segment[];
  tags: string[];
  eventId: string | null;
  /** Who the other person is and what they need/offered/promised. Every item cites the transcript. */
  contact: Contact | null;
};
export type Conversation = NotRecorded | Agreed;

/** A grounded item: plain-English text + the words it rests on + where they were said. */
export type Cited = { text: string; quote: string; t: number };
export type Promise_ = Cited & { by: 'me' | 'them'; due: string; done: boolean };
export type Contact = {
  /** Speaker label of the user (badge wearer), '' if unknown. */
  me: string;
  name: string;
  role: string;
  company: string;
  needs: Cited[];
  offers: Cited[];
  promises: Promise_[];
  /** Contact details the person said out loud (never guessed). */
  email: string;
  linkedin: string;
  phone: string;
};

export type Channel = 'linkedin' | 'email' | 'whatsapp';
export type Draft = { channel: Channel; language: 'en' | 'fr'; subject: string; text: string; detailQuote: string; t: number; at: number };

/** What the encrypted Conversation.payload holds. Filled stage by stage. */
export type Payload = {
  consent: ConsentEvidence[];
  agreementQuote: string;
  durationSec?: number;
  transcript?: Segment[];
  title?: string;
  summary?: Summary;
  tags?: string[];
  contact?: Contact | null;
  drafts?: Draft[];
};
