// Tests for core/base64.js: bytes as text, as links, design files and pictures carry them.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromBase64, toBase64, toBase64Url } from '../core/base64.js';

test('base64 matches Buffer and reads back, at every padding and on both sides of a slice', () => {
  for (const n of [0, 1, 2, 3, 256, 0x7fff, 0x8000, 0x8001, 100_003]) {
    const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 167 + (i >> 8)) & 255);
    const text = Buffer.from(bytes).toString('base64');
    assert.equal(toBase64(bytes), text, `${n} bytes`);
    assert.equal(toBase64Url(bytes), Buffer.from(bytes).toString('base64url'), `${n} bytes`);
    assert.deepEqual(fromBase64(text), bytes, `${n} bytes`);
  }
  assert.throws(() => fromBase64('no base64!'));
});
