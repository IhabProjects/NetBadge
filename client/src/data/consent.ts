import type { Agreed, Conversation, ConsentEvidence } from './types';

/**
 * Defence in depth for FR7 (zero false "agreed").
 * The agent decides; the app refuses to *display* agreed unless the evidence it received
 * also satisfies the rule: >= 2 speakers heard and every one of them said yes.
 * If the agent says agreed but the evidence does not, treat as unclear.
 */
export function evidenceSupportsAgreed(consent: ConsentEvidence[]): boolean {
  const speakers = new Set(consent.map((c) => c.speaker));
  if (speakers.size < 2) return false;
  for (const s of speakers) {
    const said = consent.filter((c) => c.speaker === s);
    if (said.length === 0 || said.some((c) => !c.saidYes)) return false;
  }
  return true;
}

export function isShownAsAgreed(c: Conversation): c is Agreed {
  return c.decision === 'agreed' && evidenceSupportsAgreed(c.consent);
}

/** Reason line for anything not shown as agreed (FR9). */
export function notRecordedReason(c: Conversation): string {
  return c.decision === 'agreed' ? REASONS.guard : c.reason;
}

export const REASONS = {
  declined: 'Someone said no',
  unclear: 'No clear yes from everyone',
  guard: 'Agreement could not be confirmed',
} as const;
