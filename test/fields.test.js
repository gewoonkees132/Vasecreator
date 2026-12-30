import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { FIELDS, choicesOf, fieldAt, leafPaths, leavesOf, partOf } from '../core/fields.js';
import { DESIGN_VERSION, INTERPS, LIMITS, SEAM_POSITIONS, SEAM_STYLES, normaliseDesign } from '../core/design.js';
import { newPattern } from '../core/layer-pattern.js';
import { FACETS_MAP } from '../core/morph.js';
import { PRINTER_LIMITS } from '../core/printer.js';
import { SIZE_AXES } from '../ui/size-fit.js';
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
// A name the core doesn't have would leave its control without a range, and no error to say so.
test('every limit the controls read is one the core has', () => {
  let read = 0;
  const has = (limits, key, file) => {
    for (const k of ['min', 'max', 'step']) assert.ok(Number.isFinite(limits[key]?.[k]), `${file} reads ${key}.${k}`);
    read += 1;
  };
  const ui = new URL('../ui/', import.meta.url);
  for (const file of readdirSync(ui, { recursive: true }).filter((name) => name.endsWith('.js'))) {
    const code = readFileSync(new URL(file, ui), 'utf8');
    for (const [, key] of code.matchAll(/\bLIMITS\.(\w+)/g)) has(LIMITS, key, file);
    // The print panel's name for PRINTER_LIMITS.
    if (file === 'print.js') for (const [, key] of code.matchAll(/\bL\.(\w+)/g)) has(PRINTER_LIMITS, key, file);
  }
  for (const axis of Object.keys(SIZE_AXES)) has(LIMITS, axis, 'chips.js');
  assert.ok(read > 50, `only ${read} limits found`);
});
// Most are asked for when a part mounts, where a path the catalogue doesn't have would leave the part empty.
test('every choice the controls take from the catalogue is an option field, each value with its label', () => {
  assert.deepEqual(choicesOf('form.plan.footprint'), [{ value: 'circle', label: 'Circle' }, { value: 'rectangle', label: 'Rectangle' }]);
  // The phone has less room for a word.
  assert.deepEqual(choicesOf('layers.seam.position', { fixed: 'Fixed' }).map((c) => c.label), ['Fixed', 'Follows twist', 'Hidden']);
  const ui = new URL('../ui/', import.meta.url);
  const paths = new Set(readdirSync(ui, { recursive: true }).filter((name) => name.endsWith('.js'))
    .flatMap((file) => [...readFileSync(new URL(file, ui), 'utf8').matchAll(/\bchoicesOf\('([^']+)'/g)].map((m) => m[1])));
  for (const path of paths) {
    assert.equal(fieldAt(path)?.type, 'option', path);
    assert.deepEqual(choicesOf(path).map((c) => c.value), [...fieldAt(path).options], path);
    for (const c of choicesOf(path)) assert.ok(c.label, `${path} ${c.value}`);
  }
  assert.equal(paths.size, FIELDS.filter((f) => f.type === 'option').length, 'every option field has a control');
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
test('leavesOf gives each leaf its value and keeps its keys apart', () => {
  const knots = [{ z: 0, r: 1 }];
  const drawing = { kind: 'recipe' };
  const design = {
    'form.height': 5,
    form: { height: 1, profile: { knots }, morph: null, assets: { a: { b: 3 } } },
    assets: { 'user:a.b': drawing },
    '': { height: 2 },
  };
  assert.deepEqual(leavesOf(design), [
    { keys: ['form.height'], value: 5 },
    { keys: ['form', 'height'], value: 1 },
    { keys: ['form', 'profile', 'knots'], value: knots },
    { keys: ['form', 'morph'], value: null },
    { keys: ['form', 'assets', 'a', 'b'], value: 3 },
    { keys: ['assets', 'user:a.b'], value: drawing },
    { keys: ['', 'height'], value: 2 },
  ]);
  assert.deepEqual(leafPaths({ '': { height: 2 } }), ['.height'], 'an empty key is not the field it stands before');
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
