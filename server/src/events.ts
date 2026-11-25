/**
 * FR22: log events, not content. Only ids, decisions, rule names, counts and scores.
 * Never pass transcript text, quotes, titles or names in `data`.
 */
import { prisma } from './db.js';

export const CLIENT_EVENTS = ['badge_transfer', 'badge_transfer_failed', 'badge_declined', 'upload_queued', 'phone_declined'] as const;
export type ClientEvent = (typeof CLIENT_EVENTS)[number];
export type EventKind =
  | 'upload_received'
  | 'consent_decision'
  | 'audio_deleted'
  | 'summary_ready'
  | 'conversation_deleted'
  | 'rating'
  | 'processing_failed'
  | 'pilot_purge'
  | 'event_created'
  | 'event_find'
  | 'ranking'
  | 'followup_drafted'
  | 'followup_sent'
  | 'ask'
  | 'ask_feedback'
  | 'event_attend'
  | ClientEvent;
type Data = Record<string, string | number | boolean | null>;

export function logEvent(kind: EventKind, e: { userId?: string | null; conversationId?: string | null; data?: Data } = {}) {
  return prisma.log.create({ data: { kind, userId: e.userId ?? null, conversationId: e.conversationId ?? null, data: e.data ?? {} } });
}
