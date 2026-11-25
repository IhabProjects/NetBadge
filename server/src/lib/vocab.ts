/** Must match client/src/data/profile.tsx and client/src/data/consent.ts exactly. */
export const INDUSTRIES = ['Fintech', 'Agritech', 'Healthtech', 'Edtech', 'E-commerce', 'SaaS', 'Logistics', 'Cleantech', 'Tourism', 'Media', 'Manufacturing', 'Social impact'] as const;
export const GOALS = ['Meet investors', 'Find a co-founder', 'Find customers', 'Find partners', 'Hire talent', 'Find a mentor', 'Learn the market'] as const;
export const TOPICS = ['Fundraising', 'Go-to-market', 'Product', 'Hardware', 'AI', 'Payments', 'Regulation', 'Export', 'Pricing', 'Hiring'] as const;
export const TAGS: readonly string[] = [...INDUSTRIES, ...GOALS, ...TOPICS];

/** FR3, verbatim from the SRD. Spoken by the badge (or the phone) and part of the recording. */
export const ANNOUNCEMENT =
  'This conversation is being recorded for note taking, following Moroccan Law 09-08. If everyone agrees, please say yes. If anyone says no, the recording is deleted.';

export const REASONS = {
  declined: 'Someone said no',
  unclear: 'No clear yes from everyone',
  timeout: 'Agreement could not be checked in time',
} as const;
