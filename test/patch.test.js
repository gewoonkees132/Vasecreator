import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPatch, leafDiff, setAt, valueAt } from '../core/patch.js';
import { LIMITS, defaultDesign, normaliseDesign, setHeight, setLayerHeight, setWidth } from '../core/design.js';
import { defaultPatternRange, newPattern } from '../core/layer-pattern.js';
import { FACETS_DEFAULTS, FACETS_MAP, MORPH_START_STRENGTH_MM, newMorph } from '../core/morph.js';
import { describeChange } from '../core/changes.js';
import { correctionText } from '../core/corrections.js';
import { computePreview } from '../core/engine.js';
import { library } from './support/fixtures.js';

const knit = () => { const d = defaultDesign(); d.pattern = newPattern(normaliseDesign(d), 'lib:knit@1'); return normaliseDesign(d); };
// A Pattern on a drawing of your own, as an AI sends one (#8).
const tile = (rows) => ({ kind: 'recipe', name: 'Tile', recipe: { kind: 'bitmap', rows } });
const ownTile = () => {
  const d = defaultDesign();
  d.assets = { 'user:tile': tile(['+-0', '0+-']) };
  d.pattern = newPattern(normaliseDesign(d), 'user:tile');
  return normaliseDesign(d);
};

test('only what is named changes, and the input is left alone', () => {
  const d = normaliseDesign(defaultDesign());
  const out = applyPatch(d, { form: { twist: { degrees: 90 } } });
  assert.equal(out.design.form.twist.degrees, 90);
  assert.equal(d.form.twist.degrees, 0);
  assert.deepEqual(leafDiff(d, out.design).map((x) => x.path), ['form.twist.degrees']);
  assert.deepEqual(out.corrections, []);
});
test('a height alone behaves like the Height control', () => {
  const d = knit();
  const e = structuredClone(d); setHeight(e, 200);
  const out = applyPatch(d, { form: { height: 200 } });
  assert.deepEqual(out.design, normaliseDesign(e));
  assert.deepEqual(out.corrections, []);
  assert.deepEqual(applyPatch(d, { form: { height: 5000 } }).corrections.map((c) => [c.path, c.made, c.reason]), [['form.height', 3000, 'at most 3000 mm']]);
});
test('a layer height alone behaves like the Layer height control: the Pattern stays where it is (#44)', () => {
  const d = knit();
  const e = structuredClone(d); setLayerHeight(e, 2.5);
  const out = applyPatch(d, { layers: { layerHeightMm: 2.5 } });
  assert.deepEqual(out.design, normaliseDesign(e));
  // Layers 3 to 32 at 5 mm and 5 to 64 at 2.5 mm both cover 10–160 mm.
  assert.deepEqual([out.design.pattern.fromLayer, out.design.pattern.toLayer], [5, 64]);
  assert.deepEqual(out.corrections, []);
  const f = structuredClone(d); setLayerHeight(f, 30);
  const most = applyPatch(d, { layers: { layerHeightMm: 30 } });
  assert.deepEqual(most.design, normaliseDesign(f));
  assert.deepEqual(most.corrections.map((c) => [c.path, c.made, c.reason]), [['layers.layerHeightMm', 25, 'at most 25 mm']]);
});
test('a size uses the Width and Depth controls', () => {
  const d = normaliseDesign(defaultDesign());
  const e = structuredClone(d); setWidth(e, 150);
  assert.deepEqual(applyPatch(d, {}, { size: { widthMm: 150 } }).design, normaliseDesign(e));
  assert.deepEqual(applyPatch(d, {}, { size: { widthMm: 5000 } }).corrections.map((c) => [c.path, c.asked, c.reason]),
    [['size.width_mm', 5000, `at most ${LIMITS.width.max} mm`]]);
});
test('a new Pattern and a new Morph start as the app starts them', () => {
  const d = normaliseDesign(defaultDesign());
  const p = applyPatch(d, { pattern: { drawing: 'lib:knit@1', depthMm: 4 } }).design.pattern;
  assert.deepEqual(p, normaliseDesign({ ...d, pattern: { ...newPattern(d, 'lib:knit@1'), depthMm: 4 } }).pattern);
  const m = applyPatch(d, { form: { morph: { map: 'lib:lobes@1' } } }).design.form.morph;
  assert.deepEqual(m, normaliseDesign({ ...d, form: { ...d.form, morph: newMorph('lib:lobes@1', null) } }).form.morph);
  assert.equal(newMorph('lib:lobes@1', null).strengthMm, MORPH_START_STRENGTH_MM);
  assert.equal(newMorph(FACETS_MAP, null).facets.rows, FACETS_DEFAULTS.rows);
});
test('a new Pattern starts over the pot the same change makes, not the pot before it', () => {
  const d = normaliseDesign(defaultDesign());
  const startOf = (design) => { const p = defaultPatternRange(design); return [p.fromLayer, p.toLayer]; };
  const rangeOf = (design) => [design.pattern.fromLayer, design.pattern.toLayer];
  const pattern = { drawing: 'lib:knit@1' };
  // A height with points of its own: the Height control is not used, so the range must not come from the old height.
  const knots = [{ z: 0, r: 40 }, { z: 90, r: 65 }, { z: 190, r: 35 }, { z: 250, r: 42 }];
  const taller = applyPatch(d, { form: { height: 250, profile: { knots } }, pattern }).design;
  assert.equal(taller.form.height, 250);
  assert.deepEqual(rangeOf(taller), startOf(taller));
  assert.notDeepEqual(rangeOf(taller), startOf(d));
  // Thinner layers: more of them, and the range follows.
  const thinner = applyPatch(d, { layers: { layerHeightMm: 2.5 }, pattern }).design;
  assert.deepEqual(rangeOf(thinner), startOf(thinner));
  // A base: fewer wall layers.
  const based = applyPatch(d, { base: { layers: 4 }, pattern }).design;
  assert.deepEqual(rangeOf(based), startOf(based));
  // An end the change names is kept; the other end starts as the app starts it.
  const from10 = applyPatch(d, { form: { height: 250, profile: { knots } }, pattern: { ...pattern, fromLayer: 10 } }).design;
  assert.deepEqual(rangeOf(from10), [10, startOf(from10)[1]]);
  // A Pattern that was there keeps its range: only a new one starts.
  const kept = applyPatch(knit(), { form: { height: 250, profile: { knots } }, pattern: { depthMm: 2 } }).design;
  assert.deepEqual(rangeOf(kept), rangeOf(knit()));
});
test('null removes, points replace whole', () => {
  assert.equal(applyPatch(knit(), { pattern: null }).design.pattern, null);
  const knots = [{ z: 0, r: 40 }, { z: 170, r: 40 }];
  assert.deepEqual(applyPatch(knit(), { form: { profile: { knots } } }).design.form.profile.knots.map((k) => [k.z, k.r]), [[0, 40], [170, 40]]);
});
test('corrections only for what was asked', () => {
  const d = normaliseDesign(defaultDesign());
  const neck = { form: { profile: { knots: [{ z: 0, r: 42 }, { z: 128, r: 12 }, { z: 170, r: 39 }] } } };
  assert.deepEqual(applyPatch(d, neck).corrections.map((c) => [c.path, c.asked, c.made]), [['form.profile.knots.1.r', 12, 16]]);
  assert.deepEqual(applyPatch(d, { form: { colour: 'red' } }).corrections.map((c) => c.reason), ['not part of a design']);
  assert.deepEqual(applyPatch(d, { '': { form: { height: 5 } } }).corrections.map((c) => [c.path, c.reason]), [['.form.height', 'not part of a design']]);
});
test('hostile changes', () => {
  const d = normaliseDesign(defaultDesign());
  for (const bad of [null, [], 'tall', 7]) assert.throws(() => applyPatch(d, bad), TypeError);
  applyPatch(d, JSON.parse('{"__proto__": {"polluted": 1}, "form": {"constructor": {"x": 1}}}'));
  assert.equal({}.polluted, undefined);
  let deep = {}; const top = deep; for (let i = 0; i < 10_000; i++) deep = deep.a = {};
  const t = performance.now();
  applyPatch(d, { form: top });
  assert.ok(performance.now() - t < 200);
});
test('valueAt and setAt read and write a dotted path, and an asset by its whole id', () => {
  const d = { form: { height: 1, morph: null }, assets: { 'user:a.b': { kind: 'recipe' } } };
  assert.equal(valueAt(d, 'form.height'), 1);
  assert.equal(valueAt(d, 'form.morph'), null);
  assert.deepEqual(valueAt(d, 'assets.user:a.b'), { kind: 'recipe' });
  for (const path of ['form.morph.map', 'form.height.mm', 'form.toString', 'nope.at.all']) assert.equal(valueAt(d, path), undefined, path);
  assert.equal(valueAt(null, 'form'), undefined);
  setAt(d, 'form.morph.map', 'facets');
  setAt(d, 'layers.seam.angleDeg', 90);
  setAt(d, 'assets.user:a.b', undefined);
  setAt(d, 'rules.supportRatio', undefined);
  setAt(d, '__proto__.polluted', true);
  assert.deepEqual(d, { form: { height: 1, morph: { map: 'facets' } }, assets: {}, layers: { seam: { angleDeg: 90 } } });
  assert.equal({}.polluted, undefined);
});
test('leafDiff groups a Pattern that came or went', () => {
  const a = normaliseDesign(defaultDesign()); const b = knit();
  assert.deepEqual(leafDiff(a, b).map((x) => x.path), ['pattern']);
  assert.equal(leafDiff(a, b)[0].was, null);
});
test('null removes only a Pattern or a Morph; anything else stays as it was and says so', () => {
  const d = applyPatch(knit(), { form: { morph: { map: FACETS_MAP } } }).design;
  const cases = [
    [{ form: null }, 'form'], [{ layers: null }, 'layers'], [{ base: null }, 'base'], [{ finish: null }, 'finish'],
    [{ form: { height: null } }, 'form.height'], [{ form: { profile: null } }, 'form.profile'], [{ pattern: { drawing: null } }, 'pattern.drawing'],
  ];
  for (const [partial, path] of cases) {
    const out = applyPatch(d, partial);
    assert.deepEqual(out.design, d, path);
    assert.deepEqual(out.corrections.map((c) => [c.path, c.asked, c.reason]), [[path, null, 'cannot be removed (only pattern and form.morph can be null)']], path);
  }
  assert.equal(applyPatch(d, { form: { height: null } }).corrections[0].made, d.form.height);
  assert.equal(applyPatch(d, { form: { morph: null } }).design.form.morph, null);
  assert.equal(applyPatch(d, { pattern: null }).design.pattern, null);
});

// #52: a drawing sent again under the Pattern's own id and refused takes the Pattern with it, as a
// refused map takes its Morph (D116). The AI is told at `pattern` though its change did not name
// it, and the history says the Pattern went, not that its drawing was edited. It used to leave the
// Pattern naming a drawing that was gone: the pot printed plain, with the warning missingPattern.
test('a drawing sent again under the Pattern\'s own id and refused removes the Pattern, and says so (#52)', () => {
  const d = ownTile();
  const out = applyPatch(d, { assets: { 'user:tile': tile(['+-0', '0+']) } });
  assert.equal(out.design.pattern, null);
  assert.equal(out.design.assets['user:tile'], undefined);
  assert.deepEqual(out.corrections.map((c) => [c.path, c.made, c.reason]).sort(), [
    ['assets.user:tile', undefined, 'row 1 has 3 cells, row 2 has 2: every row needs the same number'],
    ['pattern', null, 'its drawing was refused, so the Pattern went with it; the correction for Drawings, maps and images says why'],
  ]);
  // What was asked is the Pattern as it was, so the AI can send it again with a drawing that reads.
  const pattern = out.corrections.find((c) => c.path === 'pattern');
  assert.deepEqual(pattern.asked, d.pattern);
  assert.match(correctionText(pattern), /^Asked Pattern \{"drawing":"user:tile",.*\}, made nothing: its drawing was refused, so the Pattern went with it; the correction for Drawings, maps and images says why$/);
  assert.deepEqual(describeChange(d, out.design), [{ part: 'pattern', lines: ['Pattern removed'] }]);
  assert.equal(computePreview(out.design, { library }).warnings.some((w) => w.id === 'missingPattern'), false);
});

test('a drawing sent again under the Pattern\'s own id that reads is an edit, and the Pattern stays (#52)', () => {
  const d = ownTile();
  const out = applyPatch(d, { assets: { 'user:tile': tile(['+-0', '0+-', '-0+']) } });
  assert.deepEqual(out.corrections, []);
  assert.deepEqual(out.design.pattern, d.pattern);
  assert.equal(out.design.assets['user:tile'].recipe.rows, 3);
  assert.deepEqual(describeChange(d, out.design), [{ part: 'pattern', lines: ['Pattern drawing edited'] }]);
});
