/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

// Pure helpers only (no React / AsyncStorage import at test time).
const { normalizeLinkedIn, nameFromLinkedIn } = await import('./linkedin.ts');

test('normalizes common LinkedIn profile URL forms', () => {
  const want = 'https://www.linkedin.com/in/mahmoud-tatari';
  for (const s of [
    'linkedin.com/in/mahmoud-tatari',
    'www.linkedin.com/in/mahmoud-tatari/',
    'https://www.linkedin.com/in/mahmoud-tatari?utm_source=share',
    'https://ma.linkedin.com/in/mahmoud-tatari',
    '  https://linkedin.com/in/mahmoud-tatari  ',
  ]) {
    assert.equal(normalizeLinkedIn(s), want, s);
  }
});

test('rejects non-profile links', () => {
  for (const s of ['', 'linkedin.com', 'https://linkedin.com/company/x', 'https://evil.com/in/x', 'mahmoud']) {
    assert.equal(normalizeLinkedIn(s), null, s);
  }
});

test('suggests a name from the slug, dropping id suffixes', () => {
  assert.equal(nameFromLinkedIn('https://www.linkedin.com/in/mahmoud-tatari-4b2a19a1'), 'Mahmoud Tatari');
  assert.equal(nameFromLinkedIn('https://www.linkedin.com/in/x7'), '');
});
