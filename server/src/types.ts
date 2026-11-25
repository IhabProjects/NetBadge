/** Wire contract. Mirrors client/src/data/types.ts. */
export type Segment = { t: number; speaker: string; text: string; confidence: number | null };
export type Point = { text: string; t: number };
export type Summary =
  | { kind: 'points'; who: Point[]; discussed: Point[]; followUp: Point[] }
  | { kind: 'insufficient' };
export type ConsentEvidence = { speaker: string; quote: string; saidYes: boolean };

export type NotRecorded = { id: string; startedAt: number; decision: 'declined' | 'unclear'; reason: string };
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
};
export type Conversation = NotRecorded | Agreed;

/** What the encrypted Conversation.payload holds. Filled stage by stage. */
export type Payload = {
  consent: ConsentEvidence[];
  agreementQuote: string;
  durationSec?: number;
  transcript?: Segment[];
  title?: string;
  summary?: Summary;
  tags?: string[];
};
