// Facets (D69), Slant (D70), Slant per facet (D71) and the seam with Slant
// (D72): docs/design/v2-recreate-vases.md.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normaliseDesign } from '../core/design.js';
import { normaliseDesignReport } from '../core/corrections.js';
import { FACETS_DEFAULTS, createFacets, createMorph } from '../core/morph.js';
import { buildToolpath, createWallModel, KIND, TOP_STOP_BEADS } from '../core/toolpath.js';
import { computePreview } from '../core/engine.js';
import { cylinder, library, linearDesign, presets } from './support/fixtures.js';

const TAU = 2 * Math.PI;

/** An egg-shaped pot (it bulges, so its rows of facets need no extra lean) with the Facets morph. */
function faceted(facets = {}, morph = {}) {
  const d = defaultDesign();
  d.form.height = 300;
  d.form.profile = {
    interp: 'catmullRomCentripetal', tension: 0.5, cornerMm: 0,
    knots: [{ z: 0, r: 60 }, { z: 100, r: 90 }, { z: 200, r: 95 }, { z: 300, r: 80 }],
  };
  d.form.morph = { map: 'lib:facets@1', softnessMm: 0, strengthMm: 16, repeats: 6, blend: 1, facets: { ...FACETS_DEFAULTS, rimMm: 0, ...facets }, ...morph };
  return normaliseDesign(d);
}

const point = (radius, z, u) => [radius * Math.cos(TAU * u), radius * Math.sin(TAU * u), z];

test('normalising keeps a Facets layout only for Facets, with at least three around', () => {
  const d = defaultDesign();
  d.form.morph = { map: 'lib:facets@1', repeats: 1, facets: { rows: 40, stagger: 'yes', irregularity: -2, seed: 3.6, rimMm: 500 } };
  const m = normaliseDesign(d).form.morph;
  assert.equal(m.repeats, 3);
  assert.deepEqual(m.facets, { rows: 8, stagger: true, irregularity: 0, seed: 4, rimMm: 300 });
  d.form.morph = { map: 'lib:lobes@1', facets: { rows: 2 } };
  assert.equal('facets' in normaliseDesign(d).form.morph, false);
  d.form.morph = { map: 'lib:facets@1' };
  assert.deepEqual(normaliseDesign(d).form.morph.facets, { ...FACETS_DEFAULTS });
});

test('a regular facet on a straight wall is a flat face whose edges sit on the wall', () => {
  const r = 100;
  const f = createFacets(() => r, 300, { around: 6, rows: 1, stagger: false, irregularity: 0, seed: 0, rimMm: 0, softnessMm: 0, blend: 1 });
  const inset = Math.cos(Math.PI / 6);
  for (const u of [0, 0.01, 0.03, 0.06]) {
    assert.ok(Math.abs(r + f.at(150, u) - (inset * r) / Math.cos(TAU * u)) < 1e-9, `flat at u ${u}`);
  }
  assert.ok(Math.abs(f.at(150, 1 / 12)) < 1e-9, 'the edge lies on the wall');
  assert.equal(f.facetAt(150, 0.01), 0);
  assert.equal(f.facetAt(150, 0.16), 1);
});

test('rows of facets on a straight wall stay rows (they lean like a barrel)', () => {
  const f = createFacets(() => 100, 300, { around: 6, rows: 3, stagger: true, irregularity: 0, seed: 0, rimMm: 0, softnessMm: 0, blend: 1 });
  // Each row's middle belongs to that row, at its own facet's centre.
  assert.equal(Math.floor(f.facetAt(50, 0) / 6), 0);
  assert.equal(Math.floor(f.facetAt(150, 1 / 12) / 6), 1);
  assert.equal(Math.floor(f.facetAt(250, 0) / 6), 2);
});

test('facets are flat on the shape: points of one face lie in one plane', () => {
  const d = faceted({ irregularity: 0.5, seed: 7 });
  const m = createMorph(d, { perimeterMm: 600 });
  const profile = createWallModel(d, library).profile;
  const face = m.facetAt(150, 0.02);
  const pts = [];
  for (let dz = -12; dz <= 12 && pts.length < 6; dz += 6) {
    for (let du = -0.012; du <= 0.012 && pts.length < 6; du += 0.008) {
      const z = 150 + dz;
      const u = 0.02 + du + dz * 1e-4;
      if (m.facetAt(z, u) === face) pts.push(point(profile.at(z) + m.at(z, u), z, u));
    }
  }
  assert.ok(pts.length >= 5, 'enough points in one face');
  // Three points not in a line (two at one height, one at another), then the rest.
  const a = pts[0];
  const b = pts[1];
  const c = pts.at(-1);
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
  const len = Math.hypot(...n);
  for (const p of pts.slice(2, -1)) {
    const dist = (n[0] * (p[0] - a[0]) + n[1] * (p[1] - a[1]) + n[2] * (p[2] - a[2])) / len;
    assert.ok(Math.abs(dist) < 1e-6, `off the plane by ${dist}`);
  }
});

test('Shuffle moves the facets, and the round rim fades them out', () => {
  const a = createMorph(faceted({ seed: 1, irregularity: 0.6 }), { perimeterMm: 600 });
  const b = createMorph(faceted({ seed: 2, irregularity: 0.6 }), { perimeterMm: 600 });
  let differ = 0;
  for (let k = 0; k < 50; k++) if (Math.abs(a.at(150, k / 50) - b.at(150, k / 50)) > 0.1) differ++;
  assert.ok(differ > 10);
  const rim = createMorph(faceted({ rimMm: 30 }), { perimeterMm: 600 });
  for (let k = 0; k < 20; k++) assert.ok(Math.abs(rim.at(300, k / 20)) < 1e-12);
});

/** A cylinder with vertical stripes ++-- and a Slant. */
function slanted(slant, extra = {}) {
  const d = cylinder({ height: 30, radius: 30, baseLayers: 0 });
  d.assets = { 'user:stripes': { kind: 'recipe', name: 'Stripes', recipe: { kind: 'bitmap', columns: 4, rows: 1, cells: '++--' } } };
  d.pattern = {
    drawing: 'user:stripes', depthMm: 1, density: { by: 'points', points: 64, spacingMm: 3 }, fromLayer: 1, toLayer: 20,
    fade: { shape: 'even', amount: 1 }, softenCells: 0, slant,
  };
  return normaliseDesign(Object.assign(d, extra));
}

test('Slant turns each layer round by its degrees, smoothly, and the drawing stays itself (#19)', () => {
  const d = slanted({ degrees: 3 });
  assert.deepEqual(d.pattern.slant, { degrees: 3, perFacet: false, toDegrees: 0 });
  const lp = createWallModel(d, library).pattern;
  const N = lp.nodes;
  for (const k of [0, 1, 2, 3, 5]) {
    const i = lp.first + k;
    assert.ok(Math.abs(lp.turn(i) - (3 * k) / 360) < 1e-12, `layer +${k} turns ${3 * k}°`);
    // Node j of a layer is node j of the first, turned round.
    for (let j = 0; j < N; j++) assert.ok(Math.abs(lp.at(i, j / N + lp.turn(i)) - lp.at(lp.first, j / N)) < 1e-12, `layer +${k}, node ${j}`);
  }
  // Within ±8° a layer.
  assert.deepEqual(slanted({ degrees: 30.13, toDegrees: -0.33 }).pattern.slant, { degrees: 8, perFacet: false, toDegrees: -0.33 });
});

test('the toolpath prints the turned nodes: stripes are straight lines, not stairs (#19)', () => {
  for (const deg of [1, -2.5, 8]) {
    const d = slanted({ degrees: deg });
    const tp = buildToolpath(d, library);
    const lp = tp.model.pattern;
    const N = lp.nodes;
    for (let i = lp.first + 1; i <= lp.last; i += 3) {
      // Every node of the layer stands deg × k further round than the first layer's: no rounding to cells.
      let nodes = 0;
      for (let p = tp.layerStarts[i]; p < tp.layerStarts[i + 1]; p++) {
        if (!tp.nodes[p] || tp.kinds[p] !== KIND.outer) continue;
        let u = Math.atan2(tp.path[3 * p + 1], tp.path[3 * p]) / TAU - (deg * (i - lp.first)) / 360;
        const x = u * N;
        assert.ok(Math.abs(x - Math.round(x)) < 1e-6, `${deg}°, layer ${i}: a node ${x - Math.round(x)} cells off`);
        nodes++;
      }
      // Planar's top layer stops TOP_STOP_BEADS bead widths before its seam (D129), round the 30 mm radius.
      const stopped = i === tp.layerZ.length - 1 ? Math.ceil((TOP_STOP_BEADS * d.layers.beadWidthMm * N) / (TAU * 30)) : 0;
      assert.ok(nodes >= N - 1 - stopped, `${deg}°, layer ${i}: ${nodes} nodes`);
    }
  }
});

test('every slant from −8° to 8° leans differently, the 2-cell rib too (#19)', () => {
  const rib = library.layerPatterns.find((p) => p.recipe.columns === 2);
  assert.ok(rib, 'a starter two cells wide');
  const seen = [];
  for (let deg = -8; deg <= 8; deg += 0.5) {
    const d = normaliseDesign({ ...structuredClone(presets[0]), pattern: { drawing: rib.id, slant: { degrees: deg } } });
    const tp = buildToolpath(d, library);
    const lp = tp.model.pattern;
    const i = lp.first + 6;
    // The angle of the layer's first node past its seam column.
    seen.push(tp.seams[i] - tp.seams[lp.first]);
  }
  for (let a = 0; a < seen.length; a++) {
    for (let b = a + 1; b < seen.length; b++) {
      let du = seen[a] - seen[b];
      du -= Math.round(du);
      assert.ok(Math.abs(du) > 1e-3, `${-8 + a / 2}° and ${-8 + b / 2}° lean alike`);
    }
  }
});

test('the seam turns with the drawing: one line along it, no sideways step (#19, D72)', () => {
  for (const deg of [3, -3, 8]) {
    const d = slanted({ degrees: deg });
    const tp = buildToolpath(d, library);
    const lp = tp.model.pattern;
    for (let i = lp.first; i <= lp.last; i++) {
      let du = tp.seams[i] - tp.seams[lp.first] - (deg * (i - lp.first)) / 360;
      du -= Math.round(du);
      assert.ok(Math.abs(du) < 1e-9, `${deg}°, layer ${i}: the seam is ${du} off the line`);
      // Every layer starts on the same column of the drawing, turned.
      const x = (tp.seams[i] - lp.turn(i)) * lp.nodes;
      assert.ok(Math.abs(x - Math.round(x)) < 1e-6, `${deg}°, layer ${i}: the seam is on a node`);
    }
  }
});

test('a slant saved in cells opens as the degrees that lean as far (#19)', () => {
  // 64 nodes round: one cell a layer is 5.625°, a quarter cell 1.41°; two cells would be 11.25°, held to 8°.
  for (const [cells, deg] of [[1, 5.63], [-0.25, -1.41], [2, 8]]) {
    const old = slanted({ cells, perFacet: false, toCells: 0 });
    assert.equal(old.pattern.slant.degrees, deg, `${cells} cells`);
    assert.equal(old.pattern.slant.toDegrees, 0);
  }
  // From a file of version 6, with no correction for the cells.
  const v6 = { ...slanted({ degrees: 0 }), version: 6 };
  v6.pattern = { ...v6.pattern, slant: { cells: 1, perFacet: false, toCells: 0 } };
  const { design, corrections } = normaliseDesignReport(v6);
  assert.equal(design.pattern.slant.degrees, 5.63);
  assert.deepEqual(corrections.filter((c) => c.path.startsWith('pattern.slant')), []);
  // A drawing of the library is not in the design, so its nodes are what the density asks for: one every
  // 5 mm on the average layer of this cone, 328 mm round, is 66, where its lowest layer has 31.
  const cone = { ...linearDesign([[0, 20], [60, 80]]), version: 6 };
  cone.pattern = { drawing: 'lib:knit@1', density: { by: 'spacing', spacingMm: 5, points: 96 }, fromMm: 0, toMm: 60, slant: { cells: 1, perFacet: false, toCells: 0 } };
  assert.equal(normaliseDesign(cone).pattern.slant.degrees, 5.45);
  // A pot that is all base has no wall to measure, so its rim counts, 283 mm round: 57 nodes.
  const dish = { ...linearDesign([[0, 20], [30, 45]], { base: { layers: 20 } }), version: 6, pattern: cone.pattern };
  assert.equal(normaliseDesign(dish).pattern.slant.degrees, 6.32);
});

test('Slant per facet gives each face its own slant, only with Facets', () => {
  const pot = faceted({ irregularity: 0.4 });
  pot.assets = { 'user:stripes': { kind: 'recipe', name: 'Stripes', recipe: { kind: 'bitmap', columns: 4, rows: 1, cells: '++--' } } };
  pot.pattern = {
    drawing: 'user:stripes', depthMm: 2, density: { by: 'spacing', points: 96, spacingMm: 3 }, fromLayer: 1, toLayer: 60,
    fade: { shape: 'even', amount: 1 }, softenCells: 0, slant: { degrees: -4, perFacet: true, toDegrees: 4 },
  };
  const d = normaliseDesign(pot);
  const model = createWallModel(d, library);
  const lp = model.pattern;
  assert.equal(lp.seamShift(lp.first + 10), 0, 'per facet the seam holds');
  // Two layers apart, the nodes of different faces moved by different amounts.
  const i = lp.first + 20;
  const shifts = new Set();
  const N = lp.nodes;
  for (let j = 0; j < N; j += 3) {
    const face = model.morph.facetAt((i + 0.5) * d.layers.layerHeightMm, j / N);
    shifts.add(face);
  }
  assert.ok(shifts.size >= 4, 'the layer crosses several faces');
  const even = normaliseDesign({ ...pot, pattern: { ...pot.pattern, slant: { degrees: -4, perFacet: false, toDegrees: 4 } } });
  const evenNodes = (dd) => { const l = createWallModel(dd, library).pattern; return Array.from({ length: N }, (_, j) => l.at(i, j / N)); };
  assert.notDeepEqual(evenNodes(d), evenNodes(even), 'per facet differs from even');
  // Without Facets the toggle does nothing: the even slant applies.
  const lobes = normaliseDesign({ ...pot, form: { ...pot.form, morph: { map: 'lib:lobes@1', softnessMm: 24, strengthMm: 4, repeats: 4, blend: 1 } } });
  const lobesEven = normaliseDesign({ ...lobes, pattern: { ...lobes.pattern, slant: { degrees: -4, perFacet: false, toDegrees: 4 } } });
  assert.deepEqual(evenNodes(lobes), evenNodes(lobesEven));
});

test('a faceted, slanted pot previews the same twice and has no lone spikes at facet edges', () => {
  const pot = faceted({ irregularity: 0.5 });
  pot.assets = { 'user:hatch': { kind: 'recipe', name: 'Hatch', recipe: { kind: 'bitmap', columns: 8, rows: 1, cells: '+++++---' } } };
  pot.pattern = {
    drawing: 'user:hatch', depthMm: 4, density: { by: 'spacing', points: 96, spacingMm: 2 }, fromLayer: 1, toLayer: 60,
    fade: { shape: 'even', amount: 1 }, softenCells: 0, slant: { degrees: -5, perFacet: true, toDegrees: 5 },
  };
  const d = normaliseDesign(pot);
  const a = computePreview(d, { library });
  const b = computePreview(d, { library });
  assert.deepEqual(a.positions, b.positions);
  const p = a.positions;
  const k = a.kinds;
  let reversals = 0;
  for (let i = 1; i < k.length - 1; i++) {
    if (k[i] !== KIND.outer || k[i + 1] !== KIND.outer) continue;
    const ax = p[3 * i] - p[3 * i - 3];
    const ay = p[3 * i + 1] - p[3 * i - 2];
    const bx = p[3 * i + 3] - p[3 * i];
    const by = p[3 * i + 4] - p[3 * i + 1];
    if ((ax * bx + ay * by) / Math.hypot(ax, ay) / Math.hypot(bx, by) < -0.5) reversals++;
  }
  assert.equal(reversals, 0);
});
