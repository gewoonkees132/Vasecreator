import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync, crc32 } from 'node:zlib';
import { encodePng, toBase64 } from '../server/png.js';

const gray = { width: 3, height: 2, data: Uint8Array.from([0, 128, 255, 10, 20, 30]) };

test('a valid grayscale PNG whose pixels read back', async () => {
  const png = await encodePng(gray);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(png.buffer, png.byteOffset);
  assert.equal(view.getUint32(16), 3);
  assert.equal(view.getUint32(20), 2);
  assert.deepEqual([png[24], png[25]], [8, 0]);
  const idatLen = view.getUint32(33);
  const rows = inflateSync(png.subarray(41, 41 + idatLen));
  assert.deepEqual([...rows], [0, 0, 128, 255, 0, 10, 20, 30]);
  assert.equal(view.getUint32(41 + idatLen) >>> 0, crc32(png.subarray(37, 41 + idatLen)) >>> 0);
});
test('base64 of the start of a PNG', async () => {
  assert.ok(toBase64(await encodePng(gray)).startsWith('iVBORw0KGgo'));
});
test('base64 of a large buffer matches Buffer and does not overflow the stack', () => {
  const big = new Uint8Array(500_000).map((_, i) => (i * 31) & 255);
  assert.equal(toBase64(big), Buffer.from(big).toString('base64'));
});
