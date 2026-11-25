/// <reference types="node" />
// Run: npm test  (node --test, Node >= 22 strips TS types)
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { evidenceSupportsAgreed } from './consent.ts';

const yes = (speaker: string, quote = 'Yes.') => ({ speaker, quote, saidYes: true });
const no = (speaker: string, quote = 'No.') => ({ speaker, quote, saidYes: false });

test('SRD case 1 typical: two speakers, both yes -> agreed', () => {
  assert.equal(evidenceSupportsAgreed([yes('B', 'Yeah, that’s fine.'), yes('A', 'Yes, of course.')]), true);
});

test('SRD case 2 edge: B says yes then no -> not agreed', () => {
  assert.equal(evidenceSupportsAgreed([yes('A'), yes('B', 'Yes…'), no('B', 'actually, no')]), false);
});

test('SRD case 2 variant: A yes, B no -> not agreed', () => {
  assert.equal(evidenceSupportsAgreed([yes('A'), no('B')]), false);
});

test('SRD case 3 don’t know: one voice only -> not agreed', () => {
  assert.equal(evidenceSupportsAgreed([yes('A', 'Yes, it’s recording.')]), false);
});

test('no evidence -> not agreed', () => {
  assert.equal(evidenceSupportsAgreed([]), false);
});

test('three speakers, one silent-no -> not agreed', () => {
  assert.equal(evidenceSupportsAgreed([yes('A'), yes('B'), no('C')]), false);
});
