// Design links (docs/design/v2-co-design.md §7.2): a whole design after the #.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseDesign } from '../core/design.js';
import { newPattern } from '../core/layer-pattern.js';
import { MAX_LINK_JSON, readLinkHash } from '../core/link.js';
import { designLink, packDesign, unpackDesign } from '../store/link.js';
import { presets } from './support/fixtures.js';

const knit = (p) => { const d = normaliseDesign(p); d.pattern = newPattern(d, 'lib:knit@1'); return normaliseDesign(d); };

test('every preset survives a link', async () => {
  for (const p of presets) {
    const d = knit(p);
    const link = await designLink(d, 'https://vasecreator.com/v2/');
    assert.ok(link.length < 1500, `${p.meta.name}: ${link.length}`);
    const read = readLinkHash(new URL(link).hash);
    assert.equal(read.kind, 'design');
    assert.deepEqual({ ...normaliseDesign(await unpackDesign(read.value)), meta: d.meta }, d, p.meta.name);
  }
});

test('links written by hand', async () => {
  const text = '{"form":{"height":120}}';
  for (const hash of [`#design=${text}`, `design=${encodeURIComponent(text)}`, `  #design=${encodeURIComponent(text)}.  `, `#design=${text}),`]) {
    const read = readLinkHash(hash);
    assert.deepEqual(await unpackDesign(read.value), { form: { height: 120 } }, hash);
  }
});

test('co-design links and everything else', () => {
  assert.deepEqual(readLinkHash('#with=k7m2fq9xd0a1b2c3'), { kind: 'with', room: 'k7m2fq9xd0a1b2c3' });
  assert.deepEqual(readLinkHash('#with=k7m2fq9xd0a1b2c3.'), { kind: 'with', room: 'k7m2fq9xd0a1b2c3' });
  for (const hash of ['', '#', '#with=short', '#with=has space in it 123', '#other=1', '#design=']) assert.equal(readLinkHash(hash), null, hash);
});

test('unreadable and oversized links are refused', async () => {
  await assert.rejects(unpackDesign('z.!!!!'), TypeError);
  await assert.rejects(unpackDesign('z.AAAA'), TypeError);
  await assert.rejects(unpackDesign('not a design'), TypeError);
  await assert.rejects(unpackDesign('[1,2]'), TypeError);
  const bomb = await packDesign({ meta: { name: 'x', description: 'a'.repeat(4 * 1024 * 1024) } });
  assert.ok(bomb.length < 20000);
  const t = performance.now();
  await assert.rejects(unpackDesign(bomb), /too big/);
  assert.ok(performance.now() - t < 500);
  await assert.rejects(unpackDesign('{' + ' '.repeat(5 * MAX_LINK_JSON) + '}'), /too big/);
  assert.equal(await designLink({ meta: { name: 'x', description: Array.from({ length: 800 }, () => crypto.randomUUID()).join('') } }, 'https://x/'), null);
});

test('every failure is a TypeError', async () => {
  for (const v of ['', 'z.', 'null', '5', '%E0%A4%A', '{"a":', '%7B%22a%22', 'z.%%%', 'z.A', '{"a":1}}}', 'z.' + 'A'.repeat(100)]) {
    await assert.rejects(unpackDesign(v), TypeError, v);
  }
});

test('a quote, bracket or backtick after a link, plain or percent-encoded, is cut', async () => {
  const d = normaliseDesign(presets[0]);
  const packed = await packDesign(d);
  assert.ok(packed.startsWith('z.'));
  for (const tail of ['%22', '%3E', '%60', '"', '>', '`', '%22%3E', ').']) {
    const read = readLinkHash(`#design=${packed}${tail}`);
    assert.equal(read.value, packed, tail);
    assert.deepEqual({ ...normaliseDesign(await unpackDesign(read.value)), meta: d.meta }, d, tail);
  }
  assert.deepEqual(readLinkHash('#with=k7m2fq9xd0a1b2c3%22'), { kind: 'with', room: 'k7m2fq9xd0a1b2c3' });
  assert.deepEqual(readLinkHash('#with=k7m2fq9xd0a1b2c3>'), { kind: 'with', room: 'k7m2fq9xd0a1b2c3' });
});
