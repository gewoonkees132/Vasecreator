import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leanLimitMm, normaliseDesign } from '../core/design.js';
import { KIND, RAMP_IN_LAYERS, buildToolpath } from '../core/toolpath.js';
import { newPattern } from '../core/layer-pattern.js';
import { TILES, cylinder, distance, library, presets, withPattern } from './support/fixtures.js';

// Designs with a Pattern (D37): a hidden seam, two walls that follow it, and a
// fixed seam on a twisted pot, whose seam snaps from node to node.
const fixedOnTwist = withPattern(structuredClone(presets[1]), TILES.knit, { fromMm: 10, toMm: 140 });
fixedOnTwist.layers.seam.position = 'fixed';

const build = (d, walls = 1) => {
  const design = normaliseDesign(d);
  return { design, tp: buildToolpath(design, library, { walls }) };
};

const variants = [
  ...presets.map((p) => [p.meta.name, p]),
  ['plain cylinder', cylinder()],
  ['sleeve', cylinder({ baseLayers: 0 })],
  ['two base layers', cylinder({ baseLayers: 2 })],
  ['four base layers with a hole', { ...cylinder({ baseLayers: 4 }), base: { layers: 4, pattern: 'spiral', spacingRatio: 0.9, outline: true, hole: { diameter: 20 } } }],
  ['two walls', { ...presets[0], finish: { walls: 2, wallSpacingMm: 2.7, innerWall: 'smooth' } }, 2],
  ['two walls following the pattern', { ...presets[2], finish: { walls: 2, wallSpacingMm: 2.7, innerWall: 'followPattern' } }, 2],
  ['a Pattern with a hidden seam', withPattern(structuredClone(presets[0]), TILES.knit, { fromMm: 10, toMm: 150 })],
  ['a Pattern with two walls following it', withPattern({ ...structuredClone(presets[2]), finish: { walls: 2, wallSpacingMm: 2.7, innerWall: 'followPattern' } }, TILES.knit, { fromMm: 8, toMm: 100 }), 2],
  ['a Pattern on a twisted pot with a fixed seam', fixedOnTwist],
];

for (const [name, d, walls = 1] of variants) {
  test(`${name}: layer count, z never decreases, beads never jump`, () => {
    const { design, tp } = build(d, walls);
    const h = design.layers.layerHeightMm;
    const w = design.layers.beadWidthMm;
    const L = Math.round(design.form.height / h);
    assert.equal(tp.layerStarts.length, L + 1);
    assert.equal(tp.layerZ.length, L);
    assert.ok(Math.abs(tp.layerZ[L - 1] - L * h) < 1e-9);
    assert.equal(tp.kinds[0], KIND.none, 'the path starts with no bead');
    for (let p = 0; p < tp.pointCount; p++) {
      for (let a = 0; a < 3; a++) assert.ok(Number.isFinite(tp.path[3 * p + a]));
    }
    // A crisp Pattern's beads run from node to node (D58), further apart where the pot is wider.
    const most = Math.max(2 * w, 1.2 * (tp.model.pattern?.spacingMaxMm ?? 0));
    for (let p = 1; p < tp.pointCount; p++) {
      assert.ok(tp.path[3 * p + 2] >= tp.path[3 * p - 1] - 1e-12, `z drops at point ${p}`);
      if (tp.kinds[p] !== KIND.none) {
        const d = distance(tp.path, p, p - 1);
        assert.ok(d <= most, `bead ${p} (kind ${tp.kinds[p]}) jumps ${d.toFixed(2)} mm`);
      }
    }
    for (let k = 0; k < L; k++) {
      for (let p = tp.layerStarts[k]; p < tp.layerStarts[k + 1]; p++) {
        assert.equal(tp.layerOf[p], k);
        const z = tp.path[3 * p + 2];
        assert.ok(z <= tp.layerZ[k] + 1e-9 && z >= tp.layerZ[k] - h - 1e-9);
      }
    }
  });
}

test('wall layers start at their seam one layer down and climb over the ramp points', () => {
  const d = cylinder({ height: 30, radius: 40, baseLayers: 2 });
  const { design, tp } = build(d);
  const h = design.layers.layerHeightMm;
  const ramp = design.layers.seam.rampPoints;
  const L = tp.layerZ.length;
  for (let i = 2; i < L; i++) {
    const first = tp.layerStarts[i];
    const last = tp.layerStarts[i + 1] - 1;
    const zStart = tp.layerZ[i - 1];
    const zTop = tp.layerZ[i];
    // Over the flat base the ramp grows a quarter layer per layer, and under
    // the rim it shrinks the same way (D68); the rest is a step up.
    const rise = h * Math.min((i - 1) / RAMP_IN_LAYERS, (L - 1 - i) / RAMP_IN_LAYERS, 1);
    // The previous layer ends where this one starts (same point, so it is not
    // repeated unless the layer steps up first).
    assert.ok(Math.abs(tp.path[3 * (first - 1) + 2] - zStart) < 1e-12);
    const k0 = rise < h ? 0 : 1;
    // Climbs evenly over the ramp's points (D67), then stays at the top.
    for (let p = first; p <= last; p++) {
      const k = k0 + p - first;
      const z = tp.path[3 * p + 2];
      assert.ok(Math.abs(z - (zTop - rise + rise * Math.min(k / ramp, 1))) < 1e-9, `layer ${i}: z ${z} at point ${k}`);
    }
    assert.equal(tp.path[3 * last + 2], zTop);
    // The loop is closed: it ends on its seam, above where it started.
    assert.ok(Math.hypot(tp.path[3 * last] - tp.path[3 * (first - 1)], tp.path[3 * last + 1] - tp.path[3 * (first - 1) + 1]) < 1e-9);
  }
});

test('the top layer is flat, so the rim is level (D68)', () => {
  for (const preset of presets) {
    const { tp } = build(structuredClone(preset));
    const L = tp.layerZ.length;
    const zTop = tp.layerZ[L - 1];
    for (let p = tp.layerStarts[L - 1]; p < tp.layerStarts[L]; p++) {
      if (tp.kinds[p] !== KIND.outer) continue;
      assert.equal(tp.path[3 * p + 2], zTop, `${preset.meta.name}: point ${p}`);
    }
  }
});

// Height of each outer bead (wall or base ring) above the outer bead it sits
// on: the highest outer bead of the two layers below within a third of a
// bead width, at the place on it nearest this point in plan (a slanted
// layer's points lie between the points of the one below, #19). Beads within
// a bead width of their layer's start are skipped: there the end of the
// layer below lies beside the bead, not under it.
function outerGaps(tp, w) {
  const gaps = [];
  const L = tp.layerStarts.length - 1;
  for (let k = 1; k < L; k++) {
    const first = tp.layerStarts[k];
    const sx = tp.path[3 * first];
    const sy = tp.path[3 * first + 1];
    for (let p = first; p < tp.layerStarts[k + 1]; p += 3) {
      if (tp.kinds[p] !== KIND.outer) continue;
      const x = tp.path[3 * p];
      const y = tp.path[3 * p + 1];
      if (Math.hypot(x - sx, y - sy) < w) continue;
      let support = -Infinity;
      for (let q = tp.layerStarts[Math.max(k - 2, 0)]; q < first; q++) {
        if (tp.kinds[q] !== KIND.outer) continue;
        if (Math.hypot(tp.path[3 * q] - x, tp.path[3 * q + 1] - y) < w / 3) support = Math.max(support, tp.path[3 * q + 2]);
        if (q === 0 || tp.kinds[q - 1] === KIND.none) continue;
        // The bead from q − 1 to q, at its nearest place to this point.
        const ax = tp.path[3 * (q - 1)], ay = tp.path[3 * (q - 1) + 1], az = tp.path[3 * (q - 1) + 2];
        const dx = tp.path[3 * q] - ax, dy = tp.path[3 * q + 1] - ay, dz = tp.path[3 * q + 2] - az;
        const t = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0), 1);
        if (Math.hypot(ax + t * dx - x, ay + t * dy - y) < w / 3) support = Math.max(support, az + t * dz);
      }
      if (support > -Infinity) gaps.push({ gap: tp.path[3 * p + 2] - support, layer: k, p });
    }
  }
  return gaps;
}

const gapCases = [
  ['four base layers', cylinder({ baseLayers: 4 })],
  ['a sleeve', cylinder({ baseLayers: 0 })],
  ['the Classic vase (hidden seam moving back)', presets[0]],
  ['a fixed seam on a full twist', twistedFixed(360)],
  ['a fixed seam twisting the other way', twistedFixed(-360)],
];
// The seam turns with a slanted Pattern, up to 8° a layer either way (#19):
// on this 3 mm bead 8° is nearly two beads a layer. The ramp is long enough
// for the band on the wall's body; on the first and last RAMP_IN_LAYERS wall
// layers, where the climb also grows and shrinks, the seam's turn takes it a
// little past the band (measured: 0.59–1.75 h here, 0.62–1.39 h on the
// presets at the standard bead), held here to 0.5–2 h.
const slantCases = [
  ['a Pattern slanting 8° a layer', slantedCylinder(8)],
  ['a Pattern slanting −8° a layer', slantedCylinder(-8)],
  ['a Pattern slanting 2° a layer', slantedCylinder(2)],
];
// A plain cylinder with a shallow Pattern that leans, its seam fixed.
function slantedCylinder(degrees) {
  const d = withPattern(cylinder({ height: 60, radius: 40 }), TILES.knit, { depthMm: 0.5, fromMm: 0, toMm: 60, slant: { degrees, perFacet: false, toDegrees: 0 } });
  d.layers.seam = { rampPoints: 4, position: 'fixed', angleDeg: 30 };
  return d;
}
// A plain cylinder, so the wall below is where the bead is; only the seam moves.
function twistedFixed(degrees) {
  const d = cylinder({ height: 60, radius: 40 });
  d.form.twist.degrees = degrees;
  d.layers.seam = { rampPoints: 4, position: 'fixed', angleDeg: 30 };
  return d;
}
for (const [name, d] of gapCases) {
  test(`${name}: every outer bead sits about one layer height on the bead below`, () => {
    const { design, tp } = build(d);
    const h = design.layers.layerHeightMm;
    const gaps = outerGaps(tp, design.layers.beadWidthMm);
    assert.ok(gaps.length > 100);
    for (const { gap, layer, p } of gaps) {
      assert.ok(gap > (1 - 1 / RAMP_IN_LAYERS) * h - 0.05 && gap < 1.25 * h, `layer ${layer}, point ${p}: ${(gap / h).toFixed(2)} h`);
    }
  });
}
for (const [name, d] of slantCases) {
  test(`${name}: every outer bead sits about one layer height on the bead below, the ramp's ends a little looser`, () => {
    const { design, tp } = build(d);
    const h = design.layers.layerHeightMm;
    const L = tp.layerStarts.length - 1;
    const firstWall = design.base.layers;
    const gaps = outerGaps(tp, design.layers.beadWidthMm);
    assert.ok(gaps.length > 100);
    for (const { gap, layer, p } of gaps) {
      const ends = layer < firstWall + RAMP_IN_LAYERS + 1 || layer >= L - RAMP_IN_LAYERS - 1;
      const [lo, hi] = ends ? [0.5, 2] : [1 - 1 / RAMP_IN_LAYERS, 1.25];
      assert.ok(gap > lo * h - 0.05 && gap < hi * h, `layer ${layer}, point ${p}: ${(gap / h).toFixed(2)} h`);
    }
  });
}

test('an outward base layer starts right above where the inward one ended, on an ellipse too', () => {
  const d = structuredClone(presets[0]);
  d.form.plan.depthRatio = 0.6;
  const { design, tp } = build(d);
  for (let k = 1; k < design.base.layers; k++) {
    const first = tp.layerStarts[k];
    if (tp.kinds[first] !== KIND.none) continue; // inward layers start on the ring
    const step = Math.hypot(tp.path[3 * first] - tp.path[3 * first - 3], tp.path[3 * first + 1] - tp.path[3 * first - 2]);
    assert.ok(step < design.layers.beadWidthMm, `layer ${k} starts ${step.toFixed(1)} mm away`);
  }
});

test('a sleeve starts flat on the bed', () => {
  const { design, tp } = build(cylinder({ baseLayers: 0 }));
  const h = design.layers.layerHeightMm;
  for (let p = tp.layerStarts[0]; p < tp.layerStarts[1]; p++) assert.equal(tp.path[3 * p + 2], h);
  assert.ok(tp.kinds.every((k) => k !== KIND.base));
});

for (const layers of [2, 4, 6]) {
  test(`${layers} base layers: the last ends at the seam on the ring, and directions alternate`, () => {
    const { design, tp } = build(cylinder({ baseLayers: layers, radius: 35 }));
    const h = design.layers.layerHeightMm;
    const end = tp.layerStarts[layers] - 1;
    assert.equal(tp.kinds[end], KIND.outer);
    assert.equal(tp.path[3 * end + 2], layers * h);
    // The seam of the first wall layer is where the base ended.
    const seam = tp.seamLine;
    assert.ok(Math.hypot(seam[0] - tp.path[3 * end], seam[1] - tp.path[3 * end + 1]) < 1e-6);
    assert.ok(Math.abs(Math.hypot(tp.path[3 * end], tp.path[3 * end + 1]) - 35) < 1e-6, 'on the ring');
    for (let k = 0; k < layers; k++) {
      const first = tp.layerStarts[k];
      const last = tp.layerStarts[k + 1] - 1;
      const outward = (layers - 1 - k) % 2 === 0;
      const r = (p) => Math.hypot(tp.path[3 * p], tp.path[3 * p + 1]);
      if (outward) {
        assert.equal(tp.kinds[first], KIND.none, 'outward layers start at the centre with a step up');
        assert.ok(r(first) < 3, `starts near the centre (${r(first)})`);
        assert.equal(tp.kinds[last], KIND.outer);
      } else {
        assert.ok(Math.abs(r(first) - 35) < 1e-6, 'inward layers start on the ring');
        assert.equal(tp.kinds[last], KIND.base);
        assert.ok(r(last) < 3, `ends near the centre (${r(last)})`);
      }
    }
  });
}

test('a hole stops the base spiral short of the hole', () => {
  const d = cylinder({ baseLayers: 2, radius: 40 });
  d.base.hole.diameter = 20;
  const { design, tp } = build(d);
  const w = design.layers.beadWidthMm;
  let innermost = Infinity;
  for (let p = 0; p < tp.layerStarts[1]; p++) innermost = Math.min(innermost, Math.hypot(tp.path[3 * p], tp.path[3 * p + 1]));
  assert.ok(innermost >= 10 + w / 2 - 1e-6 && innermost < 10 + w / 2 + 3, `innermost bead at ${innermost}`);
});

test('two walls: outer, connector in, inner flat at the top, connector out', () => {
  // A round footprint, so a smooth inner wall keeps one radius all round (the
  // Twisted column became a rounded square in issue #1, D34).
  const round = { footprint: 'circle', depthRatio: 1, cornerRounding: 0 };
  const d = withPattern({ ...structuredClone(presets[1]), form: { ...presets[1].form, plan: round }, finish: { walls: 2, wallSpacingMm: 7.2, innerWall: 'smooth' } }, TILES.knit, { fromMm: 10, toMm: 140 });
  const { design, tp } = build(d, 2);
  const i = 12;
  const first = tp.layerStarts[i];
  const last = tp.layerStarts[i + 1];
  const kinds = Array.from(tp.kinds.subarray(first, last));
  assert.equal(kinds[0], KIND.connector, 'connector out from the inner wall below');
  const inStart = kinds.indexOf(KIND.connector, 1);
  assert.ok(kinds.slice(1, inStart).every((k) => k === KIND.outer));
  assert.ok(kinds.slice(inStart + 1).every((k) => k === KIND.inner));
  for (let p = first + inStart; p < last; p++) assert.equal(tp.path[3 * p + 2], tp.layerZ[i]);
  // Smooth inner wall: the same offset all round, inside the outer wall everywhere.
  const radii = [];
  for (let p = first + inStart + 1; p < last; p++) radii.push(Math.hypot(tp.path[3 * p], tp.path[3 * p + 1]));
  const spread = Math.max(...radii) - Math.min(...radii);
  assert.ok(spread < 0.05, `inner wall radius varies ${spread}`);
  // The Pattern is 0.75 mm deep: out and in are up to 1.5 mm apart.
  assert.ok(tp.maxGapMm > 1 && tp.maxGapMm <= 1.5 + 1e-9, `gap ${tp.maxGapMm}`);
  assert.equal(design.finish.walls, 2);
});

test('the seam follows the chosen rule', () => {
  const twisted = (position) => {
    const d = cylinder({ height: 60, radius: 40 });
    d.form.twist.degrees = 90;
    d.layers.seam = { rampPoints: 4, position, angleDeg: 90 };
    return build(d).tp;
  };
  const angle = (tp, i) => (Math.atan2(tp.seamLine[3 * i + 1], tp.seamLine[3 * i]) * 180) / Math.PI;
  const fixed = twisted('fixed');
  for (let i = 0; i < fixed.seamLine.length / 3; i++) assert.ok(Math.abs(angle(fixed, i) - 90) < 1e-6);
  const follow = twisted('followTwist');
  const n = follow.seamLine.length / 3;
  assert.ok(angle(follow, n - 1) - angle(follow, 0) > 80, 'turns with the twist');
});

test('a hidden seam sits on a node of the Pattern, in its groove', () => {
  // Ribs two out, two in: the groove is an in cell, the same on every layer.
  const ribs = { kind: 'bitmap', columns: 4, rows: 1, cells: '++--' };
  const d = withPattern(cylinder({ height: 30, radius: 30 }), ribs);
  d.layers.seam.position = 'hidden';
  const { tp } = build(d);
  const lp = tp.model.pattern;
  for (let i = lp.first + 1; i <= lp.last; i++) {
    const x = tp.seams[i] * lp.nodes;
    assert.ok(Math.abs(x - Math.round(x)) < 1e-6, `layer ${i}: the seam sits on a node`);
    assert.ok(lp.at(i, tp.seams[i]) < 0, `layer ${i}: in a groove`);
  }
});

test('a huge pot at fine settings stays inside the point budget and says so', () => {
  const d = cylinder({ height: 1000, radius: 500, baseLayers: 20 });
  d.layers.beadWidthMm = 0.5;
  d.layers.layerHeightMm = 0.2;
  d.base.spacingRatio = 0.5;
  for (const walls of [1, 2]) {
    const { tp } = build(d, walls);
    assert.ok(tp.pointCount <= 4_400_000, `${tp.pointCount} points`);
    assert.equal(tp.simplified, true);
  }
  // A usual pot is untouched by the budget.
  assert.equal(build(presets[0], 2).tp.simplified, false);
});

// ---------- Two smooth walls where a Pattern starts and ends (the solid review §8, fix 6; D123) ----------

// A wall of layer i as a function of the angle round the axis: its points of
// `kind` at the layer top, sorted by angle, and the distance from the axis
// in between them. (The outer wall's seam ramp climbs from the layer below,
// where the pot has another width.)
function wallByAngle(tp, i, kind) {
  const points = [];
  for (let p = tp.layerStarts[i]; p < tp.layerStarts[i + 1]; p++) {
    if (tp.kinds[p] !== kind || Math.abs(tp.path[3 * p + 2] - tp.layerZ[i]) > 1e-9) continue;
    const x = tp.path[3 * p];
    const y = tp.path[3 * p + 1];
    points.push([Math.atan2(y, x), Math.hypot(x, y)]);
  }
  points.sort((a, b) => a[0] - b[0]);
  // Read only between points next to each other: not a number across a gap
  // of two steps or more (where the seam ramp is, below the layer top).
  const steps = points.map(([a], k) => (k ? a - points[k - 1][0] : a + 2 * Math.PI - points[points.length - 1][0]));
  steps.sort((a, b) => a - b);
  const gap = 1.9 * steps[steps.length >> 1];
  const at = (angle) => {
    const n = points.length;
    let j = 0;
    while (j < n && points[j][0] < angle) j++;
    const [a0, r0] = j === 0 ? [points[n - 1][0] - 2 * Math.PI, points[n - 1][1]] : points[j - 1];
    const [a1, r1] = j === n ? [points[0][0] + 2 * Math.PI, points[0][1]] : points[j];
    if (a1 - a0 > gap) return NaN;
    return a1 > a0 ? r0 + ((angle - a0) / (a1 - a0)) * (r1 - r0) : r0;
  };
  return { points, at };
}

// The Patterns a person starts with, and a row of "+" under a row of "-",
// whose rows have different deepest grooves.
const smoothWallPatterns = [...library.layerPatterns.map(({ id }) => id), 'user:tile'];
function twoSmoothWalls(preset, drawing) {
  const d = normaliseDesign(structuredClone(preset));
  d.finish.walls = 2;
  d.finish.innerWall = 'smooth';
  if (drawing === 'user:tile') d.assets = { 'user:tile': { kind: 'recipe', name: 'Rows', recipe: TILES.rows } };
  d.pattern = drawing ? newPattern(d, drawing) : null;
  return normaliseDesign(d);
}

for (const preset of presets) {
  test(`${preset.meta.name}: two smooth walls step in and out of a Pattern no more than a layer may lean`, () => {
    const plain = buildToolpath(twoSmoothWalls(preset, null), library, { walls: 2 });
    for (const drawing of smoothWallPatterns) {
      const design = twoSmoothWalls(preset, drawing);
      const tp = buildToolpath(design, library, { walls: 2 });
      const limit = leanLimitMm(design);
      const spacing = design.finish.wallSpacingMm;
      const nb = tp.layerZ.length - (tp.seamLine.length / 3);
      let below = null;
      for (let i = nb; i < tp.layerZ.length; i++) {
        const inner = wallByAngle(tp, i, KIND.inner);
        const plainInner = wallByAngle(plain, i, KIND.inner);
        // Behind the outer wall's deepest groove, at every point round the pot. The two walls'
        // points lie at other angles, and a wall read by angle between its points strays at a
        // corner: up to 0.22 mm on the Square planter's rim, where both walls are plain and lie
        // exactly the spacing apart at each point of the outline.
        const outer = wallByAngle(tp, i, KIND.outer);
        for (const [angle, r] of outer.points) {
          assert.ok(inner.at(angle) <= r - spacing + 0.25, `${drawing}, layer ${i}: the inner wall ${(r - inner.at(angle)).toFixed(2)} mm inside the outer wall, the spacing is ${spacing} mm`);
        }
        for (const [angle, r] of inner.points) {
          const out = outer.at(angle);
          if (Number.isNaN(out)) continue;
          assert.ok(r <= out - spacing + 0.25, `${drawing}, layer ${i}: the inner wall ${(out - r).toFixed(2)} mm inside the outer wall, the spacing is ${spacing} mm`);
        }
        // From one layer to the next, no further than the plain pot's inner wall moves, and a lean.
        // The smooth inner wall is the plain pot's moved in by one offset all round. It is read
        // between points by angle, and on the Pattern's layers the pot has fewer points round than
        // the plain pot (40 against 76 on the Drape vase), so on a pot that is not round the
        // reading strays near corners and bulges; the middle value round the layer does not.
        const offsets = [];
        for (let k = 0; k < 360; k++) {
          const angle = -Math.PI + (k * Math.PI) / 180;
          const off = inner.at(angle) - plainInner.at(angle);
          if (!Number.isNaN(off)) offsets.push(off);
        }
        offsets.sort((a, b) => a - b);
        const offset = offsets[offsets.length >> 1];
        if (below !== null) {
          const step = Math.abs(offset - below);
          assert.ok(step <= limit + 0.05, `${drawing}: the inner wall steps ${step.toFixed(2)} mm between layers ${i - 1} and ${i}, the limit is ${limit} mm`);
        }
        below = offset;
      }
    }
  });
}
