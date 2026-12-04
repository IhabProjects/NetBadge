/// <reference types="node" />
// Demo mode (EXPO_PUBLIC_DEMO=1): every call the app makes is answered with sample data.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { evidenceSupportsAgreed } from './consent.ts';
import { demoAsk, demoCall, demoLive, demoTiming, demoUpload } from './demo.ts';
import type { Agreed, Conversation, EventDetail, EventSummary, PromiseRow } from './types.ts';

demoTiming.latency = false;

test('home: events and conversations load, agreed ones carry two yeses', async () => {
  const events = await demoCall<EventSummary[]>('/v1/events');
  const convs = await demoCall<Conversation[]>('/v1/conversations');
  assert.ok(events.length >= 3);
  assert.ok(events.some((e) => e.attending));
  for (const c of convs.filter((x): x is Agreed => x.decision === 'agreed')) assert.equal(evidenceSupportsAgreed(c.consent), true);
  // Declined / unclear keep no content (FR9).
  for (const c of convs.filter((x) => x.decision !== 'agreed')) assert.deepEqual(Object.keys(c).sort(), ['decision', 'eventId', 'id', 'reason', 'startedAt']);
});

test('event detail, rank, prep, goal, attend', async () => {
  const d = await demoCall<EventDetail>('/v1/events/ev-ai');
  assert.ok(d.conversations.length >= 2);
  const r = await demoCall<{ ranked: unknown[] }>('/v1/events/ev-ai/rank', { method: 'POST', body: '{}' });
  assert.ok(r.ranked.length >= 2);
  const p = await demoCall<{ pitch: string }>('/v1/events/ev-demo/prep', { method: 'POST', body: '{}' });
  assert.ok(p.pitch.length > 0);
  await demoCall('/v1/events/ev-demo', { method: 'PATCH', body: JSON.stringify({ goal: 'Meet investors' }) });
  assert.equal((await demoCall<EventDetail>('/v1/events/ev-demo')).goal, 'Meet investors');
  await assert.rejects(demoCall('/v1/events/nope'));
});

test('promises toggle, follow-up draft, steps', async () => {
  const rows = await demoCall<PromiseRow[]>('/v1/promises');
  const open = rows.find((r) => !r.done)!;
  await demoCall(`/v1/conversations/${open.conversationId}/promises/${open.index}`, { method: 'PUT', body: JSON.stringify({ done: true }) });
  const after = await demoCall<PromiseRow[]>('/v1/promises');
  assert.equal(after.find((r) => r.conversationId === open.conversationId && r.index === open.index)!.done, true);
  const draft = await demoCall<{ text: string }>('/v1/conversations/cv-salma/followup', { method: 'POST', body: JSON.stringify({ channel: 'email', language: 'fr' }) });
  assert.match(draft.text, /Bonjour Salma/);
  assert.ok((await demoCall<unknown[]>('/v1/conversations/cv-salma/steps')).length > 0);
});

test('find and discover', async () => {
  const f = await demoCall<{ candidates: unknown[] }>('/v1/events/find', { method: 'POST', body: JSON.stringify({ at: Date.now(), query: 'x' }) });
  assert.equal(f.candidates.length, 1);
  const { job } = await demoCall<{ job: string }>('/v1/events/discover', { method: 'POST', body: '{}' });
  const j = await demoCall<{ lanes: unknown[] }>(`/v1/events/discover/${job}`);
  assert.equal(j.lanes.length, 4);
  const feed = await demoCall<{ events: { id: string }[] }>('/v1/discover?tz=UTC&city=Rabat');
  const { id } = await demoCall<{ id: string }>(`/v1/discover/${feed.events[0]!.id}/plan`, { method: 'POST', body: '{}' });
  assert.ok((await demoCall<EventSummary[]>('/v1/events')).some((e) => e.id === id));
});

test('a phone take becomes a sample conversation after the agent steps', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() });
  const { id } = demoUpload(Date.now() - 60_000);
  const first = demoCall<{ status: string }>(`/v1/recordings/${id}`);
  t.mock.timers.tick(1000);
  assert.equal((await first).status, 'processing');
  t.mock.timers.tick(10_000);
  const second = demoCall<{ status: string; conversationId: string }>(`/v1/recordings/${id}`);
  t.mock.timers.tick(1000);
  const done = await second;
  assert.equal(done.status, 'done');
  const list = demoCall<Conversation[]>('/v1/conversations');
  t.mock.timers.tick(1000);
  assert.ok((await list).some((c) => c.id === done.conversationId));
});

test('live consent: agreed only once a second voice said yes', () => {
  const live = demoLive('file://take', 'voices');
  assert.equal(live.decision, 'unclear');
});

test('ask answers with a citation', async () => {
  const steps: string[] = [];
  const a = await demoAsk('who can help me find an internship?', (s) => steps.push(s), () => undefined);
  assert.equal(steps.length, 3);
  assert.equal(a.citations[0]?.conversationId, 'cv-nadia');
});
