/**
 * Parses a LinkedIn "Save to PDF" export (text PDF; no scraping, no OCR needed).
 * Layout: a side column (Contact, Top Skills, Languages, Certifications) then the main column
 * (name, headline, location, Summary, Experience, Education). We keep only what onboarding uses.
 * The PDF itself is never stored.
 */
import { extractText } from 'unpdf';

import { INDUSTRIES, TOPICS } from './vocab.js';

export type LinkedInParsed = {
  name: string | null;
  headline: string | null;
  skills: string[];
  roles: { title: string; company: string }[];
  /** Industry / topic labels from the shared vocabulary that the text clearly mentions. */
  suggestedIndustries: string[];
  suggestedTopics: string[];
};

const SIDE = ['Contact', 'Top Skills', 'Languages', 'Certifications', 'Honors-Awards', 'Publications', 'Patents'];
const MAIN = ['Summary', 'Experience', 'Education'];
const NOISE = /^(page \d+ of \d+|www\.linkedin\.com.*|linkedin\.com.*|\(linkedin\)|.*@.*\..*|\+?[\d\s()-]{7,})$/i;

export async function pdfText(buf: Uint8Array): Promise<string> {
  const { text } = await extractText(buf, { mergePages: false });
  return (Array.isArray(text) ? text : [text]).join('\n');
}

export function parseLinkedInText(raw: string): LinkedInParsed {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l && !NOISE.test(l));

  const idx = (h: string) => lines.findIndex((l) => l.toLowerCase() === h.toLowerCase());
  const section = (h: string) => {
    const i = idx(h);
    if (i < 0) return [];
    const out: string[] = [];
    for (const l of lines.slice(i + 1)) {
      if ([...SIDE, ...MAIN].some((x) => x.toLowerCase() === l.toLowerCase())) break;
      out.push(l);
    }
    return out;
  };

  // Main column starts with: name, headline, location, then Summary/Experience.
  // Side sections run straight into the name with no marker, so read backwards from the first main heading.
  const firstMain = Math.min(...MAIN.map(idx).filter((i) => i >= 0), lines.length);
  const lastSide = Math.max(-1, ...SIDE.map(idx).filter((i) => i >= 0 && i < firstMain));
  const looksLikeLocation = (l: string | undefined) => !!l && l.includes(',') && l.split(' ').length <= 6 && !/[|@]| at /i.test(l);
  const end = looksLikeLocation(lines[firstMain - 1]) ? firstMain - 1 : firstMain;
  const headlineAt = end - 1;
  const nameAt = end - 2;
  const valid = (i: number) => i > lastSide && i >= 0;
  const name = valid(nameAt) ? lines[nameAt]! : null;
  const headline = valid(headlineAt) ? lines[headlineAt]! : null;

  // LinkedIn lists at most 3 top skills; stop before the name in case the column runs on.
  const skills = section('Top Skills')
    .filter((l) => l !== name && l !== headline)
    .slice(0, 3);

  // Experience: "Company" / "Title" / "Dates (duration)" / "Location" blocks.
  const exp = section('Experience');
  const roles: { title: string; company: string }[] = [];
  const isDates = (l: string) => /\b(19|20)\d{2}\b|present/i.test(l) && /-|–/.test(l);
  for (let i = 0; i < exp.length; i++) {
    if (isDates(exp[i]!) && i >= 2) roles.push({ company: exp[i - 2]!, title: exp[i - 1]! });
  }

  const all = lines.join(' ').toLowerCase();
  const mentions = (label: string) => new RegExp(`\\b${label.toLowerCase().replace(/[-]/g, '[- ]?')}\\b`).test(all);
  return {
    name,
    headline,
    skills,
    roles: roles.slice(0, 5),
    suggestedIndustries: INDUSTRIES.filter(mentions).slice(0, 3),
    suggestedTopics: TOPICS.filter((t) => t !== 'AI' && mentions(t)).slice(0, 5),
  };
}
