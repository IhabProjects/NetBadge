import assert from 'node:assert/strict';
import { crc32 as zcrc } from 'node:zlib';
import test from 'node:test';

import { crc32, crcHex, fromBase64, toBase64 } from './bytes.ts';
import { parseFile, parseStatus } from './protocol.ts';

test('crc32 matches zlib (firmware + server use the same)', () => {
  const b = new Uint8Array(5000).map((_, i) => (i * 31) & 255);
  assert.equal(crcHex(crc32(b)), zcrc(b).toString(16).padStart(8, '0'));
  // incremental, as the app computes it chunk by chunk
  assert.equal(crc32(b.subarray(1000), crc32(b.subarray(0, 1000))), crc32(b));
});

test('base64 round trip matches Buffer', () => {
  for (const n of [0, 1, 2, 3, 4, 509]) {
    const b = new Uint8Array(n).map((_, i) => (i * 7 + 3) & 255);
    assert.equal(toBase64(b), Buffer.from(b).toString('base64'));
    assert.deepEqual(fromBase64(Buffer.from(b).toString('base64')), b);
  }
});

test('protocol lines', () => {
  assert.deepEqual(parseFile('F NB_20261125_184200_0007.wav 2457660 1795611457000 301'), { name: 'NB_20261125_184200_0007.wav', size: 2457660, startedAt: 1795611457000, seconds: 301 });
  assert.equal(parseFile('F NB_unsynced_b3_0001.wav 100 0 1')?.startedAt, null);
  assert.deepEqual(parseStatus('S rec=1 files=2 batt=-1 sync=0 sd=1 declined=3 v=1.0.0'), { recording: true, files: 2, battery: null, clockSet: false, sdOk: true, declined: 3, firmware: '1.0.0' });
});
