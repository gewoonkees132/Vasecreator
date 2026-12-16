import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, fieldAt, leafPaths, partOf } from '../core/fields.js';
import { DESIGN_VERSION, INTERPS, LIMITS, SEAM_POSITIONS, SEAM_STYLES, normaliseDesign } from '../core/design.js';
import { newPattern } from '../core/layer-pattern.js';
import { FACETS_MAP } from '../core/morph.js';
import { presets } from './support/fixtures.js';

const full = () => {
  const d = normaliseDesign(presets[0]);
  d.pattern = newPattern(d, 'lib:knit@1');
  d.form.morph = { map: FACETS_MAP };
  return normaliseDesign(d);
};

test('every leaf of a full design is in the catalogue, and nothing else is', () => {
  const paths = new Set(leafPaths(full()).filter((p) => !p.startsWith('meta.')));
  for (const p of paths) assert.equal(fieldAt(p)?.path, p, p);
  for (const f of FIELDS) if (f.part) assert.ok(paths.has(f.path), f.path);
});
test('limits and option lists are the core\'s own', () => {
  for (const f of FIELDS) if (f.limit) assert.ok(LIMITS[f.limit], f.path);
  assert.equal(fieldAt('form.profile.interp').options, INTERPS);
  assert.equal(fieldAt('layers.seam.position').options, SEAM_POSITIONS);
  assert.equal(fieldAt('layers.seam.style').options, SEAM_STYLES);
  for (const f of FIELDS) if (f.type === 'option') assert.deepEqual(Object.keys(f.optionLabels), [...f.options], f.path);
  assert.ok(fieldAt('version').about.includes(`version, ${DESIGN_VERSION} for`), 'the version field names the design version of now');
});
test('parts', () => {
  assert.equal(partOf('form.profile.knots'), 'shape');
  assert.equal(partOf('rules.supportRatio'), 'pattern');
  assert.equal(partOf('finish.walls'), 'print');
  assert.equal(partOf('assets.user:abc'), 'pattern');
  assert.equal(partOf('assets.img:0123456789abcdef'), 'shape');
  assert.equal(partOf('meta.name'), null);
  assert.equal(partOf('form.colour'), 'shape');
  assert.equal(partOf('nonsense'), null);
});
test('leafPaths stops at points and at each asset', () => {
  assert.deepEqual(leafPaths({ form: { height: 1, profile: { knots: [{ z: 0, r: 1 }] } }, assets: { 'user:a': { kind: 'recipe' } } }),
    ['form.height', 'form.profile.knots', 'assets.user:a']);
});
test('leafPaths bounds hostile depth', () => {
  let deep = { end: 1 };
  for (let i = 0; i < 10000; i += 1) deep = { a: deep };
  const paths = leafPaths({ meta: deep, form: { height: 1 } });
  assert.deepEqual(paths, ['meta.a.a.a.a.a', 'form.height']);
});
test('three labels are the screen\'s words, three keep the longer word', () => {
  assert.equal(fieldAt('pattern.density.by').label, 'Density as');
  assert.equal(fieldAt('form.morph.facets.stagger').label, 'Stagger rows');
  assert.equal(fieldAt('form.morph.facets.rimMm').label, 'Round rim');
  assert.equal(fieldAt('pattern.fade.amount').label, 'Fade amount');
  assert.equal(fieldAt('pattern.sits').label, 'Pattern sits');
  assert.equal(fieldAt('pattern.slant.perFacet').label, 'Slant per facet');
});
