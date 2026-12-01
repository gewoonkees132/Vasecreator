import { test } from 'node:test';
import assert from 'node:assert/strict';
import { correctionText, normaliseDesignReport } from '../core/corrections.js';
import { LIMITS, normaliseDesign } from '../core/design.js';
import { FIELDS } from '../core/fields.js';
import { FACETS_MAP } from '../core/morph.js';
import { presets } from './support/fixtures.js';

const one = (json, path) => normaliseDesignReport(json).corrections.find((c) => c.path === path);

test('the report\'s design is normaliseDesign\'s, and presets need no correction', () => {
  for (const p of presets) {
    const r = normaliseDesignReport(p);
    assert.deepEqual(r.design, normaliseDesign(p));
    assert.deepEqual(r.corrections, [], p.meta.name);
  }
  assert.deepEqual(normaliseDesignReport({}).corrections, []);
  assert.throws(() => normaliseDesignReport(null), TypeError);
});
test('limits', () => {
  assert.deepEqual(one({ form: { height: 5000 } }, 'form.height'), { path: 'form.height', asked: 5000, made: 3000, reason: 'at most 3000 mm' });
  assert.equal(one({ form: { height: 5 } }, 'form.height').reason, 'at least 20 mm');
  assert.deepEqual(one({ form: { height: 'tall' } }, 'form.height'), { path: 'form.height', asked: 'tall', made: 170, reason: 'not a number' });
});
test('a neck too thin for the bead', () => {
  const json = { form: { height: 170, profile: { knots: [{ z: 0, r: 42 }, { z: 128, r: 12 }, { z: 170, r: 39 }] } } };
  assert.deepEqual(normaliseDesignReport(json).corrections,
    [{ path: 'form.profile.knots.1.r', asked: 12, made: 16, reason: 'too thin for the bead: at least 16 mm (two bead widths)' }]);
});
test('the height wins over the points', () => {
  const json = { form: { height: 200, profile: { knots: [{ z: 0, r: 42 }, { z: 85, r: 60 }, { z: 170, r: 39 }] } } };
  assert.deepEqual(normaliseDesignReport(json).corrections.map((c) => [c.path, c.made, c.reason]), [
    ['form.profile.knots.1.z', 100, 'the points are spread over the height'],
    ['form.profile.knots.2.z', 200, 'the points are spread over the height'],
  ]);
});
test('the special cases', () => {
  assert.deepEqual(one({ base: { layers: 3 } }, 'base.layers'), { path: 'base.layers', asked: 3, made: 4, reason: 'base layers come in pairs' });
  assert.deepEqual(one({ layers: { seam: { angleDeg: 370 } } }, 'layers.seam.angleDeg'), { path: 'layers.seam.angleDeg', asked: 370, made: 10, reason: 'angles wrap at 360°' });
  assert.equal(one({ form: { profile: { interp: 'bezier' } } }, 'form.profile.interp').reason, 'one of: catmullRomCentripetal, monotone, linear');
  assert.equal(one({ finish: { walls: 3 } }, 'finish.walls').reason, '1 or 2 walls');
  assert.deepEqual(one({ form: { colour: 'red' } }, 'form.colour'), { path: 'form.colour', asked: 'red', made: undefined, reason: 'not part of a design' });
  assert.equal(one({ pattern: { depthMm: 3 } }, 'pattern').reason, 'a pattern needs a drawing');
});
test('every field with a limit explains itself', () => {
  for (const f of FIELDS.filter((x) => x.limit && !x.nullable)) {
    const json = {};
    f.path.split('.').reduce((o, k, i, all) => (o[k] = i === all.length - 1 ? LIMITS[f.limit].max * 10 + 1 : {}), json);
    const c = one(json, f.path);
    assert.ok(c, f.path);
    assert.notEqual(c.reason, 'not allowed here', f.path);
  }
});
test('the words', () => {
  assert.equal(correctionText({ path: 'form.height', asked: 5000, made: 3000, reason: 'at most 3000 mm' }), 'Asked Height 5000 mm, made 3000 mm: at most 3000 mm');
  assert.equal(correctionText({ path: 'form.profile.knots.1.r', asked: 12, made: 16, reason: 'too thin for the bead: at least 16 mm (two bead widths)' }),
    'Asked Points 12, made 16: too thin for the bead: at least 16 mm (two bead widths)');
});

// Beyond the brief's contract: the rest of the reasons table, one case each.
test('the rest of the reasons', () => {
  const pattern = (more) => ({ pattern: { drawing: 'lib:knit@1', ...more } });
  assert.equal(one(pattern({ depthMm: 7 }), 'pattern.depthMm').reason, 'at most two thirds of the bead width (5.33 mm)');
  assert.equal(one(pattern({ density: { spacingMm: 30 } }), 'pattern.density.spacingMm').reason, 'between half a bead width and three');
  assert.equal(one({ form: { height: 170 }, ...pattern({ toMm: 300 }) }, 'pattern.toMm').reason, 'inside the height, at least a layer apart');
  assert.equal(one(pattern({ slant: { cells: 1.3 } }), 'pattern.slant.cells').reason, 'whole quarter cells');
  assert.equal(one(pattern({ slant: { cells: 9 } }), 'pattern.slant.cells').reason, 'at most 8');
  assert.equal(one({ layers: { seam: { rampPoints: 4.4 } } }, 'layers.seam.rampPoints').reason, 'a whole number');
  assert.equal(one({ rules: { restShare: 2 } }, 'rules.restShare').reason, 'at most 0.95');
  // The overhang limit in degrees went with the rest share (#10): it is no field any more.
  assert.equal(one({ rules: { overhangLimitDeg: 30 } }, 'rules.overhangLimitDeg').reason, 'not part of a design');
  assert.equal(one({ form: { morph: { map: FACETS_MAP, repeats: 2 } } }, 'form.morph.repeats').reason, 'facets need at least 3 around');
  assert.equal(one({ form: { morph: { map: 'lib:nothing@1' } } }, 'form.morph').reason, 'not a morph Vasecreator knows');
  assert.deepEqual(one({ assets: { 'user:x': { kind: 'recipe' } } }, 'assets.user:x'),
    { path: 'assets.user:x', asked: { kind: 'recipe' }, made: undefined, reason: 'not a drawing or image Vasecreator can read' });
  assert.equal(normaliseDesignReport({ pattern: null, form: { morph: null } }).corrections.length, 0);
});
test('points that cannot all be kept are one correction', () => {
  const crowded = { form: { height: 170, profile: { knots: [{ z: 0, r: 42 }, { z: 2, r: 40 }, { z: 170, r: 39 }] } } };
  assert.deepEqual(normaliseDesignReport(crowded).corrections.map((c) => [c.path, c.reason]),
    [['form.profile.knots', 'points closer than a layer apart are dropped']]);
  const many = { form: { height: 300, profile: { knots: Array.from({ length: 15 }, (_, i) => ({ z: i * 20, r: 40 })).concat({ z: 300, r: 40 }) } } };
  assert.equal(one(many, 'form.profile.knots').reason, 'at most 12 points');
  assert.equal(one(many, 'form.profile.knots').made.length, 12);
});
test('points out of order are compared with the point they became', () => {
  const json = { form: { height: 170, profile: { knots: [{ z: 170, r: 39 }, { z: 0, r: 42 }, { z: 85, r: 12 }] } } };
  assert.deepEqual(normaliseDesignReport(json).corrections,
    [{ path: 'form.profile.knots.2.r', asked: 12, made: 16, reason: 'too thin for the bead: at least 16 mm (two bead widths)' }]);
});
test('hostile shapes never make the report throw where normaliseDesign does not', () => {
  const nest = (depth) => {
    let v = 1;
    for (let i = 0; i < depth; i++) v = { a: v };
    return v;
  };
  const parsed = JSON.parse(`${'{"a":'.repeat(5000)}1${'}'.repeat(5000)}`);
  const inputs = [
    { 'form.profile.knots': [1] },
    { form: { 'profile.knots': [1] } },
    { 'assets.user:x': { kind: 'recipe' } },
    { form: { 'height': 5000, 'profile.interp': 'linear' } },
    parsed,
    { form: parsed },
    { form: { morph: nest(100000) } },
    { pattern: nest(100000) },
    { assets: { 'user:x': nest(100000) } },
    { form: { profile: { knots: [nest(100000)] } } },
    { form: 5 }, { pattern: 5 }, { assets: 'x' }, { assets: [] },
  ];
  for (const json of inputs) {
    const r = normaliseDesignReport(json);
    assert.deepEqual(r.design, normaliseDesign(json));
    for (const c of r.corrections) assert.equal(typeof correctionText(c), 'string');
  }
  const dotted = (json, path) => assert.equal(one(json, path).reason, 'not part of a design', path);
  dotted(inputs[0], 'form.profile.knots');
  dotted(inputs[1], 'form.profile.knots');
  dotted(inputs[2], 'assets.user:x.kind');
  dotted(inputs[3], 'form.profile.interp');
  assert.equal(one(inputs[3], 'form.height').reason, 'at most 3000 mm');
  assert.equal(one(parsed, 'a.a.a.a.a.a').made, undefined);
  assert.equal(one({ pattern: 5 }, 'pattern').reason, 'a pattern needs a drawing');
  assert.equal(one({ form: 5 }, 'form').reason, 'not part of a design');
});
