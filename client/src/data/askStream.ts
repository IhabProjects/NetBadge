/**
 * Streams an answer from Ask NetBadge (server-sent events over expo/fetch).
 * Events: step (the agent used a tool), delta (more answer text), done (final answer + checked citations), error.
 */
import { fetch } from 'expo/fetch';

import { API_URL, authHeaders, demoMode } from './api';
import { demoAsk } from './demo';
import type { Answer } from './types';

export type AskEvent = { type: 'step'; label: string } | { type: 'delta'; text: string } | { type: 'done'; answer: Answer } | { type: 'error'; message: string };

export async function streamAsk(question: string, history: { role: 'user' | 'assistant'; content: string }[], onEvent: (e: AskEvent) => void, signal: AbortSignal): Promise<void> {
  if (demoMode) {
    const answer = await demoAsk(
      question,
      (label) => !signal.aborted && onEvent({ type: 'step', label }),
      (text) => !signal.aborted && onEvent({ type: 'delta', text }),
    );
    if (signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    onEvent({ type: 'done', answer });
    return;
  }
  const res = await fetch(`${API_URL}/v1/ask/stream`, {
    method: 'POST',
    headers: { ...(await authHeaders()), 'content-type': 'application/json', accept: 'text/event-stream' },
    body: JSON.stringify({ question, history }),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`ask ${res.status}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const frame = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const line = frame.split('\n').find((l) => l.startsWith('data: '));
      if (!line) continue;
      try {
        onEvent(JSON.parse(line.slice(6)) as AskEvent);
      } catch {
        // ignore a malformed frame
      }
    }
  }
}
