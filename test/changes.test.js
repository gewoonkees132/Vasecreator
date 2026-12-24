import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedParts, describeChange } from '../core/changes.js';
import { controlSize, defaultDesign, deleteKnot, insertKnot, moveKnot, setHeight, setWidth } from '../core/design.js';
import { newPattern } from '../core/layer-pattern.js';
import { FACETS_MAP, newMorph } from '../core/morph.js';
import { formatNumber, withUnit } from '../core/fields.js';

const base = () => defaultDesign();
const edit = (fn) => { const a = base(); const b = base(); fn(b); return [a, b]; };

test('height alone is one shape line', () => {
  const [a, b] = edit((d) => setHeight(d, 200));
  assert.deepEqual(changedParts(a, b), ['shape']);
  assert.deepEqual(describeChange(a, b), [{ part: 'shape', lines: ['Height 170 → 200 mm'] }]);
});
test('a pattern arriving, changing and going', () => {
  const [a, b] = edit((d) => { d.pattern = newPattern(d, 'lib:knit@1'); });
  assert.deepEqual(describeChange(a, b, { drawingName: () => 'Knit' }), [{ part: 'pattern', lines: ['Pattern: Knit'] }]);
  assert.deepEqual(describeChange(a, b), [{ part: 'pattern', lines: ['Pattern added'] }]);
  assert.deepEqual(describeChange(b, a), [{ part: 'pattern', lines: ['Pattern removed'] }]);
  const c = structuredClone(b); c.pattern.depthMm = 4;
  assert.deepEqual(describeChange(b, c), [{ part: 'pattern', lines: ['Depth 5.33 → 4 mm'] }]);
});
test('options, angles, points', () => {
  assert.deepEqual(describeChange(...edit((d) => { d.form.profile.interp = 'linear'; }))[0].lines, ['Curve Smooth → Angular']);
  assert.deepEqual(describeChange(...edit((d) => { d.form.twist.degrees = 90; }))[0].lines, ['Twist 0 → 90°']);
  assert.deepEqual(describeChange(...edit((d) => { moveKnot(d, 1, { r: 70 }); }))[0].lines, ['Point moved']);
  assert.deepEqual(describeChange(...edit((d) => { insertKnot(d, { z: 90 }); }))[0].lines, ['Point added']);
  assert.deepEqual(describeChange(...edit((d) => { deleteKnot(d, 1); }))[0].lines, ['Point removed']);
});
test('rules go with their part, meta with none', () => {
  assert.deepEqual(describeChange(...edit((d) => { d.rules.restShare = 0.5; })), [{ part: 'shape', lines: ['Bead resting 25 → 50 %'] }]);
  assert.deepEqual(changedParts(...edit((d) => { d.meta.name = 'Other'; })), []);
});
test('a new name or description is said in a group of its own, with no part (#53)', () => {
  const [a, b] = edit((d) => { d.meta.name = 'Tall bud vase'; });
  assert.deepEqual(describeChange(a, b), [{ part: null, lines: ['Name: Tall bud vase'] }]);
  assert.deepEqual(changedParts(a, b), []);
  assert.deepEqual(describeChange(...edit((d) => { d.meta.description = 'For one stem'; })), [{ part: null, lines: ['Description changed'] }]);
  // After the parts; the name before the description, as the catalogue has them.
  const [c, e] = edit((d) => { d.meta.description = 'For one stem'; d.meta.name = 'Tall bud vase'; d.form.twist.degrees = 30; });
  assert.deepEqual(describeChange(c, e), [{ part: 'shape', lines: ['Twist 0 → 30°'] }, { part: null, lines: ['Name: Tall bud vase', 'Description changed'] }]);
  // The rest of meta says nothing; a design that was never normalised can lose its name.
  assert.deepEqual(describeChange(...edit((d) => { d.meta.saved = 1; })), []);
  assert.deepEqual(describeChange({ meta: { name: 'Pot' } }, { meta: {} }), [{ part: null, lines: ['Name changed'] }]);
  assert.deepEqual(describeChange({ meta: { name: 'Pot' } }, { meta: { name: '   ' } }), [{ part: null, lines: ['Name changed'] }]);
  assert.deepEqual(describeChange({ meta: { name: 'Pot' } }, { meta: { name: ' Tall bud vase ' } }), [{ part: null, lines: ['Name: Tall bud vase'] }]);
});

// W27 and W28 of the words review: a line says a setting the way its field in the panel shows it.
test('the six shares the panel shows in % read in %, and Shape\'s Depth in mm (W27, W28)', () => {
  const both = () => {
    const d = base();
    d.pattern = newPattern(d, 'lib:knit@1');
    d.form.morph = newMorph(FACETS_MAP, null);
    return d;
  };
  const line = (fn) => { const a = both(); const b = both(); fn(b); return describeChange(a, b).flatMap((x) => x.lines); };
  assert.deepEqual(line((d) => { d.rules.restShare = 0.3; }), ['Bead resting 25 → 30 %']);
  assert.deepEqual(line((d) => { d.rules.supportRatio = 0.8; }), ['Hangs free from 70 → 80 %']);
  assert.deepEqual(line((d) => { d.rules.curveRatio = 0.6; }), ['Tightest curve 50 → 60 %']);
  assert.deepEqual(line((d) => { d.form.plan.cornerRounding = 0.3; }), ['Corner rounding 0 → 30 %']);
  assert.deepEqual(line((d) => { d.pattern.fade.amount = 0.5; }), ['Fade amount 100 → 50 %']);
  assert.deepEqual(line((d) => { d.form.morph.facets.irregularity = 0.6; }), ['Irregularity 50 → 60 %']);
  // Depth, front to back: the design keeps a share of the width; the line says the mm of Shape's Depth field.
  const [a, b] = edit((d) => { setWidth(d, 124); d.form.plan.depthRatio = 0.8; });
  setWidth(a, 124);
  assert.deepEqual(describeChange(a, b), [{ part: 'shape', lines: ['Depth 124 → 99.2 mm'] }]);
  const [c, e] = edit((d) => { d.form.plan.depthRatio = 0.6; });
  assert.deepEqual(describeChange(c, e)[0].lines, [`Depth ${Math.round(controlSize(c).depthMm * 10) / 10} → ${Math.round(controlSize(e).depthMm * 10) / 10} mm`]);
  // A design that was never normalised has no outline to measure: its share, as it is.
  assert.deepEqual(describeChange({ form: { plan: { depthRatio: 1 } } }, { form: { plan: { depthRatio: 0.8 } } })[0].lines, ['Depth 1 → 0.8']);
});

test('two parts, in the journey\'s order, and long lists are cut', () => {
  const [a, b] = edit((d) => { d.base.hole.diameter = 20; d.form.twist.degrees = 30; });
  assert.deepEqual(describeChange(a, b).map((x) => x.part), ['shape', 'base']);
  const [c, e] = edit((d) => { Object.assign(d.layers, { beadWidthMm: 6, layerHeightMm: 3 }); Object.assign(d.layers.seam, { rampPoints: 6, position: 'fixed', angleDeg: 90 }); });
  assert.deepEqual(describeChange(c, e)[0].lines, ['Bead width 8 → 6 mm', 'Layer height 5 → 3 mm', 'Seam ramp 4 → 6', 'and 2 more']);
});
test('designs that were never normalised', () => {
  assert.deepEqual(changedParts({ form: { height: 100 } }, { form: { height: 120 } }), ['shape']);
  assert.deepEqual(changedParts({ form: { height: 100 } }, { form: { height: 100 } }), []);
});
test('points that only follow the height say nothing of their own', () => {
  const a = base();
  const b = structuredClone(a);
  setHeight(b, 340);
  const ratio = 340 / a.form.height;
  assert.deepEqual(b.form.profile.knots.map((k) => k.r), a.form.profile.knots.map((k) => k.r));
  assert.ok(b.form.profile.knots.every((k, i) => Math.abs(k.z - a.form.profile.knots[i].z * ratio) < 1e-6));
  assert.deepEqual(describeChange(a, b), [{ part: 'shape', lines: ['Height 170 → 340 mm'] }]);
  moveKnot(b, 1, { r: 70 });
  assert.deepEqual(describeChange(a, b)[0].lines, ['Height 170 → 340 mm', 'Points changed']);
});
test('drawings: a switch, an edit, and a new one that is not an edit', () => {
  const [a, b] = edit((d) => { d.pattern = newPattern(d, 'lib:knit@1'); });
  const c = structuredClone(b); c.pattern.drawing = 'lib:other@1';
  assert.deepEqual(describeChange(b, c, { drawingName: () => 'Other' }), [{ part: 'pattern', lines: ['Pattern: Other'] }]);
  const d = structuredClone(b); d.assets['user:x'] = { name: 'Mine', cells: [1] };
  assert.deepEqual(describeChange(b, d), [{ part: 'pattern', lines: ['Pattern drawing edited'] }]);
  const e = structuredClone(d); e.assets['user:x'].cells = [2];
  assert.deepEqual(describeChange(d, e), [{ part: 'pattern', lines: ['Pattern drawing edited'] }]);
  const f = structuredClone(b); f.pattern.drawing = 'user:x'; f.assets['user:x'] = { name: 'Mine', cells: [1] };
  assert.deepEqual(describeChange(b, f), [{ part: 'pattern', lines: ['Pattern: Mine'] }]);
  assert.deepEqual(describeChange(a, a), []);
});
// #52: the Pattern's own drawing that goes with the Pattern (refused, or taken off with it in the
// app) is said by "Pattern removed"; one that stays, changed, is still an edit.
test('a drawing that goes with its Pattern is not an edit (#52)', () => {
  const [, b] = edit((d) => { d.assets['user:x'] = { name: 'Mine', cells: [1] }; d.pattern = newPattern(d, 'user:x'); });
  const gone = structuredClone(b); gone.pattern = null; delete gone.assets['user:x'];
  assert.deepEqual(describeChange(b, gone), [{ part: 'pattern', lines: ['Pattern removed'] }]);
  const kept = structuredClone(b); kept.pattern = null; kept.assets['user:x'].cells = [2];
  assert.deepEqual(describeChange(b, kept), [{ part: 'pattern', lines: ['Pattern removed', 'Pattern drawing edited'] }]);
});
test('a part says each line once, however many drawings or maps changed, and three lines whole', () => {
  const a = base();
  for (const id of ['user:x', 'user:y', 'map:p', 'map:q', 'map:r', 'map:s']) a.assets[id] = { name: 'Mine', rows: ['01'] };
  const b = structuredClone(a);
  for (const id of ['user:x', 'user:y', 'map:p', 'map:q']) b.assets[id].rows = ['10'];
  for (const id of ['map:r', 'map:s']) delete b.assets[id];
  for (const id of ['map:t', 'map:u']) b.assets[id] = { name: 'New', rows: ['55'] };
  assert.deepEqual(describeChange(a, b), [
    { part: 'shape', lines: ['Morph map edited', 'Morph map removed', 'Morph map added'] },
    { part: 'pattern', lines: ['Pattern drawing edited'] },
  ]);
});
test('a morph arriving and going, and booleans', () => {
  const [a, b] = edit((d) => { d.form.morph = { map: 'lib:wave@1' }; });
  assert.deepEqual(describeChange(a, b, { drawingName: () => 'Wave' }), [{ part: 'shape', lines: ['Morph: Wave'] }]);
  assert.deepEqual(describeChange(b, a), [{ part: 'shape', lines: ['Morph removed'] }]);
  assert.deepEqual(describeChange(...edit((d) => { d.base.outline = !d.base.outline; }))[0].lines, [`Outline ${base().base.outline ? 'off' : 'on'}`]);
});
test('a morph is named by the app, else by its drawing, else by its id', () => {
  const [a, b] = edit((d) => { d.form.morph = { map: 'lib:facets@1' }; });
  assert.deepEqual(describeChange(a, b), [{ part: 'shape', lines: ['Morph: Facets'] }]);
  const lobes = structuredClone(a); lobes.form.morph = { map: 'lib:lobes@1' };
  const swirl = structuredClone(a); swirl.form.morph = { map: 'lib:swirl@1' };
  assert.deepEqual(describeChange(lobes, swirl), [{ part: 'shape', lines: ['Morph: Swirl'] }]);
  const image = structuredClone(a); image.form.morph = { map: 'img:x' }; image.assets['img:x'] = { name: 'Photo' };
  assert.deepEqual(describeChange(a, image), [{ part: 'shape', lines: ['Morph: Photo'] }]);
  const odd = structuredClone(a); odd.form.morph = { map: 'img:y' };
  assert.deepEqual(describeChange(a, odd, { drawingName: () => 'Named' }), [{ part: 'shape', lines: ['Morph: Named'] }]);
  assert.deepEqual(describeChange(a, odd), [{ part: 'shape', lines: ['Morph: img:y'] }]);
});
test('one formatter: two decimals, units joined as the field says', () => {
  assert.equal(formatNumber(5.3333), '5.33');
  assert.equal(formatNumber(-0.004), '0');
  assert.equal(withUnit(90, '°'), '90°');
  assert.equal(withUnit(6, ''), '6');
  assert.equal(withUnit(6), '6');
  assert.equal(withUnit(6, 'mm'), '6 mm');
});
