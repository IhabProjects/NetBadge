/**
 * "Ask NetBadge": a tool-using agent over the user's own events and conversations.
 * With OpenAI it plans its own calls (list_events, search, get_conversation, list_promises) for up to
 * 6 steps, then answers with citations. Code keeps only citations whose quote exists in that
 * conversation's transcript. Without a model it answers with the best keyword matches.
 */
import OpenAI from 'openai';
import { z } from 'zod/v4';

import { config } from '../config.js';
import { prisma } from '../db.js';
import { decryptJson } from '../lib/crypto.js';
import { norm } from '../pipeline/consent.js';
import { usable } from '../pipeline/summary.js';
import type { Payload } from '../types.js';
import { cite, think, type Brain } from './brain.js';
import { profileOf, readDetails, summaryText } from './library.js';

export type Citation = { conversationId: string; quote: string; t: number; title: string };
export type Answer = { answer: string; citations: Citation[]; steps: string[] };
export type Turn = { role: 'user' | 'assistant'; content: string };

type Conv = { id: string; eventId: string | null; startedAt: Date; p: Payload };

const label = (c: Conv, speaker: string) => (c.p.contact?.me && speaker === c.p.contact.me ? 'me (the user)' : speaker);

async function load(userId: string) {
  const rows = await prisma.conversation.findMany({ where: { userId, decision: 'agreed', payload: { not: null } }, orderBy: { startedAt: 'desc' } });
  const convs: Conv[] = rows.map((r) => ({ id: r.id, eventId: r.eventId, startedAt: r.startedAt, p: decryptJson<Payload>(r.payload!) })).filter((c) => c.p.transcript);
  const events = await prisma.event.findMany({ where: { userId }, orderBy: { startsAt: 'desc' } });
  return { convs, events };
}

const STOP = new Set('the a an and or of to in on at for with is are was were what who whom which did do does i me my we you he she they it that this about from how when where why any all'.split(' '));
const terms = (q: string) => norm(q).replace(/[^a-z0-9' ]/g, ' ').split(' ').filter((w) => w.length > 2 && !STOP.has(w));

function search(convs: Conv[], query: string, limit = 8) {
  const ts = terms(query);
  const hits: { conversationId: string; title: string; t: number; speaker: string; text: string; score: number }[] = [];
  for (const c of convs) {
    const extra = norm([c.p.title, summaryText(c.p), c.p.contact?.name, c.p.contact?.company, c.p.contact?.role, ...(c.p.tags ?? [])].join(' '));
    for (const s of usable(c.p.transcript!)) {
      const n = norm(s.text);
      const score = ts.reduce((k, w) => k + (n.includes(w) ? 2 : 0) + (extra.includes(w) ? 1 : 0), 0);
      if (score > 0) hits.push({ conversationId: c.id, title: c.p.title ?? '', t: s.t, speaker: label(c, s.speaker), text: s.text, score });
    }
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

function tools(userId: string, data: Awaited<ReturnType<typeof load>>) {
  const { convs, events } = data;
  const evTitle = (id: string | null) => {
    const e = events.find((x) => x.id === id);
    return e ? e.title || `Event on ${e.startsAt.toDateString()}` : '';
  };
  return {
    list_events: () =>
      events.map((e) => ({ id: e.id, title: e.title || `Event on ${e.startsAt.toDateString()}`, date: e.startsAt.toISOString(), goal: e.goal, theme: readDetails(e.details).brief?.theme ?? '', conversations: convs.filter((c) => c.eventId === e.id).length })),
    search: ({ query }: { query: string }) => search(convs, query).map((h) => ({ ...h, event: evTitle(convs.find((c) => c.id === h.conversationId)?.eventId ?? null) })),
    get_conversation: ({ id }: { id: string }) => {
      const c = convs.find((x) => x.id === id);
      if (!c) return { error: 'not_found' };
      return {
        id: c.id,
        title: c.p.title,
        event: evTitle(c.eventId),
        date: c.startedAt.toISOString(),
        summary: summaryText(c.p),
        contact: c.p.contact ?? null,
        transcript: usable(c.p.transcript!).slice(0, 150).map((s) => `[${s.t}s] ${label(c, s.speaker)}: ${s.text}`),
      };
    },
    list_promises: () =>
      convs.flatMap((c) => (c.p.contact?.promises ?? []).map((p) => ({ conversationId: c.id, title: c.p.title, by: p.by, text: p.text, due: p.due, done: p.done, quote: p.quote }))),
    _userId: userId,
  };
}

const AnswerSchema = z.object({ answer: z.string(), citations: z.array(z.object({ conversationId: z.string(), quote: z.string() })) });

const SYSTEM_BASE = `You are NetBadge, the user's memory of the people they met at networking events.
Answer only from the user's own data, using the tools. Be brief and specific. If nothing in the data answers the question, say so plainly; never stretch a person into a role they did not describe.
When you state something someone said, cite it: conversationId + a quote copied character for character from that conversation's transcript.
Never judge people by name, gender, age, origin or accent. Final answer: JSON {"answer": string, "citations": [{"conversationId", "quote"}]}.`;

function verify(convs: Conv[], raw: { conversationId: string; quote: string }[]): Citation[] {
  const out: Citation[] = [];
  for (const c of raw) {
    const conv = convs.find((x) => x.id === c.conversationId);
    const seg = conv && cite(conv.p.transcript!, c.quote);
    if (conv && seg && !out.some((o) => o.conversationId === conv.id && o.t === seg.t)) out.push({ conversationId: conv.id, quote: c.quote.trim(), t: seg.t, title: conv.p.title ?? '' });
  }
  return out.slice(0, 6);
}

const FN_TOOLS = [
  { type: 'function' as const, name: 'list_events', description: 'All events the user attended, newest first, with goal, theme and number of conversations.', parameters: { type: 'object', properties: {}, additionalProperties: false, required: [] }, strict: true },
  { type: 'function' as const, name: 'search', description: 'Keyword search over all transcripts, summaries and contact cards. Returns matching lines with conversation ids.', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'], additionalProperties: false }, strict: true },
  { type: 'function' as const, name: 'get_conversation', description: 'Full summary, contact card and transcript of one conversation.', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false }, strict: true },
  { type: 'function' as const, name: 'list_promises', description: 'Every promise made by the user or the people they met, with due dates and done status.', parameters: { type: 'object', properties: {}, additionalProperties: false, required: [] }, strict: true },
];

export async function ask(b: Brain, userId: string, question: string, history: Turn[] = []): Promise<Answer> {
  const data = await load(userId);
  const me = await profileOf(userId);
  const SYSTEM = SYSTEM_BASE + (me.name ? `\nThe user is ${me.name}${me.headline ? ` (${me.headline})` : ''}. Lines labelled "me (the user)" are the user's own words: never describe the user as one of their contacts.` : '');
  const t = tools(userId, data);
  if (data.convs.length === 0) return { answer: 'You have no recorded conversations yet.', citations: [], steps: [] };

  if (b.vendor === 'openai' && config.OPENAI_API_KEY) {
    try {
      const ai = new OpenAI({ apiKey: config.OPENAI_API_KEY });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const input: any[] = [...history.slice(-6).map((h) => ({ role: h.role, content: h.content })), { role: 'user', content: question }];
      const steps: string[] = [];
      for (let i = 0; i < 6; i++) {
        const res = await ai.responses.create({
          model: b.model,
          instructions: SYSTEM,
          input,
          tools: FN_TOOLS,
          reasoning: { effort: 'low' },
          max_output_tokens: 4000,
          text: { format: { type: 'json_schema', name: 'answer', strict: true, schema: { type: 'object', properties: { answer: { type: 'string' }, citations: { type: 'array', items: { type: 'object', properties: { conversationId: { type: 'string' }, quote: { type: 'string' } }, required: ['conversationId', 'quote'], additionalProperties: false } } }, required: ['answer', 'citations'], additionalProperties: false } } },
        });
        const calls = res.output.filter((o) => o.type === 'function_call');
        if (calls.length === 0) {
          const parsed = AnswerSchema.safeParse(JSON.parse(res.output_text || '{}'));
          if (!parsed.success) break;
          return { answer: parsed.data.answer, citations: verify(data.convs, parsed.data.citations), steps };
        }
        input.push(...res.output);
        for (const c of calls) {
          if (c.type !== 'function_call') continue;
          const args = JSON.parse(c.arguments || '{}');
          steps.push(c.name === 'search' ? `Searched “${args.query}”` : c.name === 'get_conversation' ? 'Read a conversation' : c.name === 'list_events' ? 'Listed your events' : 'Checked promises');
          const fn = t[c.name as keyof typeof t];
          const out = typeof fn === 'function' ? (fn as (a: unknown) => unknown)(args) : { error: 'unknown_tool' };
          input.push({ type: 'function_call_output', call_id: c.call_id, output: JSON.stringify(out).slice(0, 30000) });
        }
      }
    } catch {
      // fall through
    }
  }

  // No tool loop: answer from the best keyword matches (with a model if there is one).
  const hits = search(data.convs, question, 12);
  if (b.vendor) {
    const d = await think(b, { system: SYSTEM, user: `QUESTION\n${question}\n\nMATCHES\n${JSON.stringify(hits)}\n\nEVENTS\n${JSON.stringify(t.list_events())}`, schema: AnswerSchema, name: 'answer', maxTokens: 3000 });
    if (d) return { answer: d.answer, citations: verify(data.convs, d.citations), steps: ['Searched your conversations'] };
  }
  if (hits.length === 0) return { answer: 'I could not find that in your conversations.', citations: [], steps: ['Searched your conversations'] };
  return {
    answer: `Here is what I found in ${new Set(hits.map((h) => h.conversationId)).size} conversation(s).`,
    citations: verify(data.convs, hits.slice(0, 5).map((h) => ({ conversationId: h.conversationId, quote: h.text }))),
    steps: ['Searched your conversations'],
  };
}
