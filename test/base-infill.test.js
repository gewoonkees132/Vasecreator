// The floor (core/base-infill.js, docs/design/v2-base-infill.md): every
// infill has to cover it, on every footprint, with and without a hole.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_START_LAYERS, normaliseDesign } from '../core/design.js';
import { BASE_PATTERNS, basePairs, wholePairs } from '../core/base-infill.js';
import { KIND, buildToolpath } from '../core/toolpath.js';
import { emitGcode } from '../core/engine.js';
import { defaultPrinter, normalisePrinter } from '../core/printer.js';
import { MORPH_MAPS, newMorph } from '../core/morph.js';
import { cylinder, library, presets } from './support/fixtures.js';

const build = (raw, pattern, walls = 1) => {
  const design = normaliseDesign({ ...raw, base: { ...raw.base, pattern } });
  return { design, tp: buildToolpath(design, library, { walls }) };
};

const rectangle = (depthRatio, cornerRounding) => ({ footprint: 'rectangle', depthRatio, cornerRounding });
const shaped = (plan, hole = 0, rest = {}) => {
  const d = cylinder({ baseLayers: 4, radius: 40, ...rest });
  if (plan) d.form.plan = plan;
  d.base.hole.diameter = hole;
  return d;
};
const drape = presets.find((p) => p.form.morph);

const floors = [
  ['a round floor', cylinder({ baseLayers: 4 })],
  ['a round floor with a hole', shaped(null, 20)],
  ['an oval floor with a hole', shaped({ footprint: 'circle', depthRatio: 0.6, cornerRounding: 0 }, 12)],
  ['a rounded rectangle', shaped(rectangle(0.7, 0.3))],
  ['a square with a hole', shaped(rectangle(1, 0), 15)],
  ['two walls', shaped(null, 0, { walls: 2 }), 2],
  ['a twisted rounded rectangle', { ...shaped(rectangle(0.8, 0.2)), form: { ...shaped(rectangle(0.8, 0.2)).form, twist: { degrees: 90 } } }],
  ['a small floor', cylinder({ baseLayers: 4, radius: 8 })],
  ['a hole nearly as wide as the floor', shaped(null, 70)],
  ['a morphed outline', { ...structuredClone(drape), base: { ...drape.base, layers: 4 } }],
  ['a morphed outline with a hole', { ...structuredClone(drape), base: { ...drape.base, layers: 4, hole: { diameter: 20 } } }],
];

// The furthest any point of base layer k's floor is from a bead of that
// layer, in bead widths. Half a bead means the beads just meet. The floor is
// what lies inside the outer wall, or inside the wall of another `kind`.
function worstGap(design, tp, k, kind = KIND.outer) {
  const w = design.layers.beadWidthMm;
  const first = tp.layerStarts[k];
  const last = tp.layerStarts[k + 1];
  const beads = [];
  const ring = [];
  for (let p = first + 1; p < last; p++) {
    if (tp.kinds[p] !== KIND.none) beads.push([tp.path[3 * p - 3], tp.path[3 * p - 2], tp.path[3 * p], tp.path[3 * p + 1]]);
  }
  for (let p = first; p < last; p++) if (tp.kinds[p] === kind) ring.push([tp.path[3 * p], tp.path[3 * p + 1]]);
  const inside = (x, y) => {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  let reach = 0;
  for (const [x, y] of ring) reach = Math.max(reach, Math.abs(x), Math.abs(y));
  const hole = design.base.hole.diameter / 2;
  const grid = w / 3;
  let worst = 0;
  for (let x = -reach; x <= reach; x += grid) {
    for (let y = -reach; y <= reach; y += grid) {
      if (!inside(x, y) || (hole > 0 && Math.hypot(x, y) < hole + 0.02 * w)) continue;
      let best = Infinity;
      for (const [x0, y0, x1, y1] of beads) {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const l2 = dx * dx + dy * dy;
        const t = l2 ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2)) : 0;
        best = Math.min(best, Math.hypot(x - x0 - t * dx, y - y0 - t * dy));
      }
      worst = Math.max(worst, best);
    }
  }
  return worst / w;
}

for (const pattern of BASE_PATTERNS) {
  for (const [name, raw, walls = 1] of floors) {
    test(`${pattern}: ${name} is covered, flat, and printed without a jump`, () => {
      const { design, tp } = build(raw, pattern, walls);
      const w = design.layers.beadWidthMm;
      const h = design.layers.layerHeightMm;
      const nb = design.base.layers;
      const hole = design.base.hole.diameter / 2;
      for (let k = 0; k < nb; k++) {
        // Beads 0.9 of a bead width apart leave nothing further than 0.45
        // from one; where the path turns a sharp corner or a line ends on
        // the lap beside the ring it is a little more.
        const gap = worstGap(design, tp, k);
        assert.ok(gap < 0.56, `layer ${k}: a spot ${gap.toFixed(2)} bead widths from the nearest bead`);
        for (let p = tp.layerStarts[k]; p < tp.layerStarts[k + 1]; p++) {
          assert.equal(tp.path[3 * p + 2], (k + 1) * h, 'flat at the layer top');
          const x = tp.path[3 * p];
          const y = tp.path[3 * p + 1];
          assert.ok(Number.isFinite(x) && Number.isFinite(y));
          if (hole > 0 && tp.kinds[p] !== KIND.outer && tp.kinds[p] !== KIND.inner) {
            assert.ok(Math.hypot(x, y) >= hole + w / 2 - 1e-6, `layer ${k}: a bead runs into the hole`);
          }
          // Clay can't stop: the only moves without it are the short steps up.
          if (p > 0 && tp.kinds[p] === KIND.none) {
            const jump = Math.hypot(x - tp.path[3 * p - 3], y - tp.path[3 * p - 2]);
            assert.ok(jump < 1.5 * w, `layer ${k}: a jump of ${(jump / w).toFixed(2)} bead widths without clay`);
          }
        }
      }
      // The base ends on the ring, and the wall carries on from there.
      const end = tp.layerStarts[nb] - 1;
      assert.equal(tp.kinds[end], KIND.outer);
      assert.ok(Math.hypot(tp.path[3 * end + 3] - tp.path[3 * end], tp.path[3 * end + 4] - tp.path[3 * end + 1]) < 2 * w);
    });
  }
}

test('the infill is a design setting; anything unknown is the spiral', () => {
  const d = cylinder();
  assert.equal(normaliseDesign(d).base.pattern, 'spiral');
  for (const pattern of BASE_PATTERNS) assert.equal(normaliseDesign({ ...d, base: { ...d.base, pattern } }).base.pattern, pattern);
  assert.equal(normaliseDesign({ ...d, base: { ...d.base, pattern: 'sunburst' } }).base.pattern, 'spiral');
  // Rings went with D77: a design saved with them opens as the spiral.
  assert.equal(normaliseDesign({ ...d, base: { ...d.base, pattern: 'rings' } }).base.pattern, 'spiral');
});

test('base layers come in pairs: an odd count is rounded up, and a low pot keeps whole pairs', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 19, 20].map(basePairs), [0, 2, 2, 4, 4, 20, 20]);
  for (const [asked, got] of [[0, 0], [1, 2], [2, 2], [3, 4], [5, 6], [20, 20], [21, 20]]) {
    const d = cylinder();
    d.base.layers = asked;
    assert.equal(normaliseDesign(d).base.layers, got, `${asked} layers`);
  }
  // Four base layers asked of a pot three layers high: two print.
  assert.equal(wholePairs(4, 3), 2);
  assert.equal(wholePairs(4, 1), 0);
  const low = cylinder({ baseLayers: 4, height: 4.5 });
  assert.equal(build(low, 'spiral').tp.layerStarts.length > 2, true);
});

for (const pattern of BASE_PATTERNS) {
  for (const [name, raw, walls = 1] of floors) {
    test(`${pattern}: ${name}: every pair of layers starts and stops at the seam`, () => {
      const { design, tp } = build(raw, pattern, walls);
      const w = design.layers.beadWidthMm;
      const nb = design.base.layers;
      assert.equal(nb % 2, 0);
      const fixed = design.layers.seam.position === 'fixed' && design.form.twist.degrees === 0;
      for (let k = 0; k < nb; k += 2) {
        const first = tp.layerStarts[k];
        const last = tp.layerStarts[k + 2] - 1;
        // In from the ring at the seam, back out onto the ring at the seam.
        assert.equal(tp.kinds[first + 1], KIND.outer, `pair ${k / 2} starts on the ring`);
        assert.equal(tp.kinds[last], KIND.outer, `pair ${k / 2} ends on the ring`);
        const apart = Math.hypot(tp.path[3 * first] - tp.path[3 * last], tp.path[3 * first + 1] - tp.path[3 * last + 1]);
        // A seam that moves with the twist or hides along the wall moves a little from layer to layer.
        assert.ok(apart < (fixed ? 1e-6 : 2 * w), `pair ${k / 2} ends ${apart.toFixed(3)} mm from where it started`);
        // The first layer of the pair ends where the second one starts: a step up, no travel.
        const mid = tp.layerStarts[k + 1];
        const step = Math.hypot(tp.path[3 * mid] - tp.path[3 * mid - 3], tp.path[3 * mid + 1] - tp.path[3 * mid - 2]);
        // A twist turns the floor between the two layers, so its corners move.
        assert.ok(step < (fixed ? w : 1.5 * w), `pair ${k / 2}: ${step.toFixed(2)} mm between its two layers`);
      }
    });
  }
}

// The infill of every floor as it prints: how many beads it has over its layers, and how long they are together in mm.
// A path that goes the long way round a hole, or starts an arc beside it at the wrong end, still covers the floor.
// Three floors are here for this alone: short arcs beside a hole, a seam off the pot's axes, and dents that reach the hole.
const turned = shaped(null, 12);
turned.layers.seam.angleDeg = 70;
const lobed = shaped(null, 40);
lobed.form.morph = { ...newMorph('lib:lobes@1', null), strengthMm: 20, repeats: 3, blend: 1 };
const pathFloors = [
  ...floors,
  ['an oval floor with a small hole', shaped({ footprint: 'circle', depthRatio: 0.8, cornerRounding: 0 }, 8)],
  ['a round floor with a hole and its seam at 70°', turned],
  ['three deep lobes round a hole', lobed],
];
const paths = {
  'a round floor': { spiral: [2904, 4325.407], lines: [937, 4722.598] },
  'a round floor with a hole': { spiral: [4900, 7337.856], lines: [1703, 8000.203] },
  'an oval floor with a hole': { spiral: [3636, 5376.312], lines: [1291, 5131.465] },
  'a rounded rectangle': { spiral: [4852, 6883.837], lines: [1171, 7163.906] },
  'a square with a hole': { spiral: [6614, 9765.893], lines: [1771, 10119.278] },
  'two walls': { spiral: [4448, 6642.571], lines: [1171, 7057.746] },
  'a twisted rounded rectangle': { spiral: [5529, 7836.09], lines: [1399, 8283.95] },
  'a small floor': { spiral: [246, 342.039], lines: [246, 342.039] },
  'a hole nearly as wide as the floor': { spiral: [1694, 2538.389], lines: [1694, 2538.389] },
  'a morphed outline': { spiral: [1417, 5498.568], lines: [627, 6007.186] },
  'a morphed outline with a hole': { spiral: [1397, 5494.596], lines: [818, 6276.834] },
  'an oval floor with a small hole': { spiral: [4384, 6482.481], lines: [1342, 6627.316] },
  'a round floor with a hole and its seam at 70°': { spiral: [5052, 7565.774], lines: [1544, 8161.597] },
  'three deep lobes round a hole': { spiral: [10346, 14449.404], lines: [3892, 10645.879] },
};

for (const [name, raw, walls = 1] of pathFloors) {
  test(`${name}: the infill takes the path it always took`, () => {
    for (const pattern of BASE_PATTERNS) {
      const { design, tp } = build(raw, pattern, walls);
      let beads = 0;
      let mm = 0;
      for (let p = 1; p < tp.layerStarts[design.base.layers]; p++) {
        if (tp.kinds[p] !== KIND.base) continue;
        const dx = tp.path[3 * p] - tp.path[3 * p - 3];
        const dy = tp.path[3 * p + 1] - tp.path[3 * p - 2];
        beads += 1;
        mm += Math.sqrt(dx * dx + dy * dy);
      }
      assert.deepEqual([beads, Math.round(mm * 1000) / 1000], paths[name][pattern], pattern);
    }
  });
}

test('lines cover the floor inside two walls where a Morph brings their start onto the axis', () => {
  const raw = structuredClone(presets.find((p) => p.meta.name === 'Bud vase'));
  raw.form.morph = { ...newMorph('lib:lobes@1', null), strengthMm: 30, repeats: 4, blend: 1 };
  raw.layers.seam = { ...raw.layers.seam, position: 'fixed', angleDeg: 45 };
  raw.base = { ...raw.base, layers: 4 };
  raw.finish = { ...raw.finish, wallSpacingMm: 2 * raw.layers.beadWidthMm };
  const { design, tp } = build(raw, 'lines', 2);
  for (let k = 0; k < 4; k++) {
    const gap = worstGap(design, tp, k, KIND.inner);
    assert.ok(gap < 0.56, `layer ${k}: a spot ${gap.toFixed(2)} bead widths from the nearest bead`);
    const start = tp.layerStarts[k];
    const step = k ? Math.hypot(tp.path[3 * start] - tp.path[3 * start - 3], tp.path[3 * start + 1] - tp.path[3 * start - 2]) : 0;
    assert.ok(step < design.layers.beadWidthMm, `layer ${k}: ${step.toFixed(2)} mm from the end of the layer below`);
  }
});

test('a floor with no room for a line inside its second wall prints as a dot on the axis', () => {
  // The Morph is one thin spike, and the second wall fills the middle everywhere else.
  const raw = cylinder({ radius: 20 });
  raw.assets = { 'map:spike': { kind: 'levels', name: 'Spike', rows: [`9${'0'.repeat(23)}`] } };
  raw.form.morph = { ...newMorph('map:spike', null), softnessMm: 0, strengthMm: 30, blend: 1 };
  raw.finish.wallSpacingMm = 40;
  const { design, tp } = build(raw, 'lines', 2);
  const floor = [0, 1].flatMap((k) => infillPoints(tp, k));
  assert.ok(floor.length > 0);
  for (const [x, y] of floor) assert.ok(Math.hypot(x, y) < design.layers.beadWidthMm, `a bead at ${x}, ${y}`);
});

test('the infills are different paths over the same floor', () => {
  const paths = BASE_PATTERNS.map((pattern) => {
    const { tp } = build(cylinder({ baseLayers: 2 }), pattern);
    return Array.from(tp.path.subarray(0, 3 * tp.layerStarts[2])).map((v) => v.toFixed(3)).join(' ');
  });
  assert.equal(new Set(paths).size, BASE_PATTERNS.length);
});

test('a layer does not lie on the grooves of the one below', () => {
  // The spiral: where the tracks cross the +Y axis, the two layers'
  // crossings are half a spacing apart, not on top of each other.
  for (const pattern of ['spiral']) {
    const { design, tp } = build(cylinder({ baseLayers: 2, radius: 40 }), pattern);
    const step = design.base.spacingRatio * design.layers.beadWidthMm;
    const crossings = (k) => {
      const ys = [];
      for (let p = tp.layerStarts[k] + 1; p < tp.layerStarts[k + 1]; p++) {
        if (tp.kinds[p] !== KIND.base || tp.kinds[p - 1] === KIND.outer) continue;
        const x0 = tp.path[3 * p - 3];
        const x1 = tp.path[3 * p];
        const y0 = tp.path[3 * p - 2];
        const y1 = tp.path[3 * p + 1];
        if ((x0 > 0) !== (x1 > 0) && y0 > 0 && y1 > 0) ys.push(y0 + ((y1 - y0) * (0 - x0)) / (x1 - x0));
      }
      return ys;
    };
    const lower = crossings(0);
    const upper = crossings(1);
    // Half-way out, away from the laps beside the ring and round the middle.
    const mid = upper.filter((y) => y > 12 && y < 28);
    assert.ok(mid.length >= 3, pattern);
    for (const y of mid) {
      const nearest = Math.min(...lower.map((v) => Math.abs(v - y)));
      assert.ok(nearest > 0.3 * step, `${pattern}: a track ${nearest.toFixed(2)} mm from the one below`);
    }
  }
});

test('lines cross the layer below at a right angle', () => {
  const { tp } = build(cylinder({ baseLayers: 2, radius: 40 }), 'lines');
  // The direction of the longest straight bead of each layer.
  const longest = (k) => {
    let best = 0;
    let dir = [1, 0];
    for (let p = tp.layerStarts[k] + 1; p < tp.layerStarts[k + 1]; p++) {
      if (tp.kinds[p] !== KIND.base) continue;
      const dx = tp.path[3 * p] - tp.path[3 * p - 3];
      const dy = tp.path[3 * p + 1] - tp.path[3 * p - 2];
      const l = Math.hypot(dx, dy);
      if (l > best) { best = l; dir = [dx / l, dy / l]; }
    }
    return dir;
  };
  const a = longest(0);
  const b = longest(1);
  assert.ok(Math.abs(a[0] * b[0] + a[1] * b[1]) < 1e-6);
});

test('the base flow adds clay to the base infill only', () => {
  const design = cylinder({ baseLayers: 2 });
  const clay = (baseFlow) => {
    const printer = normalisePrinter({ ...defaultPrinter(), extrusion: { ...defaultPrinter().extrusion, baseFlow } });
    const byType = {};
    let type = '';
    for (const line of emitGcode(design, null, printer, { library }).join('').split('\n')) {
      if (line.startsWith(';TYPE:')) type = line.slice(6);
      const e = line.match(/^G1 .*\bE(-?[\d.]+)/);
      if (e) byType[type] = (byType[type] || 0) + Number(e[1]);
    }
    return byType;
  };
  assert.equal(defaultPrinter().extrusion.baseFlow, 1.1);
  const plain = clay(1);
  const more = clay(1.2);
  assert.ok(Math.abs(more.BASE / plain.BASE - 1.2) < 1e-3);
  assert.ok(Math.abs(more['WALL-OUTER'] - plain['WALL-OUTER']) < 1e-3);
  assert.ok(Math.abs(more.SKIRT - plain.SKIRT) < 1e-3);
});

// ---------- A Morph and a drainage hole (the solid review §8, fix 5; D123) ----------

// The infill of base layer k as [x, y] points, from beside the ring inward:
// the longest run of base beads in the layer. A layer printed outward runs
// it from the middle and ends with a step onto the ring, which is left out.
function infillPoints(tp, k) {
  const first = tp.layerStarts[k];
  const last = tp.layerStarts[k + 1];
  let best = [first, first];
  for (let p = first; p < last;) {
    if (tp.kinds[p] !== KIND.base && !(p === first && tp.kinds[p] === KIND.none)) { p++; continue; }
    let q = p + 1;
    while (q < last && tp.kinds[q] === KIND.base) q++;
    if (q - p > best[1] - best[0]) best = [p, q];
    p = q;
  }
  const outward = best[0] === first;
  const points = [];
  for (let p = best[0]; p < best[1] - (outward ? 1 : 0); p++) points.push([tp.path[3 * p], tp.path[3 * p + 1]]);
  return outward ? points.reverse() : points;
}

// Going round from the ring inward, how far each lap lies outside the one
// before it (positive: the laps cross) and how far from it (its nearest
// point), at most. Laps are told apart by the angle round the axis. The
// check stops where the path stops going round one way (a line, an arc
// beside the hole, a jump) and once it has gone half round the hole's lap.
// The hole's lap is round whatever the floor, so on a floor that is not it
// lies further in than a spacing, with arcs between: its distance is not counted.
function laps(points, w, holeR) {
  const n = points.length;
  const r = points.map(([x, y]) => Math.hypot(x, y));
  const turn = [0];
  let end = n;
  let onHole = 0;
  for (let i = 1; i < n; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const d = Math.atan2(x0 * y1 - y0 * x1, x0 * x1 + y0 * y1);
    if (d < -1e-9 || Math.hypot(x1 - x0, y1 - y0) > w) { end = i; break; }
    turn.push(turn[i - 1] + d);
    onHole = Math.abs(r[i] - holeR) < 1e-6 ? onHole + d : 0;
    if (onHole > Math.PI) { end = i + 1; break; }
  }
  let outside = -Infinity;
  let apart = 0;
  let j = 0;
  for (let i = 0; i < end; i++) {
    const back = turn[i] - 2 * Math.PI;
    if (back < 0) continue;
    while (turn[j + 1] < back) j++;
    const f = (back - turn[j]) / (turn[j + 1] - turn[j] || 1);
    outside = Math.max(outside, r[i] - (r[j] + f * (r[j + 1] - r[j])));
    // The nearest point of the lap before, over the stretch beside it.
    if (Math.abs(r[i] - holeR) < 1e-6) continue;
    let near = Infinity;
    for (let s = j; s >= 0 && turn[s] > back - 0.5; s--) near = Math.min(near, segment(points[i], points[s], points[s + 1]));
    for (let s = j + 1; s + 1 < end && turn[s] < back + 0.5; s++) near = Math.min(near, segment(points[i], points[s], points[s + 1]));
    apart = Math.max(apart, near);
  }
  return { outside, apart, end };
}

function segment([x, y], [x0, y0], [x1, y1]) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2)) : 0;
  return Math.hypot(x - x0 - t * dx, y - y0 - t * dy);
}

for (const preset of presets) {
  test(`${preset.meta.name}: with any Morph, the floor keeps out of a 20 mm hole and its laps stay in order`, () => {
    // Every map as the app adds it, at its start strength and at 16 mm, and
    // the preset's own Morph; 2 base layers; both infills; one and two walls.
    const morphs = MORPH_MAPS.flatMap(({ id }) => [newMorph(id, null), { ...newMorph(id, null), strengthMm: 16 }]);
    if (preset.form.morph) morphs.push(preset.form.morph);
    for (const morph of morphs) {
      for (const pattern of BASE_PATTERNS) {
        for (const walls of [1, 2]) {
          const raw = structuredClone(preset);
          raw.form.morph = morph;
          raw.base = { ...raw.base, layers: BASE_START_LAYERS, pattern, hole: { diameter: 20 } };
          raw.finish.walls = walls;
          const design = normaliseDesign(raw);
          const tp = buildToolpath(design, library, { walls });
          const w = design.layers.beadWidthMm;
          const step = design.base.spacingRatio * w;
          const holeR = 10 + w / 2;
          const what = `${morph.map} at ${morph.strengthMm} mm, ${pattern}, ${walls} wall${walls > 1 ? 's' : ''}`;
          for (let k = 0; k < BASE_START_LAYERS; k++) {
            const points = infillPoints(tp, k);
            // Where no curve fits between the ring and the hole's lap, the layer gets no infill, as before
            // this fix: two walls on the Oval flask's first layer with Facets (strips at its long ends stay open).
            if (points.length < 2) continue;
            const nearest = Math.min(...points.map(([x, y]) => Math.hypot(x, y)));
            assert.ok(nearest >= holeR - 1e-6, `${what}: layer ${k}: a bead ${nearest.toFixed(2)} mm from the axis, the hole is ${(2 * nearest - w).toFixed(1)} mm open`);
            // Where the spiral starts and ends, two passes lie on one curve, a
            // point here and a point there: at a tight bend one is up to 0.2 mm
            // outside the other. Laps that turn back cross by 0.4 to 4.6 mm.
            // On a square floor the spiral reaches a corner a little late, 4 %
            // over a spacing without a Morph too.
            const { outside, apart } = laps(points, w, holeR);
            assert.ok(outside < 0.25, `${what}: layer ${k}: a lap ${outside.toFixed(2)} mm outside the one before it`);
            assert.ok(apart < 1.05 * step, `${what}: layer ${k}: a lap ${apart.toFixed(2)} mm from the one before it, the spacing is ${step.toFixed(2)} mm`);
          }
        }
      }
    }
  });
}
