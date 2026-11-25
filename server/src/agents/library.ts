/**
 * Events as the home structure: every conversation belongs to an event.
 * New conversations join the user's event that covers their time; otherwise an "auto" event
 * clusters conversations less than 3 hours apart, until the finder agent or the user names it.
 */
import { prisma } from '../db.js';
import { decryptJson, encryptJson } from '../lib/crypto.js';
import type { Contact, Payload } from '../types.js';
import type { Brief } from './finder.js';
import type { Prep } from './prep.js';
import type { Ranking } from './rank.js';

export type EventDetails = { brief?: Brief; prep?: Prep; ranking?: Ranking };

const H = 3600_000;
/** Conversations closer than this belong to the same auto event. */
export const CLUSTER_GAP_MS = 3 * H;
/** A named event also catches conversations this long before/after its listed time. */
export const EVENT_MARGIN_MS = 1 * H;

export const readDetails = (b: Uint8Array | null | undefined): EventDetails => (b ? decryptJson<EventDetails>(b) : {});
export const writeDetails = (d: EventDetails) => encryptJson(d);

/** Puts one conversation in an event (existing or new auto event). Returns the event id. */
export async function assignEvent(userId: string, conversationId: string, startedAt: Date): Promise<string> {
  const t = startedAt.getTime();
  const named = await prisma.event.findFirst({
    where: { userId, source: { not: 'auto' }, startsAt: { lte: new Date(t + EVENT_MARGIN_MS) }, endsAt: { gte: new Date(t - EVENT_MARGIN_MS) } },
    orderBy: { startsAt: 'desc' },
  });
  let ev = named;
  if (!ev) {
    ev = await prisma.event.findFirst({
      where: { userId, source: 'auto', startsAt: { lte: new Date(t + CLUSTER_GAP_MS) }, endsAt: { gte: new Date(t - CLUSTER_GAP_MS) } },
      orderBy: { startsAt: 'desc' },
    });
    if (ev) {
      ev = await prisma.event.update({
        where: { id: ev.id },
        data: { startsAt: new Date(Math.min(ev.startsAt.getTime(), t)), endsAt: new Date(Math.max(ev.endsAt.getTime(), t)) },
      });
    } else {
      ev = await prisma.event.create({ data: { userId, title: '', startsAt: startedAt, endsAt: startedAt, source: 'auto' } });
    }
  }
  await prisma.conversation.update({ where: { id: conversationId }, data: { eventId: ev.id } });
  return ev.id;
}

/** After the user names an event: pull in conversations in its time window, drop emptied auto events. */
export async function adoptConversations(userId: string, eventId: string) {
  const ev = await prisma.event.findFirstOrThrow({ where: { id: eventId, userId } });
  await prisma.conversation.updateMany({
    where: {
      userId,
      startedAt: { gte: new Date(ev.startsAt.getTime() - EVENT_MARGIN_MS), lte: new Date(ev.endsAt.getTime() + EVENT_MARGIN_MS) },
      OR: [{ eventId: null }, { event: { source: 'auto' } }],
    },
    data: { eventId },
  });
  await pruneEmptyAuto(userId);
}

export async function pruneEmptyAuto(userId: string) {
  await prisma.event.deleteMany({ where: { userId, source: 'auto', conversations: { none: {} } } });
}

/** On boot: conversations from before events existed get an event. */
export async function backfillEvents() {
  const rows = await prisma.conversation.findMany({ where: { eventId: null }, orderBy: { startedAt: 'asc' }, select: { id: true, userId: true, startedAt: true } });
  for (const r of rows) await assignEvent(r.userId, r.id, r.startedAt);
  return rows.length;
}

/** Reads and updates one agreed conversation's encrypted payload. */
export async function updatePayload(conversationId: string, fn: (p: Payload) => Payload) {
  const row = await prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } });
  if (!row.payload) return null;
  const next = fn(decryptJson<Payload>(row.payload));
  await prisma.conversation.update({ where: { id: conversationId }, data: { payload: encryptJson(next) } });
  return next;
}

export const summaryText = (p: Payload) =>
  p.summary?.kind === 'points' ? [...p.summary.who, ...p.summary.discussed, ...p.summary.followUp].map((x) => x.text).join(' ') : '';

export type UserProfile = { name?: string; headline?: string; industries?: string[]; goals?: string[]; topics?: string[] };
export async function profileOf(userId: string): Promise<UserProfile> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { profile: true } });
  return (u?.profile as UserProfile | null) ?? {};
}

export const hasContact = (p: Payload): p is Payload & { contact: Contact } => !!p.contact;
