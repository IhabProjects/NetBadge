/**
 * Demo mode (EXPO_PUBLIC_DEMO=1): every screen works on this phone with sample data.
 * No server, no database, no OpenAI key. Nothing leaves the phone and nothing is kept after a restart.
 * Off by default: the real app never reads this file's data.
 */
import type {
  Agreed,
  AgentStep,
  Answer,
  Brief,
  CityEvent,
  Contact,
  Conversation,
  DiscoveredEvent,
  DiscoverJob,
  Draft,
  EventCandidate,
  EventDetail,
  EventSummary,
  Prep,
  PromiseRow,
  Ranking,
  Segment,
} from './types';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const now = () => Date.now();
/** Fake network delay so loading states show as they do for real. Tests turn it off. */
export const demoTiming = { latency: true };
const wait = (ms: number) => (demoTiming.latency ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());
const T0 = now();
const at = (offset: number, hour: number, minute = 0) => {
  const d = new Date(T0 + offset);
  d.setHours(hour, minute, 0, 0);
  return d.getTime();
};

// ---------- sample data ----------

type Ev = Omit<EventSummary, 'counts' | 'top' | 'openPromises' | 'ranking' | 'rankingStale'> & { prep: Prep | null; ranking: Ranking | null };

const brief = (theme: string, summary: string, topics: string[], organizers: string[], speakers: string[], audience: string): Brief => ({
  theme,
  summary,
  organizers,
  speakers,
  topics,
  audience,
  sources: [{ title: `${organizers[0]} event page`, url: 'https://example.com/event' }],
});

let events: Ev[] = [
  {
    id: 'ev-fair',
    title: 'AUI Career & Startup Fair',
    startsAt: at(0, 9),
    endsAt: at(0, 17),
    venue: 'Al Akhawayn University, Building 39',
    city: 'Ifrane',
    url: 'https://example.com/aui-fair',
    source: 'calendar',
    goal: 'Find a summer internship in AI or fintech',
    brief: brief(
      'Students meet companies and startups hiring interns',
      'Yearly fair on campus. Around 40 companies, from banks to early startups, recruit interns and graduates.',
      ['Hiring', 'AI', 'Fintech'],
      ['AUI Career Services'],
      ['Startup founders panel (11:00)'],
      'Students and recent graduates',
    ),
    attending: true,
    canAttend: true,
    prep: null,
    ranking: null,
  },
  {
    id: 'ev-ai',
    title: 'Rabat AI Founders Night',
    startsAt: at(-3 * DAY, 18, 30),
    endsAt: at(-3 * DAY, 21, 30),
    venue: 'Technopolis, Rabat',
    city: 'Rabat',
    url: 'https://example.com/ai-founders-night',
    source: 'web',
    goal: 'Meet investors for a pre-seed round',
    brief: brief(
      'AI startups pitch to early-stage investors',
      'Six AI startups pitch, then open networking with angels and two pre-seed funds.',
      ['AI', 'Fundraising', 'Go-to-market'],
      ['Rabat Founders Club'],
      ['Panel: raising in Morocco in 2026'],
      'Founders, angels, pre-seed funds',
    ),
    attending: false,
    canAttend: false,
    prep: {
      pitch: 'I build NetBadge: a badge that records a networking conversation only after everyone says yes, then turns it into a contact card and a follow-up.',
      lookFor: ['Pre-seed investors who back hardware + software', 'Founders who sell to event organisers'],
      openers: ['What made you come tonight?', 'Which pitch surprised you the most?'],
      questions: ['What do you look for at pre-seed in Morocco?', 'How do you treat hardware risk at this stage?'],
      at: at(-3 * DAY, 12),
    },
    ranking: null,
  },
  {
    id: 'ev-demo',
    title: 'Casablanca Hardware Demo Day',
    startsAt: at(5 * DAY, 14),
    endsAt: at(5 * DAY, 19),
    venue: 'Casablanca Tech Hub',
    city: 'Casablanca',
    url: 'https://example.com/hardware-demo-day',
    source: 'manual',
    goal: 'Find a manufacturing partner for the badge',
    brief: brief(
      'Hardware startups show prototypes to partners and buyers',
      'Twenty hardware teams demo prototypes. Contract manufacturers and corporate buyers attend.',
      ['Hardware', 'Manufacturing', 'Export'],
      ['Casablanca Tech Hub'],
      ['Keynote: from prototype to 1,000 units'],
      'Hardware founders, manufacturers, corporate buyers',
    ),
    attending: false,
    canAttend: false,
    prep: null,
    ranking: null,
  },
];

const seg = (t: number, speaker: string, text: string, confidence = 0.94): Segment => ({ t, speaker, text, confidence });

type Sample = {
  title: string;
  minutesIn: number;
  eventId: string;
  dur: number;
  transcript: Segment[];
  consent: [number, number];
  summary: { who: [string, number][]; discussed: [string, number][]; followUp: [string, number][] };
  tags: string[];
  contact: Omit<Contact, 'me'>;
};

const samples: Record<string, Sample> = {
  'cv-salma': {
    title: 'Salma Benali, pre-seed investor',
    minutesIn: 75,
    eventId: 'ev-ai',
    dur: 412,
    transcript: [
      seg(1, 'Me', 'Hi, this is NetBadge, it records our chat so I remember it. Is that okay with you?'),
      seg(5, 'Salma', 'Yes, sure, go ahead.'),
      seg(7, 'Me', 'Yes from me too. I am Ihab, I build NetBadge.'),
      seg(12, 'Salma', 'Salma Benali, I run the pre-seed fund at Atlas Seed Partners.'),
      seg(48, 'Me', 'We record only after everyone agrees, and we keep a summary and a contact card.'),
      seg(95, 'Salma', 'We usually write tickets of 50 to 150 thousand dollars, mostly software, but we look at hardware with real pilots.'),
      seg(160, 'Salma', 'What I need to see is retention: do people use it at the second event?'),
      seg(212, 'Me', 'We have a pilot with five students and a career fair next week.'),
      seg(268, 'Salma', 'Send me the pilot numbers after the fair and I will introduce you to our hardware partner.'),
      seg(330, 'Me', 'I will send them by Friday.'),
      seg(380, 'Salma', 'Perfect. My email is on the card.'),
    ],
    consent: [5, 7],
    summary: {
      who: [['Salma Benali runs the pre-seed fund at Atlas Seed Partners', 12]],
      discussed: [
        ['Tickets of 50 to 150 thousand dollars, open to hardware with real pilots', 95],
        ['She wants to see retention at the second event', 160],
      ],
      followUp: [
        ['Send pilot numbers after the fair', 268],
        ['She will introduce us to their hardware partner', 268],
      ],
    },
    tags: ['Fundraising', 'Hardware', 'Meet investors'],
    contact: {
      name: 'Salma Benali',
      role: 'Partner, pre-seed',
      company: 'Atlas Seed Partners',
      needs: [{ text: 'Retention data: usage at a second event', quote: 'do people use it at the second event?', t: 160 }],
      offers: [{ text: 'Intro to their hardware partner', quote: 'I will introduce you to our hardware partner', t: 268 }],
      promises: [
        { text: 'Send pilot numbers after the fair', quote: 'I will send them by Friday.', t: 330, by: 'me', due: 'Friday', done: false },
        { text: 'Introduce us to the hardware partner', quote: 'I will introduce you to our hardware partner', t: 268, by: 'them', due: 'after the numbers', done: false },
      ],
      email: 'salma@example.com',
      linkedin: 'https://www.linkedin.com/in/example-salma',
      phone: '',
    },
  },
  'cv-youssef': {
    title: 'Youssef Amrani, hardware founder',
    minutesIn: 120,
    eventId: 'ev-ai',
    dur: 286,
    transcript: [
      seg(1, 'Me', 'Quick thing: this badge records our chat, only if you are okay with it.'),
      seg(4, 'Youssef', 'Okay, yes, I agree.'),
      seg(6, 'Me', 'Yes for me too.'),
      seg(10, 'Youssef', 'I am Youssef, I make soil sensors for farms in the Souss.'),
      seg(70, 'Youssef', 'Our first batch of 500 boards was assembled in Tangier, three weeks, good quality.'),
      seg(140, 'Me', 'That is exactly the step we are at with the badge.'),
      seg(190, 'Youssef', 'I can share the factory contact, they do small runs.'),
      seg(240, 'Youssef', 'And if you want, we test your badge at our booth at the Casablanca demo day.'),
    ],
    consent: [4, 6],
    summary: {
      who: [['Youssef Amrani makes soil sensors for farms in the Souss', 10]],
      discussed: [
        ['First batch of 500 boards assembled in Tangier in three weeks', 70],
        ['Testing the badge at their booth at the Casablanca demo day', 240],
      ],
      followUp: [['Youssef shares the Tangier factory contact', 190]],
    },
    tags: ['Hardware', 'Agritech', 'Manufacturing', 'Find partners'],
    contact: {
      name: 'Youssef Amrani',
      role: 'Co-founder & CTO',
      company: 'SoilSense',
      needs: [{ text: 'Early users at events to test with', quote: 'we test your badge at our booth', t: 240 }],
      offers: [{ text: 'Contact of a Tangier factory doing small runs', quote: 'I can share the factory contact, they do small runs.', t: 190 }],
      promises: [{ text: 'Share the factory contact', quote: 'I can share the factory contact', t: 190, by: 'them', due: 'this week', done: true }],
      email: 'youssef@example.com',
      linkedin: '',
      phone: '+212 600 000 000',
    },
  },
  'cv-nadia': {
    title: 'Nadia El Fassi, recruiter',
    minutesIn: 60,
    eventId: 'ev-fair',
    dur: 233,
    transcript: [
      seg(1, 'Me', 'Hello, my badge records conversations to help me remember. Is that fine with you?'),
      seg(5, 'Nadia', 'Yes, that is fine.'),
      seg(7, 'Me', 'Yes from me as well.'),
      seg(11, 'Nadia', 'Nadia El Fassi, I lead campus hiring at a payments company in Casablanca.'),
      seg(60, 'Nadia', 'We have two summer internships on fraud detection with machine learning.'),
      seg(120, 'Me', 'I worked on speech to text and agents for my project, NetBadge.'),
      seg(170, 'Nadia', 'Apply on our site before the 15th and mention we met today, I will look for your name.'),
      seg(210, 'Me', 'I will apply tonight and send you my CV.'),
    ],
    consent: [5, 7],
    summary: {
      who: [['Nadia El Fassi leads campus hiring at a payments company', 11]],
      discussed: [['Two summer internships on fraud detection with machine learning', 60]],
      followUp: [
        ['Apply before the 15th and mention the fair', 170],
        ['Send her my CV tonight', 210],
      ],
    },
    tags: ['Hiring', 'Fintech', 'AI'],
    contact: {
      name: 'Nadia El Fassi',
      role: 'Campus hiring lead',
      company: 'Payments company, Casablanca',
      needs: [{ text: 'Interns for ML fraud detection', quote: 'two summer internships on fraud detection', t: 60 }],
      offers: [{ text: 'Will look for my application', quote: 'I will look for your name', t: 170 }],
      promises: [{ text: 'Apply and send my CV', quote: 'I will apply tonight and send you my CV.', t: 210, by: 'me', due: 'tonight', done: false }],
      email: 'nadia@example.com',
      linkedin: 'https://www.linkedin.com/in/example-nadia',
      phone: '',
    },
  },
};

function build(id: string, s: Sample, startedAt: number): Agreed {
  const p = (xs: [string, number][]) => xs.map(([text, t]) => ({ text, t }));
  const yes = s.transcript.filter((x) => x.t === s.consent[0] || x.t === s.consent[1]);
  return {
    id,
    startedAt,
    decision: 'agreed',
    title: s.title,
    durationSec: s.dur,
    consent: yes.map((x) => ({ speaker: x.speaker, quote: x.text, saidYes: true })),
    agreementQuote: yes[0]!.text,
    summary: { kind: 'points', who: p(s.summary.who), discussed: p(s.summary.discussed), followUp: p(s.summary.followUp) },
    transcript: s.transcript,
    tags: s.tags,
    eventId: s.eventId,
    contact: { me: 'Ihab', ...s.contact },
  };
}

const eventStart = (id: string) => events.find((e) => e.id === id)?.startsAt ?? T0;

let conversations: Conversation[] = [
  ...Object.entries(samples).map(([id, s]) => build(id, s, Math.min(eventStart(s.eventId) + s.minutesIn * MIN, now() - 30 * MIN))),
  {
    id: 'cv-declined',
    startedAt: eventStart('ev-ai') + 95 * MIN,
    decision: 'declined',
    reason: 'One person said no. Nothing was kept: no audio, no text, no name.',
    eventId: 'ev-ai',
  },
  {
    id: 'cv-unclear',
    startedAt: Math.min(eventStart('ev-fair') + 20 * MIN, now() - 45 * MIN),
    decision: 'unclear',
    reason: 'Only one clear yes was heard. Deleted to be safe.',
    eventId: 'ev-fair',
  },
];

const agreed = () => conversations.filter((c): c is Agreed => c.decision === 'agreed');
const byId = (id: string) => conversations.find((c) => c.id === id);

const STEP_PLAN: [AgentStep['agent'], string, string, string?][] = [
  ['intake', 'Checked the file', 'Checksum matches, audio readable', 'crc32'],
  ['consent', 'Listened to the first 30 seconds', 'Two voices, each said their own yes', 'consent_check'],
  ['transcriber', 'Wrote the transcript', 'Speakers labelled', 'speech_to_text'],
  ['privacy', 'Deleted the audio', 'Only the text is kept', 'delete_audio'],
  ['summarizer', 'Summarised', 'Every point cites the transcript', 'summarize'],
  ['contact', 'Built the contact card', 'Needs, offers and promises with quotes', 'contact_card'],
  ['librarian', 'Filed it under the event', 'You were attending it', 'file_event'],
];

function steps(id: string, start: number, upTo = STEP_PLAN.length, running = false): AgentStep[] {
  let t = start;
  return STEP_PLAN.slice(0, upTo).map(([agent, label, detail, tool], i) => {
    const ms = 700 + ((i * 37) % 5) * 180;
    const step: AgentStep = { id: `${id}-${i}`, agent, label, detail, tool, state: running && i === upTo - 1 ? 'running' : 'done', startedAt: t, ms };
    t += ms;
    return step;
  });
}

// ---------- derived views ----------

function rankingFor(e: Ev): Ranking | null {
  const list = agreed().filter((c) => c.eventId === e.id);
  if (!e.goal || list.length === 0) return null;
  const ranked = list
    .map((c) => {
      const hit = c.tags.some((t) => e.goal!.toLowerCase().includes(t.toLowerCase().split(' ').pop()!)) ? 0.35 : 0;
      const first = c.summary.kind === 'points' ? c.summary.discussed[0] : undefined;
      const seg0 = c.transcript.find((x) => x.t === first?.t) ?? c.transcript[3]!;
      return {
        conversationId: c.id,
        score: Math.min(0.95, 0.55 + hit + c.durationSec / 4000),
        reason: `${c.contact?.name.split(' ')[0]} matches your goal: ${first?.text.toLowerCase() ?? 'relevant to your goal'}.`,
        quote: seg0.text,
        t: seg0.t,
      };
    })
    .sort((a, b) => b.score - a.score);
  return { goal: e.goal, key: `${e.goal}|${list.length}`, at: now(), ranked, notEnough: [], by: 'model' };
}

function summary(e: Ev): EventSummary {
  const list = conversations.filter((c) => c.eventId === e.id);
  const ranking = e.ranking ?? rankingFor(e);
  const topC = ranking?.ranked[0] ? (byId(ranking.ranked[0].conversationId) as Agreed | undefined) : undefined;
  return {
    id: e.id,
    title: e.title,
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    venue: e.venue,
    city: e.city,
    url: e.url,
    source: e.source,
    goal: e.goal,
    brief: e.brief,
    ranking,
    rankingStale: false,
    counts: { agreed: list.filter((c) => c.decision === 'agreed').length, notRecorded: list.filter((c) => c.decision !== 'agreed').length },
    attending: e.attending,
    canAttend: e.canAttend,
    top: topC && ranking ? { conversationId: topC.id, title: topC.title, reason: ranking.ranked[0]!.reason } : null,
    openPromises: promiseRows().filter((p) => p.eventId === e.id && !p.done).length,
  };
}

function detail(e: Ev): EventDetail {
  const { top: _t, openPromises: _o, ...rest } = summary(e);
  return { ...rest, prep: e.prep, conversations: conversations.filter((c) => c.eventId === e.id).sort((a, b) => b.startedAt - a.startedAt) };
}

function promiseRows(): PromiseRow[] {
  return agreed().flatMap((c) =>
    (c.contact?.promises ?? []).map((p, index) => ({
      ...p,
      conversationId: c.id,
      index,
      title: c.title,
      who: c.contact?.name ?? '',
      eventId: c.eventId,
      eventTitle: events.find((e) => e.id === c.eventId)?.title ?? '',
      startedAt: c.startedAt,
    })),
  );
}

function prepFor(e: Ev): Prep {
  const goal = e.goal ?? 'meet people who can help';
  return {
    pitch: 'I am Ihab, CS student at Al Akhawayn. I build NetBadge, a consent-first badge that turns networking conversations into contact cards and follow-ups.',
    lookFor: [`People who can help you ${goal.charAt(0).toLowerCase()}${goal.slice(1)}`, ...(e.brief?.speakers.slice(0, 1).map((s) => `After the session: ${s}`) ?? [])],
    openers: [`What brings you to ${e.title}?`, 'What are you working on right now?'],
    questions: (e.brief?.topics ?? ['Product']).slice(0, 3).map((t) => `What is the hardest part of ${t.toLowerCase()} for you this year?`),
    at: now(),
  };
}

const DISCOVERED: DiscoveredEvent[] = [
  {
    title: 'Fintech Breakfast Rabat',
    startsAt: at(2 * DAY, 9),
    endsAt: at(2 * DAY, 11),
    venue: 'Hay Riad, Rabat',
    city: 'Rabat',
    url: 'https://example.com/fintech-breakfast',
    suggestedGoal: 'Find customers for payments features',
    confidence: 'high',
    brief: brief('Founders and banks talk payments', 'Monthly breakfast for fintech founders and bank innovation teams.', ['Payments', 'Regulation'], ['Rabat Fintech Circle'], [], 'Fintech founders, bankers'),
    imageUrl: '',
    organizer: 'Rabat Fintech Circle',
  },
  {
    title: 'Women in AI Meetup',
    startsAt: at(4 * DAY, 18),
    endsAt: at(4 * DAY, 20, 30),
    venue: 'Rabat Digital Hub',
    city: 'Rabat',
    url: 'https://example.com/women-in-ai',
    suggestedGoal: 'Learn the market',
    confidence: 'medium',
    brief: brief('Talks and demos on applied AI', 'Two short talks, then demos from local AI teams.', ['AI', 'Product'], ['Women in AI Morocco'], ['Lightning talks'], 'Engineers, students, founders'),
    imageUrl: '',
    organizer: 'Women in AI Morocco',
  },
  {
    title: 'Pitch Night: Agritech & Climate',
    startsAt: at(9 * DAY, 19),
    endsAt: at(9 * DAY, 22),
    venue: 'Technopolis, Rabat',
    city: 'Rabat',
    url: 'https://example.com/pitch-night',
    suggestedGoal: 'Meet investors',
    confidence: 'high',
    brief: brief('Climate and agritech startups pitch', 'Eight startups pitch to a jury of investors.', ['Fundraising', 'Cleantech'], ['Rabat Founders Club'], [], 'Founders and investors'),
    imageUrl: '',
    organizer: 'Rabat Founders Club',
  },
];

const discoverPlanned = new Map<string, string>();
function cityFeed(): CityEvent[] {
  return DISCOVERED.map((d, i) => ({
    id: `city-${i}`,
    title: d.title,
    startsAt: d.startsAt,
    endsAt: d.endsAt,
    venue: d.venue,
    url: d.url,
    imageUrl: d.imageUrl,
    organizer: d.organizer,
    confidence: d.confidence,
    theme: d.brief.theme,
    summary: d.brief.summary,
    topics: d.brief.topics,
    matches: d.brief.topics.filter((t) => ['AI', 'Fundraising', 'Payments', 'Product'].includes(t)),
    plannedEventId: discoverPlanned.get(`city-${i}`) ?? null,
  }));
}

// ---------- recordings made in demo mode ----------

const recordings = new Map<string, { started: number; conversationId: string; startedAt: number }>();
let recCount = 0;

/** A finished phone take. Demo mode does not transcribe your audio: it becomes a sample conversation. */
export function demoUpload(startedAt: number): { id: string } {
  recCount += 1;
  const id = `rec-demo-${recCount}`;
  recordings.set(id, { started: now(), conversationId: `cv-new-${recCount}`, startedAt });
  return { id };
}

function newConversation(convId: string, startedAt: number, n: number): Agreed {
  const eventId = events.find((e) => e.attending)?.id ?? '';
  const c = build(
    convId,
    {
      title: `Karim Tazi, product lead (demo take ${n})`,
      minutesIn: 0,
      eventId,
      dur: Math.max(20, Math.round((now() - startedAt) / 1000)),
      transcript: [
        seg(1, 'Me', 'Hi, my badge records our chat so I remember it. Is that okay with you?'),
        seg(4, 'Karim', 'Yes, that is fine.'),
        seg(6, 'Me', 'Yes from me as well.'),
        seg(10, 'Karim', 'Karim Tazi, I lead product at a logistics startup in Tangier.'),
        seg(40, 'Karim', 'We are looking for a part-time mobile developer for the summer.'),
        seg(75, 'Me', 'I build React Native apps, I would be happy to send you my portfolio.'),
        seg(95, 'Karim', 'Great, connect with me on LinkedIn and send it there.'),
      ],
      consent: [4, 6],
      summary: {
        who: [['Karim Tazi leads product at a logistics startup in Tangier', 10]],
        discussed: [['They need a part-time mobile developer this summer', 40]],
        followUp: [['Connect on LinkedIn and send the portfolio', 95]],
      },
      tags: ['Hiring', 'Logistics'],
      contact: {
        name: 'Karim Tazi',
        role: 'Head of product',
        company: 'Logistics startup, Tangier',
        needs: [{ text: 'Part-time mobile developer for the summer', quote: 'We are looking for a part-time mobile developer for the summer.', t: 40 }],
        offers: [{ text: 'A summer role', quote: 'looking for a part-time mobile developer', t: 40 }],
        promises: [{ text: 'Send my portfolio on LinkedIn', quote: 'I would be happy to send you my portfolio.', t: 75, by: 'me', due: 'this week', done: false }],
        email: '',
        linkedin: 'https://www.linkedin.com/in/example-karim',
        phone: '',
      },
    },
    startedAt,
  );
  return { ...c, eventId: eventId || null };
}

/** Live consent preview for a demo take: a yes after ~3 s, both voices confirmed after ~6 s. */
const liveStart = new Map<string, number>();
export function demoLive(uri: string, mode: 'fast' | 'voices') {
  const t0 = liveStart.get(uri) ?? (liveStart.set(uri, now()), now());
  const s = (now() - t0) / 1000;
  if (mode === 'fast') return s < 3 ? { said: 'none' as const, quote: '' } : { said: 'yes' as const, quote: 'Yes, that is fine.', yesCount: s < 6 ? 1 : 2 };
  const voices = [
    { speaker: 'A', stance: 'yes' as const, quote: 'Yes, that is fine.', t: 3 },
    ...(s >= 6 ? [{ speaker: 'B', stance: 'yes' as const, quote: 'Yes from me as well.', t: 5 }] : []),
  ];
  return { voices, decision: s >= 6 ? ('agreed' as const) : ('unclear' as const), reason: null, basis: 'demo' };
}

// ---------- Ask ----------

export async function demoAsk(question: string, onStep: (label: string) => void, onDelta: (text: string) => void): Promise<Answer> {
  const q = question.toLowerCase();
  const pick = (id: string) => byId(id) as Agreed | undefined;
  let c = pick('cv-salma');
  let answer = 'Salma Benali (Atlas Seed Partners) writes pre-seed tickets of 50 to 150 thousand dollars and is open to hardware with real pilots. She asked for your pilot numbers after the fair, and you promised them by Friday.';
  if (/(job|intern|hiring|recruit|cv)/.test(q)) {
    c = pick('cv-nadia');
    answer = 'Nadia El Fassi leads campus hiring at a payments company. They have two summer internships on ML fraud detection. Apply before the 15th, mention you met at the fair, and send her your CV.';
  } else if (/(hardware|factory|manufactur|sensor|partner)/.test(q)) {
    c = pick('cv-youssef');
    answer = 'Youssef Amrani (SoilSense) had 500 boards assembled in Tangier in three weeks and shared the factory contact. He also offered to test the badge at his booth at the Casablanca demo day.';
  } else if (/(promise|owe|follow|todo|to do)/.test(q)) {
    const open = promiseRows().filter((p) => !p.done);
    answer = open.length ? `You have ${open.length} open promises: ${open.map((p) => `${p.text.toLowerCase()} (${p.who}, ${p.due})`).join('; ')}.` : 'Nothing open. Every promise is done.';
  }
  for (const label of ['Searched your conversations', 'Read the matching transcript', 'Checked every quote']) {
    await wait(450);
    onStep(label);
  }
  const words = answer.split(' ');
  for (let i = 0; i < words.length; i += 3) {
    await wait(60);
    onDelta(`${i ? ' ' : ''}${words.slice(i, i + 3).join(' ')}`);
  }
  const cite = c?.transcript.find((x) => x.speaker !== 'Me' && x.t > 20);
  return {
    answer: `${answer}\n\n(Demo mode: sample answer, no AI was called.)`,
    citations: c && cite ? [{ conversationId: c.id, quote: cite.text, t: cite.t, title: c.title }] : [],
    steps: ['Searched your conversations', 'Read the matching transcript', 'Checked every quote'],
  };
}

// ---------- request router ----------

const ok = <T>(v: T) => v;
const notFound = () => Object.assign(new Error('demo 404'), { status: 404 });

function draftFor(c: Agreed, channel: Draft['channel'], language: 'en' | 'fr'): Draft {
  const first = c.contact?.name.split(' ')[0] ?? 'there';
  const detailP = c.summary.kind === 'points' ? (c.summary.followUp[0] ?? c.summary.discussed[0]) : undefined;
  const quote = c.transcript.find((x) => x.t === detailP?.t)?.text ?? c.transcript[3]!.text;
  const ev = events.find((e) => e.id === c.eventId)?.title ?? 'the event';
  const en = `Hi ${first}, great talking at ${ev}. You mentioned: "${quote}" I'd love to keep in touch. Best, Ihab`;
  const fr = `Bonjour ${first}, ravi d'avoir échangé à ${ev}. Vous avez dit : « ${quote} » J'aimerais rester en contact. Bien à vous, Ihab`;
  return { channel, language, subject: channel === 'email' ? `Following up from ${ev}` : '', text: language === 'fr' ? fr : en, detailQuote: quote, t: detailP?.t ?? 0, at: now() };
}

function candidate(title: string, startsAt: number, endsAt: number, venue: string): EventCandidate {
  return {
    title,
    startsAt,
    endsAt,
    venue: venue || 'Venue to confirm',
    city: 'Rabat',
    url: 'https://example.com/event',
    suggestedGoal: 'Meet people who can help with NetBadge',
    confidence: 'medium',
    brief: brief('Networking event', `Sample brief for "${title}". In the full app the finder agent reads the event page.`, ['Networking'], ['Organizer'], [], 'Founders and students'),
  };
}

const jobs = new Map<string, number>();

export async function demoCall<T>(path: string, init: RequestInit = {}): Promise<T> {
  await wait(250 + Math.random() * 250); // feels like a network call
  const method = (init.method ?? 'GET').toUpperCase();
  const body = typeof init.body === 'string' && init.body ? (JSON.parse(init.body) as Record<string, unknown>) : {};
  const [route, qs] = path.split('?');
  const parts = route!.replace(/^\/v1\//, '').split('/').map(decodeURIComponent);
  // "events/abc/rank" -> "events/:/rank": ids sit at odd positions, except the fixed words below.
  const fixed = ['find', 'discover', 'refresh', 'feedback'];
  const shape = parts[0] === 'events' && parts[1] === 'discover' && parts[2] ? ['events', 'discover', ':'] : parts.map((p, i) => (i % 2 === 1 && !fixed.includes(p) ? ':' : p));
  const key = `${method} ${shape.join('/')}`;

  switch (key) {
    case 'GET conversations':
      return ok([...conversations].sort((a, b) => b.startedAt - a.startedAt)) as T;
    case 'DELETE conversations/:':
      conversations = conversations.filter((c) => c.id !== parts[1]);
      return undefined as T;
    case 'GET conversations/:/steps': {
      const c = byId(parts[1]!);
      if (!c) throw notFound();
      return (c.decision === 'agreed' ? steps(c.id, c.startedAt + c.durationSec * 1000) : steps(c.id, c.startedAt, 2)) as T;
    }
    case 'PUT conversations/:/event': {
      const c = byId(parts[1]!);
      if (c) conversations = conversations.map((x) => (x.id === c.id ? { ...x, eventId: (body.eventId as string | null) ?? null } : x));
      return undefined as T;
    }
    case 'POST conversations/:/followup': {
      const c = byId(parts[1]!);
      if (!c || c.decision !== 'agreed') throw notFound();
      return draftFor(c, body.channel as Draft['channel'], body.language as 'en' | 'fr') as T;
    }
    case 'PUT conversations/:/promises/:': {
      const i = Number(parts[3]);
      conversations = conversations.map((c) =>
        c.id === parts[1] && c.decision === 'agreed' && c.contact
          ? { ...c, contact: { ...c.contact, promises: c.contact.promises.map((p, j) => (j === i ? { ...p, done: Boolean(body.done) } : p)) } }
          : c,
      );
      return {} as T;
    }
    case 'GET recordings/:': {
      const rec = recordings.get(parts[1]!);
      if (!rec) throw notFound();
      const n = Math.min(STEP_PLAN.length, Math.floor((now() - rec.started) / 900) + 1);
      const done = (now() - rec.started) / 900 >= STEP_PLAN.length;
      if (done && !byId(rec.conversationId)) conversations = [newConversation(rec.conversationId, rec.startedAt, recCount), ...conversations];
      return { id: parts[1], status: done ? 'done' : 'processing', conversationId: done ? rec.conversationId : null, steps: steps(parts[1]!, rec.started, n, !done) } as T;
    }
    case 'GET events':
      return events.map(summary).sort((a, b) => b.startsAt - a.startsAt) as T;
    case 'POST events': {
      const id = `ev-new-${now()}`;
      events = [
        ...events,
        {
          id,
          title: String(body.title ?? ''),
          startsAt: Number(body.startsAt),
          endsAt: Number(body.endsAt),
          venue: (body.venue as string) ?? null,
          city: (body.city as string) ?? null,
          url: (body.url as string) ?? null,
          source: (body.source as Ev['source']) ?? 'manual',
          goal: (body.goal as string) ?? null,
          brief: (body.brief as Brief) ?? null,
          attending: false,
          canAttend: Number(body.startsAt) - 12 * HOUR < now() && now() < Number(body.endsAt) + 6 * HOUR,
          prep: null,
          ranking: null,
        },
      ];
      return { id } as T;
    }
    case 'GET events/:': {
      const e = events.find((x) => x.id === parts[1]);
      if (!e) throw notFound();
      return detail(e) as T;
    }
    case 'PATCH events/:': {
      events = events.map((e) => (e.id === parts[1] ? { ...e, ...(body as Partial<Ev>), ranking: null } : e));
      return { id: parts[1] } as T;
    }
    case 'DELETE events/:':
      events = events.filter((e) => e.id !== parts[1]);
      conversations = conversations.map((c) => (c.eventId === parts[1] ? { ...c, eventId: null } : c));
      return undefined as T;
    case 'POST events/:/attend': {
      const on = Boolean(body.attending);
      events = events.map((e) => ({ ...e, attending: e.id === parts[1] ? on : on ? false : e.attending }));
      return { attending: on } as T;
    }
    case 'POST events/:/rank': {
      const e = events.find((x) => x.id === parts[1]);
      if (!e) throw notFound();
      await wait(900);
      return (rankingFor(e) ?? { goal: e.goal ?? '', key: '', at: now(), ranked: [], notEnough: [], by: 'none' }) as T;
    }
    case 'POST events/:/prep': {
      const e = events.find((x) => x.id === parts[1]);
      if (!e) throw notFound();
      await wait(1200);
      const p = prepFor(e);
      events = events.map((x) => (x.id === e.id ? { ...x, prep: p } : x));
      return p as T;
    }
    case 'POST events/find': {
      await wait(1200);
      const cal = body.calendar as { title: string; startsAt: number; endsAt: number; location?: string } | undefined;
      const atMs = Number(body.at) || now();
      return { candidates: [candidate(cal?.title ?? String(body.query ?? 'Networking evening'), cal?.startsAt ?? atMs, cal?.endsAt ?? atMs + 2 * HOUR, cal?.location ?? '')] } as T;
    }
    case 'POST events/discover': {
      const job = `job-${now()}`;
      jobs.set(job, now());
      return { job } as T;
    }
    case 'GET events/discover/:': {
      const t0 = jobs.get(parts[2]!) ?? now();
      const s = (now() - t0) / 1000;
      const lanes = ['Luma & Meetup', 'Eventbrite & ticketing', 'Incubators & universities', 'LinkedIn & organizers'].map((label, i) => ({
        id: String(i),
        label,
        status: s > 1 + i ? ('done' as const) : ('searching' as const),
        found: s > 1 + i ? (i % 2) + 1 : 0,
      }));
      const shown = DISCOVERED.slice(0, Math.min(DISCOVERED.length, Math.floor(s / 1.2)));
      return { events: shown, lanes, done: s > 5, page: 1, elapsedMs: now() - t0 } satisfies DiscoverJob as T;
    }
    case 'GET discover': {
      const city = new URLSearchParams(qs ?? '').get('city') ?? 'Rabat';
      return { city, scannedAt: now() - 2 * DAY, scanning: false, events: cityFeed() } as T;
    }
    case 'POST discover/refresh':
      return { scanning: false } as T;
    case 'POST discover/:/plan': {
      const i = Number(parts[1]!.replace('city-', ''));
      const d = DISCOVERED[i];
      if (!d) throw notFound();
      const id = `ev-planned-${i}`;
      if (!events.some((e) => e.id === id))
        events = [...events, { id, title: d.title, startsAt: d.startsAt, endsAt: d.endsAt, venue: d.venue, city: d.city, url: d.url, source: 'web', goal: d.suggestedGoal, brief: d.brief, attending: false, canAttend: false, prep: null, ranking: null }];
      discoverPlanned.set(parts[1]!, id);
      return { id } as T;
    }
    case 'GET promises':
      return promiseRows() as T;
    case 'POST ask': {
      const a = await demoAsk(String(body.question ?? ''), () => undefined, () => undefined);
      return a as T;
    }
    case 'GET profile':
      return { profile: null } as T;
    default:
      // ratings, logs, follow-up "sent", ask feedback, profile sync: accepted and dropped.
      return undefined as T;
  }
}
