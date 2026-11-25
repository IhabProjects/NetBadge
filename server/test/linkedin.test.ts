import { describe, expect, it } from 'vitest';

import { parseLinkedInText } from '../src/lib/linkedin.js';

const sample = `Contact
www.linkedin.com/in/mahmoud-tatari
Top Skills
Product Management
Payments
Go-to-market Strategy
Languages
English (Full Professional)
Mahmoud Tatari
Founder at PayLink | Fintech for Moroccan merchants
Casablanca, Casablanca-Settat, Morocco
Summary
Building payments for small shops.
Experience
PayLink
Founder
January 2024 - Present (1 year 10 months)
Casablanca, Morocco
Bank of Africa
Product Manager
2021 - 2023 (2 years)
Education
Al Akhawayn University
Page 1 of 2`;

describe('LinkedIn PDF text', () => {
  it('parses name, headline, skills, roles, tags', () => {
    const p = parseLinkedInText(sample);
    expect(p.name).toBe('Mahmoud Tatari');
    expect(p.headline).toBe('Founder at PayLink | Fintech for Moroccan merchants');
    expect(p.skills).toEqual(['Product Management', 'Payments', 'Go-to-market Strategy']);
    expect(p.roles).toEqual([
      { company: 'PayLink', title: 'Founder' },
      { company: 'Bank of Africa', title: 'Product Manager' },
    ]);
    expect(p.suggestedIndustries).toContain('Fintech');
    expect(p.suggestedTopics).toEqual(expect.arrayContaining(['Payments', 'Go-to-market']));
  });
});
