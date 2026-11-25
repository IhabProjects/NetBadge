/** Pre-event prep agent: from the event brief and the user's goal, how to make the most of it. */
import { z } from 'zod/v4';

import type { Brief } from './finder.js';
import { think, type Brain } from './brain.js';

const Schema = z.object({ pitch: z.string(), lookFor: z.array(z.string()), openers: z.array(z.string()), questions: z.array(z.string()) });
export type Prep = z.infer<typeof Schema> & { at: number };

export async function prepEvent(b: Brain, e: { title: string; goal: string; brief: Brief | null }, me: { name?: string; headline?: string; industries?: string[] }): Promise<Prep | null> {
  const d = await think(
    b,
    {
      name: 'prep',
      schema: Schema,
      maxTokens: 3000,
      system:
        'You coach an entrepreneur before a networking event. Be concrete and short.\n' +
        'pitch: a 1-2 sentence self-introduction tailored to the event and goal. lookFor: 3 kinds of people to find (by what they do, never by gender, age or origin). ' +
        'openers: 3 natural conversation openers. questions: 3 questions that reveal whether a contact helps the goal. ' +
        'Remind nothing about recording: the badge announces itself.',
      user: `User: ${me.name || '?'} · ${me.headline || ''} · industries: ${(me.industries ?? []).join(', ')}\nEvent: ${e.title}\nGoal: ${e.goal || 'not set'}\nBrief: ${JSON.stringify(e.brief ?? {})}`,
    },
    { fast: true, effort: 'low' },
  );
  return d ? { ...d, lookFor: d.lookFor.slice(0, 3), openers: d.openers.slice(0, 3), questions: d.questions.slice(0, 3), at: Date.now() } : null;
}
