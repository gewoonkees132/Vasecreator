import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_FIELDS, applyFields, cleanFields, fieldsBetween } from '../core/wire.js';
import { cloneDesign, insertKnot, normaliseDesign, setHeight } from '../core/design.js';
import { newPattern } from '../core/layer-pattern.js';
import { FACETS_MAP, newMorph } from '../core/morph.js';
import { TILES, presets, withPattern } from './support/fixtures.js';

const base = () => normaliseDesign(presets[0]);
// Without meta's dates: the wire carries the name and the description only.
const bare = (d) => ({ ...d, meta: { name: d.meta.name, description: d.meta.description } });
const change = (from, edit) => {
  const d = cloneDesign(from);
  edit(d);
  return normaliseDesign(d);
};
const roundTrip = (a, b) => assert.deepEqual(bare(applyFields(a, fieldsBetween(a, b))), bare(b));

test('a change travels as the fields it touched and arrives as the same design', () => {
  const a = base();
  roundTrip(a, change(a, (d) => setHeight(d, a.form.height + 40)));
  const patterned = change(a, (d) => { d.pattern = newPattern(d, 'lib:knit@1'); });
  roundTrip(a, patterned);
  roundTrip(patterned, a);
  roundTrip(patterned, change(patterned, (d) => { d.pattern.depthMm = 1; }));
  roundTrip(a, change(a, (d) => { d.form.morph = newMorph(FACETS_MAP, d.form.morph); }));
  roundTrip(a, change(a, (d) => insertKnot(d, { z: a.form.height / 2 + 1.5, r: 33 })));
  const own = normaliseDesign(withPattern(base(), TILES.zigzag, { fromMm: 20, toMm: 100 }));
  roundTrip(own, change(own, (d) => { d.assets['user:tile'].recipe = { ...TILES.knit }; }));
  roundTrip(a, change(a, (d) => { d.meta.name = 'Another name'; }));
});
test('a height change is the height, the points and nothing about the base', () => {
  const a = base();
  const paths = fieldsBetween(a, change(a, (d) => setHeight(d, a.form.height + 40))).map((f) => f.path);
  assert.ok(paths.includes('form.height') && paths.includes('form.profile.knots'), paths.join());
  assert.ok(paths.every((p) => p.startsWith('form.') || p.startsWith('pattern')), paths.join());
});
test('nothing between equal designs, and an image never travels', () => {
  const a = base();
  assert.deepEqual(fieldsBetween(a, a), []);
  const withImage = { ...a, assets: { ...a.assets, 'img:0123456789abcdef': { kind: 'image', name: 'x' } }, meta: { ...a.meta, modified: 'later' } };
  assert.deepEqual(fieldsBetween(a, withImage), []);
});
test('a field that went is a field without a value', () => {
  const own = normaliseDesign(withPattern(base(), TILES.zigzag, { fromMm: 20, toMm: 100 }));
  const gone = change(own, (d) => { d.pattern = null; delete d.assets['user:tile']; });
  const field = fieldsBetween(own, gone).find((f) => f.path === 'assets.user:tile');
  assert.deepEqual(field, { path: 'assets.user:tile' });
  assert.equal(applyFields(own, [field]).assets?.['user:tile'], undefined);
});
test('cleanFields refuses what is no list of fields', () => {
  const ok = { path: 'form.height', value: 200 };
  for (const bad of [
    'x', null, { 0: ok }, [null], ['form.height'], [[ok]],
    Array.from({ length: MAX_FIELDS + 1 }, () => ok),
    [{ path: 'form.__proto__.x', value: 1 }],
    [{ path: 'form.constructor', value: 1 }],
    [{ path: 'assets.__proto__', value: {} }],
    [{ path: 'schema', value: 'x' }],
    [{ path: 'version', value: 9 }],
    [{ path: 'assets', value: {} }],
    [{ path: 'assets.img:abc', value: {} }],
    [{ path: 'meta.modified', value: 'x' }],
    [{ path: 'form.colour', value: 'red' }],
    [{ path: 'form.profile.knots.length', value: 1e9 }],
    [{ path: `assets.user:${'a'.repeat(109)}`, value: {} }],
    [{ path: 7, value: 1 }],
    [ok, { path: 'nonsense', value: 1 }],
  ]) assert.equal(cleanFields(bad), null, JSON.stringify(bad)?.slice(0, 60));
  let deep = 1;
  for (let i = 0; i < 40; i++) deep = { a: deep };
  assert.equal(cleanFields([{ path: 'pattern', value: deep }]), null);
});
test('cleanFields keeps a field and nothing else of it', () => {
  assert.deepEqual(cleanFields([{ path: 'form.height', value: 200, hand: 'ai:x', extra: 1 }]), [{ path: 'form.height', value: 200 }]);
  assert.deepEqual(cleanFields([{ path: 'assets.user:tile' }, { path: 'pattern', value: null }, { path: 'meta.name', value: 'Pot' }, { path: 'form.morph', value: null }]),
    [{ path: 'assets.user:tile' }, { path: 'pattern', value: null }, { path: 'meta.name', value: 'Pot' }, { path: 'form.morph', value: null }]);
  assert.deepEqual(cleanFields([]), []);
  assert.deepEqual(cleanFields(Array.from({ length: MAX_FIELDS }, () => ({ path: 'form.height', value: 1 }))).length, MAX_FIELDS);
  assert.equal(cleanFields([{ path: `assets.user:${'a'.repeat(108)}`, value: {} }]).length, 1);
});
test('applyFields leaves its argument and every prototype alone, and normalises', () => {
  const a = base();
  const was = structuredClone(a);
  const out = applyFields(a, [{ path: 'form.height', value: 5000 }, { path: 'form.__proto__.polluted', value: 1 }, { path: 'constructor.prototype.polluted', value: 1 }]);
  assert.deepEqual(a, was);
  assert.equal(out.form.height, 3000);
  assert.equal({}.polluted, undefined);
  assert.equal(Object.hasOwn(Object.prototype, 'polluted'), false);
});
