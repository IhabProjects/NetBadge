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
export type NotRecorded = Base & { decision: 'declined' | 'unclear'; reason: string; eventId: string | null };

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
  eventId: string | null;
  /** Contact card agent: every item cites the transcript. null until built. */
  contact: Contact | null;
};

/** A grounded item: plain text + the exact words it rests on + where they were said. */
export type Cited = { text: string; quote: string; t: number };
export type PromiseItem = Cited & { by: 'me' | 'them'; due: string; done: boolean };
export type Contact = {
  me: string;
  name: string;
  role: string;
  company: string;
  needs: Cited[];
  offers: Cited[];
  promises: PromiseItem[];
  email: string;
  linkedin: string;
  phone: string;
};

export type Channel = 'linkedin' | 'email' | 'whatsapp';
export type Draft = { channel: Channel; language: 'en' | 'fr'; subject: string; text: string; detailQuote: string; t: number; at: number };

export type Brief = {
  theme: string;
  summary: string;
  organizers: string[];
  speakers: string[];
  topics: string[];
  audience: string;
  sources: { title: string; url: string }[];
};
export type Prep = { pitch: string; lookFor: string[]; openers: string[]; questions: string[]; at: number };
export type Ranked = { conversationId: string; score: number; reason: string; quote: string; t: number };
export type Ranking = { goal: string; key: string; at: number; ranked: Ranked[]; notEnough: string[]; by: 'model' | 'none' };

export type EventSource = 'auto' | 'calendar' | 'web' | 'manual';
export type EventSummary = {
  id: string;
  title: string;
  startsAt: number;
  endsAt: number;
  venue: string | null;
  city: string | null;
  url: string | null;
  source: EventSource;
  goal: string | null;
  brief: Brief | null;
  ranking: Ranking | null;
  rankingStale: boolean;
  counts: { agreed: number; notRecorded: number };
  /** "I'm attending": new conversations go into this event. */
  attending: boolean;
  /** Check-in is open (12 h before the start until 6 h after the end). */
  canAttend: boolean;
  top: { conversationId: string; title: string; reason: string } | null;
  openPromises: number;
};
export type EventDetail = Omit<EventSummary, 'top' | 'openPromises'> & { prep: Prep | null; conversations: Conversation[] };

export type EventCandidate = {
  title: string;
  startsAt: number;
  endsAt: number;
  venue: string;
  city: string;
  url: string;
  suggestedGoal: string;
  confidence: 'high' | 'medium' | 'low';
  brief: Brief;
};

export type DiscoveredEvent = EventCandidate & { imageUrl: string; organizer: string };
export type DiscoverLane = { id: string; label: string; status: 'searching' | 'done' | 'failed'; found: number };
export type DiscoverJob = { events: DiscoveredEvent[]; lanes: DiscoverLane[]; done: boolean; page: number; elapsedMs: number };

export type PromiseRow = PromiseItem & { conversationId: string; index: number; title: string; who: string; eventId: string | null; eventTitle: string; startedAt: number };
export type Citation = { conversationId: string; quote: string; t: number; title: string };
export type Answer = { answer: string; citations: Citation[]; steps: string[] };

export type Conversation = NotRecorded | Agreed;

export type TransferState =
  | { status: 'idle' }
  | { status: 'transferring'; done: number; total: number }
  | { status: 'queued'; count: number }; // offline: waiting for internet (FR11)

/** Weekly scout catalog for the user's city (home → Discover). */
export type CityEvent = {
  id: string;
  title: string;
  startsAt: number;
  endsAt: number;
  venue: string;
  url: string;
  imageUrl: string;
  organizer: string;
  confidence: 'high' | 'medium' | 'low';
  theme: string;
  summary: string;
  topics: string[];
  /** Topics that match the user's interests. */
  matches: string[];
  /** Set when the user already plans to go. */
  plannedEventId: string | null;
};
export type DiscoverFeed = { city: string; scannedAt: number | null; scanning: boolean; events: CityEvent[] };

/** One step an agent took on a recording (server pipeline/trace.ts). Metadata only, never content. */
export type AgentName = 'device' | 'intake' | 'consent' | 'transcriber' | 'privacy' | 'summarizer' | 'contact' | 'librarian';
export type AgentStep = {
  id: string;
  agent: AgentName;
  label: string;
  detail?: string;
  state: 'running' | 'done' | 'skipped' | 'failed' | 'queued';
  tool?: string;
  startedAt: number;
  ms?: number;
};
