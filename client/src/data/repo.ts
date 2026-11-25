/**
 * Data access boundary. Screens never call fetch directly; the store calls a Repo.
 * `httpRepo` (src/data/api.ts) is used when EXPO_PUBLIC_API_URL is set; otherwise the in-memory mock.
 */
import { apiEnabled, httpRepo } from './api';
import { demoOutcome, seed } from './mock';
import type { Conversation } from './types';

export interface Repo {
  /** Newest first (FR18). */
  listConversations(): Promise<Conversation[]>;
  /** FR19: deletes summary, transcript, audio and every copy. Resolves when the server confirmed. */
  deleteConversation(id: string): Promise<void>;
  /** Demo only until the pipeline exists. */
  simulateRecording(n: number, startedAt: number, durationSec: number): Promise<Conversation>;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let db: Conversation[] = [...seed];

export const mockRepo: Repo = {
  async listConversations() {
    await wait(450);
    return [...db].sort((a, b) => b.startedAt - a.startedAt);
  },
  async deleteConversation(id) {
    await wait(200);
    db = db.filter((c) => c.id !== id);
  },
  async simulateRecording(n, startedAt, durationSec) {
    const c = demoOutcome(n, startedAt, durationSec);
    db = [c, ...db];
    return c;
  },
};

export const repo: Repo = apiEnabled ? httpRepo : mockRepo;
