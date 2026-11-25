import type { Conversation as Row } from './generated/prisma/client.js';
import { decryptJson } from './lib/crypto.js';
import type { Agreed, Conversation, Payload } from './types.js';

/** Wire shape (client/src/data/types.ts). FR9: not-agreed rows expose time + reason only. */
export function toWire(c: Row): Conversation | null {
  const startedAt = c.startedAt.getTime();
  if (c.decision !== 'agreed') return { id: c.id, startedAt, decision: c.decision, reason: c.reason ?? '', eventId: c.eventId };
  if (!c.payload) return null;
  const p = decryptJson<Payload>(c.payload);
  if (!p.transcript || !p.summary) return null;
  const a: Agreed = {
    id: c.id,
    startedAt,
    decision: 'agreed',
    title: p.title ?? 'Conversation',
    durationSec: p.durationSec ?? 0,
    consent: p.consent,
    agreementQuote: p.agreementQuote,
    summary: p.summary,
    transcript: p.transcript,
    tags: p.tags ?? [],
    eventId: c.eventId,
    contact: p.contact ?? null,
  };
  return a;
}

