/** Consent decision made by the agent on the first 30 s of a recording (FR7). */
export type Decision = 'agreed' | 'declined' | 'unclear';

export type Segment = {
  /** seconds from recording start */
  t: number;
  speaker: string;
  text: string;
  /** 0..1, or null when the STT provider gave no score ("unrated") */
  confidence: number | null;
};

export type Point = { text: string; t: number };

export type Summary =
  | { kind: 'points'; who: Point[]; discussed: Point[]; followUp: Point[] }
  | { kind: 'insufficient' }; // FR16 "Not enough to summarise"

export type ConsentEvidence = { speaker: string; quote: string; saidYes: boolean };

type Base = { id: string; startedAt: number };

/** FR9: a declined/unclear conversation keeps time + reason only. No audio, text or name. */
export type NotRecorded = Base & { decision: 'declined' | 'unclear'; reason: string };

export type Agreed = Base & {
  decision: 'agreed';
  title: string;
  durationSec: number;
  consent: ConsentEvidence[];
  /** The quote the agent cites as the agreement. */
  agreementQuote: string;
  summary: Summary;
  transcript: Segment[];
  /** Industry / goal / topic tags the agent extracted. Matched against the user's profile. */
  tags: string[];
};

export type Conversation = NotRecorded | Agreed;

export type TransferState =
  | { status: 'idle' }
  | { status: 'transferring'; done: number; total: number }
  | { status: 'queued'; count: number }; // offline: waiting for internet (FR11)
