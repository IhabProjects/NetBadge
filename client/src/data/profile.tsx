import AsyncStorage from '@react-native-async-storage/async-storage';

import { devSignIn, fetchProfile, syncProfile } from './api';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export const INDUSTRIES = [
  'Fintech',
  'Agritech',
  'Healthtech',
  'Edtech',
  'E-commerce',
  'SaaS',
  'Logistics',
  'Cleantech',
  'Tourism',
  'Media',
  'Manufacturing',
  'Social impact',
] as const;

export const GOALS = [
  'Meet investors',
  'Find a co-founder',
  'Find customers',
  'Find partners',
  'Hire talent',
  'Find a mentor',
  'Learn the market',
] as const;

export const TOPICS = [
  'Fundraising',
  'Go-to-market',
  'Product',
  'Hardware',
  'AI',
  'Payments',
  'Regulation',
  'Export',
  'Pricing',
  'Hiring',
] as const;

export type Profile = {
  name: string;
  headline: string;
  /** Home city: NetBadge's weekly scout finds upcoming events there. */
  city: string;
  linkedinUrl: string;
  /** LinkedIn "Save to PDF" export. Parsed server-side in Phase 4 (headline, roles, skills). */
  linkedinPdf: { name: string; uri: string; size?: number } | null;
  industries: string[];
  goals: string[];
  topics: string[];
  /** User promised to make sure everyone hears the announcement (Law 09-08). */
  consentPledge: boolean;
  onboarded: boolean;
};

export const emptyProfile: Profile = {
  name: '',
  headline: '',
  city: '',
  linkedinUrl: '',
  linkedinPdf: null,
  industries: [],
  goals: [],
  topics: [],
  consentPledge: false,
  onboarded: false,
};

const KEY = 'netbadge.profile.v1';

export { nameFromLinkedIn, normalizeLinkedIn } from './linkedin';

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '·';

type Ctx = {
  profile: Profile;
  hydrated: boolean;
  update: (patch: Partial<Profile>) => void;
  reset: () => void;
};

const ProfileCtx = createContext<Ctx | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    (async () => {
      const raw = await AsyncStorage.getItem(KEY).catch(() => null);
      const local: Profile | null = raw ? { ...emptyProfile, ...JSON.parse(raw) } : null;
      if (local?.onboarded && !devSignIn) return setProfile(local);
      // Nothing finished on this phone, or a seeded dev account: use the server copy if there is one.
      const remote = await fetchProfile<Partial<Profile>>();
      if (remote?.onboarded) {
        const next = { ...emptyProfile, ...remote, linkedinPdf: null };
        await AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
        return setProfile(next);
      }
      if (local) setProfile(local);
    })()
      .catch(() => {})
      .finally(() => setHydrated(true));
  }, []);

  const update = useCallback((patch: Partial<Profile>) => {
    setProfile((p) => {
      const next = { ...p, ...patch };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      // The PDF stays on the phone (uri is local); the server gets its name only.
      syncProfile({ ...next, linkedinPdf: next.linkedinPdf ? { name: next.linkedinPdf.name, size: next.linkedinPdf.size } : null });
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    AsyncStorage.removeItem(KEY).catch(() => {});
    setProfile(emptyProfile);
  }, []);

  const value = useMemo(() => ({ profile, hydrated, update, reset }), [profile, hydrated, update, reset]);
  return <ProfileCtx.Provider value={value}>{children}</ProfileCtx.Provider>;
}

export function useProfile() {
  const c = useContext(ProfileCtx);
  if (!c) throw new Error('useProfile outside ProfileProvider');
  return c;
}

/** Which of the user's interests a conversation touches. Drives the "Matches" tags. */
export function matchesFor(profile: Profile, tags: string[]): string[] {
  const mine = new Set([...profile.industries, ...profile.goals, ...profile.topics]);
  return tags.filter((t) => mine.has(t));
}
