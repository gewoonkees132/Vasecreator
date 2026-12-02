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
test('a colour picture is a valid truecolour PNG whose pixels read back', async () => {
  // 4 × 3 pixels with steps in every direction, so each part of the Paeth filter is used.
  const width = 4, height = 3;
  const data = Uint8Array.from({ length: width * height * 3 }, (_, i) => (i * 37 + (i % 5) * 11) & 255);
  const png = await encodePng({ width, height, channels: 3, data });
  const view = new DataView(png.buffer, png.byteOffset);
  assert.equal(view.getUint32(16), width);
  assert.equal(view.getUint32(20), height);
  assert.deepEqual([png[24], png[25]], [8, 2]);
  const idatLen = view.getUint32(33);
  assert.equal(view.getUint32(41 + idatLen) >>> 0, crc32(png.subarray(37, 41 + idatLen)) >>> 0);
  // Undo the filters as a PNG reader does.
  const rows = inflateSync(png.subarray(41, 41 + idatLen));
  const stride = 3 * width;
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const type = rows[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const raw = rows[y * (stride + 1) + 1 + x];
      const a = x >= 3 ? out[y * stride + x - 3] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= 3 && y > 0 ? out[(y - 1) * stride + x - 3] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const guess = type === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0;
      out[y * stride + x] = (raw + guess) & 255;
    }
  }
  assert.deepEqual([...out], [...data]);
});
