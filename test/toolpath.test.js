import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEAM_STYLES, leanLimitMm, normaliseDesign } from '../core/design.js';
import { CLIMB_LAYERS, HOLD_SLACK_MM, KIND, MAX_POINTS_PER_LAYER, TOP_STOP_BEADS, buildToolpath, innerWallDepths, onBody, walkOuterWall } from '../core/toolpath.js';
import { ISSUE } from '../core/checks.js';
import { computePreview } from '../core/engine.js';
import { newPattern } from '../core/layer-pattern.js';
import { TILES, cylinder, distance, library, presets, spiralEnds, withPattern } from './support/fixtures.js';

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
      // A layer runs from where the one below ended up to where it ends: no
      // more than 1 + 1/CLIMB_LAYERS layers higher (D113; under the rim a
      // layer ends above its own top, and the level top layer climbs none).
      const from = k > 0 ? tp.layerZ[k - 1] : tp.layerZ[0] - h;
      assert.ok(tp.layerZ[k] - from <= (1 + 1 / CLIMB_LAYERS) * h + 1e-9, `layer ${k} climbs ${((tp.layerZ[k] - from) / h).toFixed(2)} h`);
      for (let p = tp.layerStarts[k]; p < tp.layerStarts[k + 1]; p++) {
        assert.equal(tp.layerOf[p], k);
        const z = tp.path[3 * p + 2];
        assert.ok(z <= tp.layerZ[k] + 1e-9 && z >= from - 1e-9);
      }
    }
  });
}

test('with Spiral ends wall layers start where the layer below ended: the first climbs the whole lap, the body over the ramp points (D113)', () => {
  const d = spiralEnds(cylinder({ height: 30, radius: 40, baseLayers: 2 }));
  const { design, tp } = build(d);
  const h = design.layers.layerHeightMm;
  const ramp = design.layers.seam.rampPoints;
  const L = tp.layerZ.length;
  const first = 2;
  for (let i = first; i < L; i++) {
    const start = tp.layerStarts[i];
    const last = tp.layerStarts[i + 1] - 1;
    const zStart = tp.layerZ[i - 1];
    const zTop = tp.layerZ[i];
    // The previous layer ends where this one starts (the same point, so it is
    // not repeated): no layer steps up at its seam.
    assert.ok(Math.abs(tp.path[3 * (start - 1) + 2] - zStart) < 1e-12);
    const count = last - start + 1;
    for (let p = start; p <= last; p++) {
      const k = 1 + p - start;
      const z = tp.path[3 * p + 2];
      assert.ok(z >= tp.path[3 * p - 1] - 1e-12, `layer ${i}: z drops at point ${k}`);
      if (i === first) {
        // The growing bead's layer climbs evenly over the whole lap.
        assert.ok(Math.abs(z - (zStart + (h * k) / count)) < 1e-9, `layer ${i}: z ${z} at point ${k}`);
      } else if (i >= first + CLIMB_LAYERS && i < L - CLIMB_LAYERS - 2) {
        // The body climbs evenly over the ramp's points (D67), then stays at the top.
        assert.ok(Math.abs(z - (zTop - h + h * Math.min(k / ramp, 1))) < 1e-9, `layer ${i}: z ${z} at point ${k}`);
      } else if (i === L - 1) {
        assert.equal(z, zTop, `the top layer is level, point ${k}`);
      }
    }
    assert.ok(Math.abs(tp.path[3 * last + 2] - zTop) < 1e-12);
    // The loop is closed: it ends on its seam, above where it started.
    assert.ok(Math.hypot(tp.path[3 * last] - tp.path[3 * (start - 1)], tp.path[3 * last + 1] - tp.path[3 * (start - 1) + 1]) < 1e-9);
  }
});

test('with Spiral ends the top layer is flat, so the rim is level (D68)', () => {
  for (const preset of presets) {
    const { tp } = build(spiralEnds(preset));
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
// layer below lies beside the bead, not under it. `ends` is the mean of the
// gaps at the two ends of the move ending at the point, each over the layer
// below at the same angle round the axis (NaN where one can't be read): what
// a bead that follows the gap is as high as (D113). It is read at one angle,
// not over a third of a bead width, as the toolpath reads it: where a strong
// twist against the print direction folds a seam ramp back over itself, the
// ramp's top lies within that third beside a place whose gap is to its foot.
// With `byAngle` the gap itself is read so too, against the layer below at
// the same angle: a Pattern's relief moves the wall in and out by more than
// a third of a bead width from one row to the next, and a read in plan then
// finds no bead of the layer below, only the one under it.
function outerGaps(tp, w, byAngle = false) {
  const gaps = [];
  const L = tp.layerStarts.length - 1;
  const gapAt = (k, q) => tp.path[3 * q + 2] - wallByAngleAt(tp, k - 1, Math.atan2(tp.path[3 * q + 1], tp.path[3 * q]));
  for (let k = 1; k < L; k++) {
    const first = tp.layerStarts[k];
    const sx = tp.path[3 * first];
    const sy = tp.path[3 * first + 1];
    for (let p = first; p < tp.layerStarts[k + 1]; p += byAngle ? 1 : 3) {
      if (tp.kinds[p] !== KIND.outer) continue;
      const x = tp.path[3 * p];
      const y = tp.path[3 * p + 1];
      if (Math.hypot(x - sx, y - sy) < w) continue;
      // Not on the move from the layer's start: the layer below there is the
      // step onto that start, the start itself.
      const ends = p > first + 1 ? (gapAt(k, p - 1) + gapAt(k, p)) / 2 : NaN;
      if (byAngle) {
        const gap = gapAt(k, p);
        if (!Number.isNaN(gap)) gaps.push({ gap, ends, layer: k, p });
        continue;
      }
      const support = supportUnder(tp, k, x, y, w);
      if (support === -Infinity) continue;
      gaps.push({ gap: tp.path[3 * p + 2] - support, ends, layer: k, p });
    }
  }
  return gaps;
}

// The top of the outer bead under the place (x, y) of layer k: the highest
// outer bead of the two layers below within a third of a bead width, at the
// place on it nearest (x, y) in plan; −Infinity where there is none. The
// step onto a seam that moved on (layer k's first bead, at the height where
// the layer below ended) counts as the layer below: the end of layer k runs
// over it.
function supportUnder(tp, k, x, y, w) {
  const first = tp.layerStarts[k];
  let support = -Infinity;
  for (let q = tp.layerStarts[Math.max(k - 2, 0)]; q <= first; q++) {
    if (tp.kinds[q] !== KIND.outer) continue;
    if (Math.hypot(tp.path[3 * q] - x, tp.path[3 * q + 1] - y) < w / 3) support = Math.max(support, tp.path[3 * q + 2]);
    if (q === 0 || tp.kinds[q - 1] === KIND.none) continue;
    // The bead from q − 1 to q, at its nearest place to this point.
    const ax = tp.path[3 * (q - 1)], ay = tp.path[3 * (q - 1) + 1], az = tp.path[3 * (q - 1) + 2];
    const dx = tp.path[3 * q] - ax, dy = tp.path[3 * q + 1] - ay, dz = tp.path[3 * q + 2] - az;
    const t = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0), 1);
    if (Math.hypot(ax + t * dx - x, ay + t * dy - y) < w / 3) support = Math.max(support, az + t * dz);
  }
  return support;
}

// The height of layer k's outer wall at angle `a` round the axis: the
// highest of its moves that run forward across that angle, with the move
// onto its start and the move onto the next layer's start (the step onto a
// seam that moved on, at the height where layer k ended), or NaN where none
// does (a seam that moved back leaves a little of the lap to the layer above).
function wallByAngleAt(tp, k, a) {
  const TAU = 2 * Math.PI;
  const turn = (q) => Math.atan2(tp.path[3 * q + 1], tp.path[3 * q]);
  const ends = [tp.layerStarts[k], tp.layerStarts[k + 1]];
  let best = -Infinity;
  for (let q = Math.max(tp.layerStarts[k], 1); q <= Math.min(tp.layerStarts[k + 1], tp.pointCount - 1); q++) {
    if (tp.kinds[q] !== KIND.outer && !ends.includes(q)) continue;
    const a0 = turn(q - 1);
    const span = (((turn(q) - a0) % TAU) + TAU) % TAU;
    if (span > Math.PI) continue;
    const da = (((a - a0) % TAU) + TAU) % TAU;
    if (da > span + 1e-12) continue;
    const t = span > 0 ? da / span : 0;
    best = Math.max(best, tp.path[3 * q - 1] + t * (tp.path[3 * q + 2] - tp.path[3 * q - 1]));
  }
  return best === -Infinity ? NaN : best;
}

// The top of layer k's outer bead under the place (x, y): its highest point
// within a third of a bead width in plan, on a bead or at its nearest place
// along one; −Infinity where there is none.
function topBelow(tp, k, x, y, w) {
  let top = -Infinity;
  for (let q = tp.layerStarts[k]; q < tp.layerStarts[k + 1]; q++) {
    if (tp.kinds[q] !== KIND.outer) continue;
    if (Math.hypot(tp.path[3 * q] - x, tp.path[3 * q + 1] - y) < w / 3) top = Math.max(top, tp.path[3 * q + 2]);
    if (q === tp.layerStarts[k] || tp.kinds[q - 1] === KIND.none) continue;
    const ax = tp.path[3 * (q - 1)], ay = tp.path[3 * (q - 1) + 1], az = tp.path[3 * (q - 1) + 2];
    const dx = tp.path[3 * q] - ax, dy = tp.path[3 * q + 1] - ay, dz = tp.path[3 * q + 2] - az;
    const t = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0), 1);
    if (Math.hypot(ax + t * dx - x, ay + t * dy - y) < w / 3) top = Math.max(top, az + t * dz);
  }
  return top;
}

const gapCases = [
  ['four base layers', cylinder({ baseLayers: 4 })],
  ['a sleeve', cylinder({ baseLayers: 0 })],
  ['the Classic vase (hidden seam moving back)', presets[0]],
  ['a fixed seam on a full twist', twistedFixed(360)],
  ['a fixed seam twisting the other way', twistedFixed(-360)],
];
// The seam turns with a slanted Pattern, up to 8° a layer either way (#19):
// on this 3 mm bead 8° is nearly two beads a layer. Before D113 the step at
// the seam took the first and last wall layers past the band (0.66–1.88 h
// here at 8°, 0.60–1.44 h on the presets at ±8°, on the first and last four),
// and this test held them to 0.5–2 h. Since D113 every lap climbs from where
// the one below ended, and every full bead keeps to the band on the whole
// wall: 0.75–1.23 h here (the presets' ends at ±8° 0.75–1.24 h; their body,
// which D113 leaves as it was, 0.60–1.27 h).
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
// On the body every bead is a full layer and its gap keeps to the band. Off
// it (D113) the bead follows the gap: as high as the mean of the gaps at the
// two ends of its move (tp.heights), less than a layer on the growing and
// the thinning bead and more on the laps that catch up with the ramp and
// under the rim, whose gaps keep under the band's top.
function assertGap(tp, h, { gap, ends, layer, p }, lo, hi, name = '') {
  const height = tp.heights[p];
  const at = `${name ? `${name}, ` : ''}layer ${layer}, point ${p}`;
  if (height === h) {
    assert.ok(gap > lo * h - 0.05 && gap < hi * h, `${at}: ${(gap / h).toFixed(2)} h`);
    return;
  }
  if (!Number.isNaN(ends)) assert.ok(Math.abs(ends - height) < 0.03 * h, `${at}: a bead ${(height / h).toFixed(3)} h high in a gap of ${(ends / h).toFixed(3)} h`);
  assert.ok(gap < hi * h, `${at}: ${(gap / h).toFixed(2)} h`);
}
for (const [name, d] of gapCases) {
  test(`${name}: every outer bead sits about one layer height on the bead below`, () => {
    const { design, tp } = build(d);
    const h = design.layers.layerHeightMm;
    const gaps = outerGaps(tp, design.layers.beadWidthMm);
    assert.ok(gaps.length > 100);
    for (const g of gaps) assertGap(tp, h, g, 0.75, 1.25);
  });
}
for (const [name, d] of slantCases) {
  test(`${name}: every outer bead sits about one layer height on the bead below, the first and last layers too (D113)`, () => {
    const { design, tp } = build(d);
    const h = design.layers.layerHeightMm;
    const gaps = outerGaps(tp, design.layers.beadWidthMm);
    assert.ok(gaps.length > 100);
    for (const g of gaps) assertGap(tp, h, g, 0.75, 1.25);
  });
}

// ---------- The growing and the thinning bead (D113) ----------

// Every pot above, and each preset with each starter put on as one tap puts it on.
const starterPots = presets.flatMap((preset) => library.layerPatterns.map(({ id }) => {
  const d = normaliseDesign(structuredClone(preset));
  d.pattern = newPattern(d, id);
  return [`${preset.meta.name} with ${id}`, normaliseDesign(d)];
}));
const everyPot = [...variants, ...gapCases, ...slantCases, ...starterPots];

// The same on four of them on a base of two layers.
const starterPotsOnBase = presets.filter(({ meta }) => ['Classic vase', 'Petal bowl', 'Oval flask', 'Drape vase'].includes(meta.name))
  .flatMap((preset) => library.layerPatterns.map(({ id }) => {
    const d = normaliseDesign(structuredClone(preset));
    d.base.layers = 2;
    d.pattern = newPattern(d, id);
    return [`${preset.meta.name} on a base of 2 with ${id}`, normaliseDesign(d)];
  }));

// Short cylinders at the Classic vase's 5 mm layer and 8 mm bead, on the bed
// and on a base of two: 4 to 10 layers, too few for the six laps that catch
// up with the ramp and the eight under the rim (D113).
const shortPots = [0, 2].flatMap((baseLayers) => [20, 25, 30, 35, 40, 45, 50].map((height) => {
  const d = structuredClone(presets[0]);
  d.form.height = height;
  d.form.profile = { ...d.form.profile, interp: 'linear', knots: [{ z: 0, r: 40 }, { z: height, r: 40 }] };
  d.base.layers = baseLayers;
  return [`a ${height} mm cylinder${baseLayers ? ' on a base of 2' : ''}`, d];
}));

test('with Spiral ends a short pot: no bead has air under it, the rim is level, and only the top seam steps up, by what the climb could not reach (D113)', () => {
  for (const [name, d] of shortPots) {
    const { design, tp } = build(spiralEnds(d));
    const h = design.layers.layerHeightMm;
    const L = tp.layerStarts.length - 1;
    const first = Math.max(tp.model.baseLayers, 1);
    const top = L - 1;
    for (let p = tp.layerStarts[top]; p < tp.layerStarts[L]; p++) {
      if (tp.kinds[p] === KIND.outer) assert.equal(tp.path[3 * p + 2], L * h, `${name}: the top layer's bead ${p} is below the rim`);
    }
    // Too short for a body, every wall bead follows the gap under it: the
    // growing bead's over the flat layer up to a full layer, and the top
    // bead's under the level rim, over a layer where the climb fell short.
    let read = 0;
    for (const { ends, layer: k, p } of outerGaps(tp, design.layers.beadWidthMm, true)) {
      if (k < first || Number.isNaN(ends)) continue;
      assert.ok(Math.abs(ends - tp.heights[p]) < 0.03 * h, `${name}, layer ${k}, point ${p}: a bead ${(tp.heights[p] / h).toFixed(3)} h high in a gap of ${(ends / h).toFixed(3)} h`);
      if (k === first) assert.ok(tp.heights[p] <= h + 1e-9, `${name}, point ${p}: the growing bead is ${(tp.heights[p] / h).toFixed(3)} h high`);
      read += 1;
    }
    assert.ok(read > 20 * (L - first), `${name}: ${read} beads read`);
    // The line under the rim rises 1 + 1/CLIMB_LAYERS layers a lap from the
    // growing bead's top, a layer over the flat one: at the top layer's seam
    // it is short of the rim by 1 − (top − first − 1)/CLIMB_LAYERS layers,
    // and the top layer steps up that. Every other move straight up keeps
    // to a quarter of a layer, as on a taller pot.
    const short = h * Math.max(0, 1 - (top - first - 1) / CLIMB_LAYERS);
    let step = 0;
    for (let p = Math.max(tp.layerStarts[first], 1); p < tp.pointCount; p++) {
      const up = tp.path[3 * p + 2] - tp.path[3 * p - 1];
      const across = Math.hypot(tp.path[3 * p] - tp.path[3 * p - 3], tp.path[3 * p + 1] - tp.path[3 * p - 2]);
      if (tp.kinds[p] !== KIND.none && across >= up / 10) continue;
      if (tp.layerOf[p] === top) step = Math.max(step, up);
      else assert.ok(up <= h / 4 + 1e-9, `${name}, layer ${tp.layerOf[p]}: a step straight up of ${(up / h).toFixed(2)} h`);
    }
    if (short > h / 4) assert.ok(Math.abs(step - short) < 1e-9, `${name}: the top seam steps up ${(step / h).toFixed(3)} h, not ${(short / h).toFixed(3)} h`);
    else assert.ok(step <= h / 4 + 1e-9, `${name}: the top seam steps up ${(step / h).toFixed(3)} h`);
  }
});

test('with Spiral ends each preset with each starter, and four on a base: every outer bead sits about one layer height on the bead below (D113)', () => {
  // A Rib's range starts on the second lap that catches up with the ramp,
  // and its first row walks back a bead width to the Pattern's column (D65):
  // the next lap's ramp then lies a little further on than the one under it.
  // With five climbing laps (1.2 h each) that came to 1.26 h on Rib 2×2 at
  // the foot of the Petal bowl, the Oval flask and the Drape vase; with six
  // (1.17 h) it keeps under 1.21 h.
  for (const [name, d] of [...starterPots, ...starterPotsOnBase]) {
    const { design, tp } = build(spiralEnds(d));
    const h = design.layers.layerHeightMm;
    const gaps = outerGaps(tp, design.layers.beadWidthMm, true);
    assert.ok(gaps.length > 100, `${name}: ${gaps.length} beads read`);
    for (const g of gaps) assertGap(tp, h, g, 0.75, 1.25, name);
  }
});

test('no move straight up at the seam is larger than a quarter of a layer, on any wall layer, with either seam style (D113, D129)', () => {
  for (const [name, d, walls = 1] of [...everyPot, ...everyPot.map(([n, e, k]) => [`${n} with Spiral ends`, spiralEnds(e), k])]) {
    const { design, tp } = build(d, walls);
    const h = design.layers.layerHeightMm;
    // Base layers are flat and climb with a no-clay step by design: they are not wall layers.
    for (let p = Math.max(tp.layerStarts[tp.model.baseLayers], 1); p < tp.pointCount; p++) {
      const up = tp.path[3 * p + 2] - tp.path[3 * p - 1];
      const across = Math.hypot(tp.path[3 * p] - tp.path[3 * p - 3], tp.path[3 * p + 1] - tp.path[3 * p - 2]);
      // A move without clay, or one that hardly moves sideways, is a step.
      if (tp.kinds[p] === KIND.none || across < up / 10) {
        assert.ok(up <= h / 4 + 1e-9, `${name}, layer ${tp.layerOf[p]}: a step straight up of ${(up / h).toFixed(2)} h`);
      }
    }
  }
});

test('with Spiral ends the rim stays level, and the first wall layer stands on the bed or the base with no gap under it (D113)', () => {
  for (const [name, d, walls = 1] of [...everyPot, ...shortPots]) {
    const { design, tp } = build(spiralEnds(d), walls);
    const h = design.layers.layerHeightMm;
    const L = tp.layerStarts.length - 1;
    // The first wall layer above a flat one: the base's top, or the first layer on the bed.
    const first = Math.max(tp.model.baseLayers, 1);
    assert.ok(tp.heights instanceof Float64Array, `${name}: the toolpath carries each bead's height`);
    for (let p = tp.layerStarts[L - 1]; p < tp.layerStarts[L]; p++) {
      if (tp.kinds[p] === KIND.outer) assert.equal(tp.path[3 * p + 2], L * h, `${name}: the top layer's bead ${p} is below the rim`);
    }
    // The growing bead's bottom (the middle of its move less its height) lies
    // on the layer under it all round, read off that layer's path: the top of
    // its outer bead under the middle of the move. So it grows from nothing.
    // Layer 0 on the bed stays flat with no base (D113): the issue counts the
    // Classic vase's layer 1 as the first wall layer above a flat one.
    let least = Infinity;
    let read = 0;
    const w = design.layers.beadWidthMm;
    for (let p = tp.layerStarts[first] + 1; p < tp.layerStarts[first + 1]; p++) {
      if (tp.kinds[p] !== KIND.outer) continue;
      const x = (tp.path[3 * p] + tp.path[3 * p - 3]) / 2;
      const y = (tp.path[3 * p + 1] + tp.path[3 * p - 2]) / 2;
      const middle = (tp.path[3 * p + 2] + tp.path[3 * p - 1]) / 2;
      const under = topBelow(tp, first - 1, x, y, w);
      if (under === -Infinity) continue;
      const bottom = middle - tp.heights[p];
      assert.ok(Math.abs(bottom - under) < 1e-6, `${name}, point ${p}: the bead's bottom is ${(bottom - under).toFixed(3)} mm off the layer under it`);
      least = Math.min(least, tp.heights[p]);
      read++;
    }
    assert.ok(read > 0.9 * (tp.layerStarts[first + 1] - tp.layerStarts[first]) / walls, `${name}: ${read} beads read`);
    assert.ok(least < 0.05 * h, `${name}: the first wall layer's bead starts at ${(least / h).toFixed(2)} h, not from nothing`);
  }
});

test('with Spiral ends off the wall\'s body every outer bead is as high as the gap under it, and on it a full layer (D113)', () => {
  // The growing bead, the laps that catch up with the ramp (and the body's
  // first, over the last of them), the laps under the rim and the thinning
  // bead: each bead's height against the gap at its move's two ends, read
  // off the layer below's path at the same angle round the axis (outerGaps).
  for (const [name, d, walls = 1] of [...gapCases, ...slantCases, ...starterPots, ...presets.map((p) => [p.meta.name, p, 2])]) {
    const { design, tp } = build(spiralEnds(d), walls);
    const h = design.layers.layerHeightMm;
    const first = Math.max(tp.model.baseLayers, 1);
    const L = tp.layerStarts.length - 1;
    const follows = (k) => k > first && (!onBody(tp.model, k) || !onBody(tp.model, k - 1));
    let read = 0;
    let most = 0;
    for (const { ends, layer: k, p } of outerGaps(tp, design.layers.beadWidthMm)) {
      if (k === first) continue;
      if (!follows(k)) {
        assert.equal(tp.heights[p], h, `${name}, layer ${k}: a bead on the body is a full layer`);
        continue;
      }
      if (Number.isNaN(ends)) continue;
      assert.ok(Math.abs(ends - tp.heights[p]) < 0.03 * h, `${name}, layer ${k}, point ${p}: a bead ${(tp.heights[p] / h).toFixed(3)} h high in a gap of ${(ends / h).toFixed(3)} h`);
      most = Math.max(most, tp.heights[p] / h);
      read += 1;
    }
    assert.ok(read > 50, `${name}: ${read} beads read`);
    // The catch-up laps lay more than a layer where the gap is more: up to
    // 1 + 1/CLIMB_LAYERS (1.17 h; 1.14 h on the cylinder slanting 8°).
    if (L > first + 2 * CLIMB_LAYERS + 3) assert.ok(most > 1 + 0.8 / CLIMB_LAYERS, `${name}: the highest bead off the body is ${most.toFixed(3)} h`);
  }
});

test('with Spiral ends on the growing and the thinning bead, the bead is as high as the gap under its middle (D113)', () => {
  for (const [name, d] of [...gapCases, ...slantCases, ...presets.map((p) => [p.meta.name, p])]) {
    const { design, tp } = build(spiralEnds(d));
    const h = design.layers.layerHeightMm;
    const w = design.layers.beadWidthMm;
    const L = tp.layerStarts.length - 1;
    assert.ok(tp.heights instanceof Float64Array, `${name}: the toolpath carries each bead's height`);
    let read = 0;
    for (const k of [Math.max(tp.model.baseLayers, 1), L - 1]) {
      const start = tp.layerStarts[k];
      const sx = tp.path[3 * start];
      const sy = tp.path[3 * start + 1];
      for (let p = start + 1; p < tp.layerStarts[k + 1]; p++) {
        if (tp.kinds[p] !== KIND.outer || tp.heights[p] >= h) continue;
        // The gap under the middle of the bead (its height is the mean along it).
        const x = (tp.path[3 * p] + tp.path[3 * p - 3]) / 2;
        const y = (tp.path[3 * p + 1] + tp.path[3 * p - 2]) / 2;
        const z = (tp.path[3 * p + 2] + tp.path[3 * p - 1]) / 2;
        // As outerGaps: by the layer's start the end of the layer below lies beside the bead.
        if (Math.hypot(x - sx, y - sy) < w) continue;
        const support = supportUnder(tp, k, x, y, w);
        if (support === -Infinity) continue;
        const gap = z - support;
        assert.ok(Math.abs(gap - tp.heights[p]) < 0.02 * h, `${name}, layer ${k}, point ${p}: a bead ${(tp.heights[p] / h).toFixed(3)} h high in a gap of ${(gap / h).toFixed(3)} h`);
        read += 1;
      }
    }
    assert.ok(read > 20, `${name}: ${read} beads read`);
  }
});

// ---------- Planar, the standard seam style (D129) ----------

const planarPots = [...everyPot, ...starterPotsOnBase, ...shortPots];

test('with Planar every wall layer climbs one layer over its seam ramp, from its seam where the layer below ended, and is level at (i + 1)·h everywhere else (D129)', () => {
  for (const [name, d, walls = 1] of planarPots) {
    const { design, tp } = build(d, walls);
    const h = design.layers.layerHeightMm;
    const nb = tp.model.baseLayers;
    const L = tp.layerZ.length;
    for (let i = Math.max(nb, 1); i < L; i++) {
      const top = (i + 1) * h;
      assert.ok(Math.abs(tp.layerZ[i] - top) < 1e-9, `${name}, layer ${i}: its top is at ${tp.layerZ[i]}`);
      // It starts on its seam marker (single floats), where the layer below ended, at that layer's top.
      const s = 3 * (i - nb);
      const end = tp.layerStarts[i] - 1;
      assert.ok(Math.abs(tp.path[3 * end + 2] - i * h) < 1e-9, `${name}: layer ${i - 1} ends at ${tp.path[3 * end + 2]}`);
      assert.ok(Math.abs(tp.seamLine[s + 2] - i * h) < 1e-4, `${name}, layer ${i}: its seam is at ${tp.seamLine[s + 2]}`);
      const onSeam = (q) => Math.hypot(tp.path[3 * q] - tp.seamLine[s], tp.path[3 * q + 1] - tp.seamLine[s + 1]) < 1e-4;
      assert.ok(onSeam(end) || onSeam(end + 1), `${name}, layer ${i}: it starts off its seam`);
      // Its outer beads climb from there over the ramp alone, then lie at its top.
      const zs = [];
      for (let p = tp.layerStarts[i]; p < tp.layerStarts[i + 1]; p++) if (tp.kinds[p] === KIND.outer) zs.push(tp.path[3 * p + 2]);
      let climbing = 0;
      while (climbing < zs.length && zs[climbing] < top - 1e-9) climbing++;
      for (let k = 0; k < climbing; k++) assert.ok(zs[k] >= (k ? zs[k - 1] : i * h) - 1e-12, `${name}, layer ${i}: the ramp drops at bead ${k}`);
      for (let k = climbing; k < zs.length; k++) assert.ok(Math.abs(zs[k] - top) < 1e-9, `${name}, layer ${i}: bead ${k} of ${zs.length} at ${zs[k]}, not at its top`);
      // The ramp is rampPoints points (D67), in a Pattern's range whole cells, at most half a lap.
      const ramp = tp.model.pattern?.inRange(i) ? zs.length / 2 : design.layers.seam.rampPoints;
      assert.ok(climbing <= ramp, `${name}, layer ${i}: ${climbing} beads climb, the ramp is ${ramp}`);
    }
  }
});

test('with Planar every wall bead is a full layer, but over the first wall layer\'s ramp, where it grows from nothing as high as the gap under it (D129)', () => {
  for (const [name, d, walls = 1] of planarPots) {
    const { design, tp } = build(d, walls);
    const h = design.layers.layerHeightMm;
    const first = Math.max(tp.model.baseLayers, 1);
    let ramp = 0;
    for (let p = tp.layerStarts[first]; p < tp.pointCount; p++) {
      if (tp.kinds[p] === KIND.none) continue;
      const z0 = tp.path[3 * p - 1];
      if (tp.layerOf[p] === first && tp.kinds[p] === KIND.outer && z0 < (first + 1) * h - 1e-9) {
        // The flat layer's top is first·h: the bead fills the gap under its middle.
        const gap = (z0 + tp.path[3 * p + 2]) / 2 - first * h;
        assert.ok(Math.abs(tp.heights[p] - gap) < 1e-9, `${name}, point ${p}: a bead ${(tp.heights[p] / h).toFixed(3)} h high in a gap of ${(gap / h).toFixed(3)} h`);
        ramp += 1;
      } else {
        // A full layer, but for a float's last bit where a ramp reads 1 a hair short.
        assert.ok(Math.abs(tp.heights[p] - h) < 1e-9, `${name}, layer ${tp.layerOf[p]}, point ${p} (kind ${tp.kinds[p]}): a bead ${tp.heights[p] / h} h high`);
      }
    }
    assert.ok(ramp > 0, `${name}: no bead on the first wall layer's ramp`);
  }
});

test('with Planar every full outer bead of each preset as shipped sits 0.89–1.06 layer heights on the bead below (D129)', () => {
  // Read by angle round the axis, as with Spiral ends (D113): from 0.894 h
  // on the Twisted column to 1.053 h on the Double gourd.
  for (const preset of presets) {
    const { design, tp } = build(preset);
    const h = design.layers.layerHeightMm;
    let full = 0;
    for (const { gap, layer, p } of outerGaps(tp, design.layers.beadWidthMm, true)) {
      if (tp.heights[p] !== h) continue;
      assert.ok(gap > 0.89 * h && gap < 1.06 * h, `${preset.meta.name}, layer ${layer}, point ${p}: ${(gap / h).toFixed(3)} h`);
      full += 1;
    }
    assert.ok(full > 2000, `${preset.meta.name}: ${full} full beads read`);
  }
});

test('with Planar the top layer stops TOP_STOP_BEADS bead widths along the path before its seam, on its inner loop with two walls, and the rim is level (D129)', () => {
  for (const [name, d, walls = 1] of [...variants, ...shortPots]) {
    const { design, tp } = build(d, walls);
    const w = design.layers.beadWidthMm;
    const nb = tp.model.baseLayers;
    const L = tp.layerZ.length;
    const s = 3 * (L - 1 - nb);
    const rim = L * design.layers.layerHeightMm;
    const last = tp.pointCount - 1;
    const stop = TOP_STOP_BEADS * w;
    assert.equal(tp.layerOf[last], L - 1, name);
    assert.ok(Math.abs(tp.path[3 * last + 2] - rim) < 1e-9, `${name}: the path ends ${(rim - tp.path[3 * last + 2]).toFixed(3)} mm under the rim`);
    if (walls === 1) {
      // The same loop laid whole, as the outer one of two walls: the path ends
      // on its last point at least `stop` along it before the loop's end.
      const whole = buildToolpath(normaliseDesign({ ...design, finish: { ...design.finish, walls: 2 } }), library, { walls: 1 });
      assert.equal(tp.kinds[last], KIND.outer, name);
      assert.deepEqual(tp.path.subarray(0, 3 * last + 3), whole.path.subarray(0, 3 * last + 3), name);
      let left = 0;
      for (let p = last + 1; p < whole.pointCount; p++) left += distance(whole.path, p, p - 1);
      const move = distance(whole.path, last + 1, last);
      assert.ok(left >= stop && left - move < stop, `${name}: it stops ${left.toFixed(2)} mm before its seam, the next move is ${move.toFixed(2)} mm`);
      assert.deepEqual(tp.stopTail, whole.path.subarray(3 * last + 3), `${name}: the points it leaves out (tp.stopTail)`);
    } else {
      // The outer loop runs whole, round to its seam's angle; the inner loop
      // runs level at the rim and stops before its start, a chord within a few
      // per cent of the path along it on these pots, and short of one move more.
      assert.equal(tp.kinds[last], KIND.inner, name);
      let q = last;
      while (tp.kinds[q] === KIND.inner) q--;
      assert.equal(tp.kinds[q], KIND.connector, name);
      const off = Math.atan2(tp.path[3 * q - 2], tp.path[3 * q - 3]) - Math.atan2(tp.seamLine[s + 1], tp.seamLine[s]);
      assert.ok(Math.cos(off) > 1 - 1e-9, `${name}: the outer loop ends off its seam`);
      let longest = 0;
      for (let p = q + 1; p <= last; p++) {
        assert.ok(Math.abs(tp.path[3 * p + 2] - rim) < 1e-9, `${name}: inner point ${p} is under the rim`);
        longest = Math.max(longest, distance(tp.path, p, p - 1));
      }
      const chord = Math.hypot(tp.path[3 * last] - tp.path[3 * q], tp.path[3 * last + 1] - tp.path[3 * q + 1]);
      assert.ok(chord >= 0.95 * stop && chord < stop + longest, `${name}: the inner loop stops ${chord.toFixed(2)} mm from its start`);
      // The points it leaves out (tp.stopTail) run on level at the rim, round to the loop's start.
      const tail = tp.stopTail;
      assert.ok(tail.length > 0, name);
      for (let k = 2; k < tail.length; k += 3) assert.ok(Math.abs(tail[k] - rim) < 1e-9, `${name}: the inner loop's rest is under the rim`);
      assert.ok(Math.hypot(tail.at(-3) - tp.path[3 * q], tail.at(-2) - tp.path[3 * q + 1]) < 1e-9, `${name}: the inner loop's rest ends off its start`);
    }
  }
});

test('with Planar the seam lies on one line up the pot: fixed, following the twist, or hidden, as set (D129)', () => {
  const TAU = 2 * Math.PI;
  const turn = (a) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  // A seam marker's angle round the axis less the twist up to its height.
  const angles = (d) => {
    const { tp } = build(d);
    const at = [];
    for (let k = 0; 3 * k < tp.seamLine.length; k++) {
      const [x, y, z] = tp.seamLine.subarray(3 * k, 3 * k + 3);
      at.push(turn(Math.atan2(y, x) - tp.model.twistPerMm * z));
    }
    return at;
  };
  // Fixed on the plain cylinder, following the Twisted column's 60°, hidden on the round Classic vase.
  for (const [name, d] of [['plain cylinder', cylinder()], ['Twisted column', presets[1]], ['Classic vase', presets[0]]]) {
    const at = angles(d);
    assert.ok(at.length > 15, name);
    for (const a of at) assert.ok(Math.abs(turn(a - at[0])) < 1e-6, `${name}: a seam ${(turn(a - at[0]) * 180 / Math.PI).toFixed(3)}° off the line`);
  }
});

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

// The outer wall beside the inner loop of wall layer i, read off the
// toolpath: the outer beads of layers i − 1, i and i + 1 that reach into the
// inner loop's height, from where the inner loop below ends to where this
// one does (tp.layerZ). Off the wall's body (D113) the layer climbs most of
// its lap and the bead of the layer above comes down beside its inner loop
// there; on the body that is the layer's own ramp and flat top. Each bead is
// read as its push, its distance from the axis less the plain wall's there
// (the wall model's `bare` at its angle and height), and put back on the
// plain wall at the inner loop's height and the angle read, no nearer the
// axis than the narrowest a wall may go (m.rMin), where a deep groove on a
// narrow neck is held. So the read leaves out what is not the Pattern's
// push: a bead above leans with the pot and turns with a twist, as the inner
// loop above it will; and a layer under the Pattern's range has more points
// round than the range has nodes, so its inner loop follows a lobe or a
// corner of the outline between two nodes of the layer above, whose straight
// move cuts across it (up to 0.56 mm on the Drape vase's lobes). `points`
// are those beads' angles round the axis and the wall there, `at` the
// innermost wall of the moves between two of them across an angle (NaN
// where none is).
function outerBeside(tp, i) {
  const m = tp.model;
  const { h, layerCount: L } = m;
  const nb = m.baseLayers;
  const top = tp.layerZ[i];
  const bottom = i > nb ? tp.layerZ[i - 1] : top - h;
  const bare = (angle, z) => m.centrePoint(m.plan.uAtAngle(angle - m.twistPerMm * z), z).bare;
  const wall = (angle, push) => Math.max(bare(angle, top) + push, m.rMin);
  const reaches = (p) => Math.min(tp.path[3 * p + 2], top) - Math.max(tp.path[3 * p + 2] - tp.heights[p], bottom) > 0.05 * h;
  const read = (p) => {
    const angle = Math.atan2(tp.path[3 * p + 1], tp.path[3 * p]);
    return [angle, Math.hypot(tp.path[3 * p], tp.path[3 * p + 1]) - bare(angle, tp.path[3 * p + 2])];
  };
  const points = [];
  const moves = [];
  for (let k = Math.max(i - 1, nb); k <= Math.min(i + 1, L - 1); k++) {
    for (let p = tp.layerStarts[k]; p < tp.layerStarts[k + 1]; p++) {
      if (tp.kinds[p] !== KIND.outer || !reaches(p)) continue;
      const [angle, push] = read(p);
      points.push([angle, wall(angle, push)]);
      if (p > tp.layerStarts[k] && tp.kinds[p - 1] === KIND.outer && reaches(p - 1)) moves.push([read(p - 1), [angle, push]]);
    }
  }
  const TAU = 2 * Math.PI;
  const at = (angle) => {
    let least = NaN;
    for (const [[a0, q0], [a1, q1]] of moves) {
      const span = (((a1 - a0) % TAU) + TAU) % TAU;
      if (span > Math.PI) continue;
      const da = (((angle - a0) % TAU) + TAU) % TAU;
      if (da > span + 1e-12) continue;
      const r = wall(angle, span > 0 ? q0 + (da / span) * (q1 - q0) : Math.min(q0, q1));
      if (!(r >= least)) least = r;
    }
    return least;
  };
  return { points, at };
}

// The Patterns a person starts with, and a row of "+" under a row of "-",
// whose rows have different deepest grooves.
const smoothWallPatterns = [...library.layerPatterns.map(({ id }) => id), 'user:tile'];
function twoSmoothWalls(preset, drawing, rampPoints = preset.layers.seam.rampPoints, style = preset.layers.seam.style) {
  const d = normaliseDesign(structuredClone(preset));
  d.finish.walls = 2;
  d.finish.innerWall = 'smooth';
  d.layers.seam.rampPoints = rampPoints;
  d.layers.seam.style = style;
  if (drawing === 'user:tile') d.assets = { 'user:tile': { kind: 'recipe', name: 'Rows', recipe: TILES.rows } };
  d.pattern = drawing ? newPattern(d, drawing) : null;
  return normaliseDesign(d);
}

// The presets' seam ramp of 4 points, and longer ones: a ramp's points from
// the row below rise beside the inner loop further round (rampBeside). With
// Planar a starter's range starts on the wall's body, where the ramp of the
// layer above comes down beside the inner loop (D129).
for (const preset of presets) for (const rampPoints of [preset.layers.seam.rampPoints, 12, 40]) for (const style of SEAM_STYLES) {
  test(`${preset.meta.name}, a ${rampPoints}-point seam ramp, ${style}: two smooth walls step in and out of a Pattern no more than a layer may lean`, () => {
    const plain = buildToolpath(twoSmoothWalls(preset, null, rampPoints, style), library, { walls: 2 });
    for (const drawing of smoothWallPatterns) {
      const design = twoSmoothWalls(preset, drawing, rampPoints, style);
      const tp = buildToolpath(design, library, { walls: 2 });
      const limit = leanLimitMm(design);
      const spacing = design.finish.wallSpacingMm;
      const nb = tp.layerZ.length - (tp.seamLine.length / 3);
      let below = null;
      for (let i = nb; i < tp.layerZ.length; i++) {
        const inner = wallByAngle(tp, i, KIND.inner);
        // The top layer has no inner loop of its own where the layer under it ends at the rim (D113).
        if (inner.points.length === 0) continue;
        const plainInner = wallByAngle(plain, i, KIND.inner);
        // Behind the outer wall's deepest groove, at every point round the pot. The two walls'
        // points lie at other angles, and a wall read by angle between its points strays at a
        // corner: up to 0.22 mm on the Square planter's rim, where both walls are plain and lie
        // exactly the spacing apart at each point of the outline. The outer wall is read off the
        // toolpath, every outer bead beside the inner loop's height (outerBeside): off the wall's
        // body (D113) the bead of the layer above comes down beside it over most of the lap.
        const outer = outerBeside(tp, i);
        for (const [angle, r] of outer.points) {
          // Planar's top layer stops before its seam on its inner loop (D129): no inner wall there.
          if (i === tp.layerZ.length - 1 && tp.model.planar && Number.isNaN(inner.at(angle))) continue;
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

test('with Spiral ends the highest inner loop stands a lean out from the Pattern\'s last row, further in only where a longer seam ramp rises beside it (D123)', () => {
  // A deep starter's range ends two layers under the rim, where its rows are
  // 10.66 mm deep. The highest inner loop's layer climbs its whole lap under
  // the rim, so its ramp's first points, still on the last row, lie beside
  // the inner loop below. With the presets' 4-point ramp it stands a lean
  // (6 mm) out from that row on every preset, 4.66 mm in, as before D113;
  // a shallower starter's (5.33 mm) is back on the plain wall. A 40-point
  // ramp's later points rise beside it, and it stands further in.
  for (const preset of presets) {
    for (const drawing of library.layerPatterns.map(({ id }) => id)) {
      const tp = buildToolpath(twoSmoothWalls(preset, drawing, undefined, 'spiralEnds'), library, { walls: 2 });
      const m = tp.model;
      const L = m.layerCount;
      const depths = innerWallDepths(m);
      const name = `${preset.meta.name} with ${drawing}`;
      assert.ok(depths[L - 3] < -5, `${name}: the Pattern's last row is ${depths[L - 3].toFixed(2)} mm deep`);
      assert.ok(Math.abs(depths[L - 2] - Math.min(0, depths[L - 3] + m.stepLimit)) < 1e-9, `${name}: the highest inner loop stands ${(-depths[L - 2]).toFixed(2)} mm in`);
      // The toolpath's inner loop stands there: the plain pot's moved in by that much.
      const plain = wallByAngle(buildToolpath(twoSmoothWalls(preset, null, undefined, 'spiralEnds'), library, { walls: 2 }), L - 2, KIND.inner);
      const inner = wallByAngle(tp, L - 2, KIND.inner);
      const offsets = inner.points.map(([angle, r]) => r - plain.at(angle)).filter((v) => !Number.isNaN(v)).sort((a, b) => a - b);
      assert.ok(Math.abs(offsets[offsets.length >> 1] - depths[L - 2]) < 0.05, `${name}: the inner loop stands ${offsets[offsets.length >> 1].toFixed(2)} mm off the plain one`);
    }
    const deeper = library.layerPatterns.filter(({ id }) => {
      const m = buildToolpath(twoSmoothWalls(preset, id, 40, 'spiralEnds'), library, { walls: 2 }).model;
      const depths = innerWallDepths(m);
      return depths[m.layerCount - 2] < Math.min(0, depths[m.layerCount - 3] + m.stepLimit) - 1;
    });
    assert.ok(deeper.length >= 4, `${preset.meta.name}: a 40-point ramp takes ${deeper.length} starters' highest inner loop further in`);
  }
});

test('where a tapering pot gets too slim for two walls far apart, the Pattern fades out and stays out (D114)', () => {
  // Radius 30 to 20 mm over 100 mm, walls 20 mm apart: from 24 mm on, the inner loop has no half a bead left.
  for (const innerWall of ['followPattern', 'smooth']) for (const knots of [[{ z: 0, r: 30 }, { z: 100, r: 20 }], [{ z: 0, r: 20 }, { z: 100, r: 30 }]]) {
    const d = cylinder({ height: 100, walls: 2 });
    Object.assign(d.layers, { beadWidthMm: 8, layerHeightMm: 5 });
    d.form.profile.knots = knots;
    Object.assign(d.finish, { wallSpacingMm: 20, innerWall });
    d.pattern = newPattern(normaliseDesign(d), 'lib:knit@1');
    const design = normaliseDesign(d);
    const name = `${innerWall}, radius ${knots[0].r} to ${knots[1].r} mm`;
    const { pattern: lp, profile } = buildToolpath(design, library, { walls: 2 }).model;
    const rows = [];
    for (let i = lp.first; i <= lp.last; i++) rows.push({ r: profile.at((i + 1) * 5), held: lp.held(i) });
    rows.sort((a, b) => b.r - a.r);   // from the widest layer to the slimmest
    assert.ok(rows[0].held > 0.3, `${name}: the widest layer keeps ${rows[0].held}`);
    rows.forEach(({ r, held }, k) => {
      if (r < 24) assert.equal(held, 0, `${name}: radius ${r} mm keeps ${held}`);
      if (k > 0) assert.ok(held <= rows[k - 1].held + 1e-9, `${name}: radius ${r} mm keeps ${held}, the wider layer beside it ${rows[k - 1].held}`);
    });
  }
});
test('on an oval too the Pattern stays out where a wall that follows it has no room, also where its own row does not reach in (D114)', () => {
  const d = cylinder({ height: 120, baseLayers: 0, walls: 2 });
  Object.assign(d.layers, { beadWidthMm: 8, layerHeightMm: 5 });
  d.form.profile.knots = [{ z: 0, r: 50 }, { z: 120, r: 34 }];
  d.form.plan.depthRatio = 0.6;
  Object.assign(d.finish, { wallSpacingMm: 20, innerWall: 'followPattern' });
  d.pattern = { ...newPattern(normaliseDesign(d), 'lib:diamond@1'), depthMm: 3 };
  const { model } = buildToolpath(normaliseDesign(d), library, { walls: 2 });
  const lp = model.pattern;
  let out = 0;
  for (let i = lp.first; i <= lp.last; i++) {
    if (0.6 * model.profile.at((i + 1) * 5) >= 24) continue;   // the short side has room for the inner loop
    assert.equal(lp.held(i), 0, `layer ${i}`);
    out++;
  }
  assert.ok(out > 5, `${out} layers without room`);
  assert.ok(lp.held(lp.first) > 0.5, `the widest layer keeps ${lp.held(lp.first)}`);
});
test('two walls on a pot at the smallest radius, two bead widths, are not too narrow in the print, as the preview says', () => {
  // Every point of the inner loops lies on its floor there, a rounding of the sine and cosine under it or over it.
  for (const innerWall of ['smooth', 'followPattern']) for (const [w, wallSpacingMm] of [[8, 7.2], [6, 5.4], [3, 2.7], [8, 20]]) {
    // Walls more than 1.5 bead widths apart need more room: half a bead for the inner loop.
    const radius = Math.max(2 * w, wallSpacingMm + w / 2);
    const d = cylinder({ height: 40, radius, walls: 2 });
    Object.assign(d.layers, { beadWidthMm: w, layerHeightMm: w / 2 });
    Object.assign(d.finish, { wallSpacingMm, innerWall });
    const count = (r) => {
      for (const k of d.form.profile.knots) k.r = r;
      const design = normaliseDesign(d);
      assert.ok(!computePreview(design, { library }).warnings.some((x) => x.id === 'narrow'));
      const tp = buildToolpath(design, library, { walls: 2 });
      return tp.issues.reduce((n, issue) => n + (issue & ISSUE.narrow ? 1 : 0), 0);
    };
    const name = `${innerWall}, bead ${w} mm, walls ${wallSpacingMm} mm apart`;
    assert.equal(count(radius), 0, name);
    // A shape that really is too narrow for the inner loop still says so.
    if (wallSpacingMm === 20) assert.ok(count(radius - 0.01) > 0, `${name}, 0.01 mm slimmer`);
  }
});

// The hold-back (D114) on the edge cases of #26, each with the deep starters
// (Knit reaches 2 × depth in, as the Ribs, Herringbone and Diamond do) and
// Seed (depth alone): no bead comes nearer the axis than two bead widths, in
// the preview's toolpath or the print's (finish.walls), so nothing is clamped
// there and nothing says "Too narrow".
const bud = () => normaliseDesign({ ...structuredClone(presets.find((p) => p.meta.name === 'Bud vase')), form: { ...presets.find((p) => p.meta.name === 'Bud vase').form, morph: null } });
const holdEdges = {
  'a 30 mm pot on a base of 2, two smooth walls, 2.5 mm layers': (id) => {
    const d = cylinder({ height: 30, radius: 21, baseLayers: 2, walls: 2 });
    Object.assign(d.layers, { beadWidthMm: 8, layerHeightMm: 2.5 });
    d.finish.wallSpacingMm = 7.2;
    d.pattern = newPattern(normaliseDesign(d), id);
    return d;
  },
  'a 20 mm pot on the bed, the Pattern on every layer': (id) => {
    const d = cylinder({ height: 20, radius: 20, baseLayers: 0 });
    Object.assign(d.layers, { beadWidthMm: 8, layerHeightMm: 5 });
    d.pattern = { ...newPattern(normaliseDesign(d), id), fromLayer: 1, toLayer: 4 };
    return d;
  },
  'the Bud vase, the Pattern from the foot to the rim': (id) => {
    const d = bud();
    d.pattern = { ...newPattern(d, id), fromLayer: 1, toLayer: 42 };
    return d;
  },
  'the Bud vase on a base of 2, two walls following the Pattern': (id) => {
    const d = bud();
    d.base.layers = 2;
    d.finish = { ...d.finish, walls: 2, innerWall: 'followPattern' };
    d.pattern = newPattern(normaliseDesign(d), id);
    return d;
  },
  'the Bud vase twisted 120°, slanted 5°': (id) => {
    const d = bud();
    d.form.twist = { degrees: 120 };
    d.pattern = { ...newPattern(d, id), slant: { degrees: 5, perFacet: false, toDegrees: 0 } };
    return d;
  },
  'the Bud vase 1.3 times as wide with Facets, slanted per facet': (id) => {
    // The Bud vase's own neck with Facets is under two bead widths without a Pattern.
    const d = bud();
    d.form.profile.knots = d.form.profile.knots.map((k) => ({ ...k, r: k.r * 1.3 }));
    d.form.morph = { map: 'lib:facets@1', repeats: 6, softnessMm: 2, blend: 0.3, strengthMm: 3, facets: { rows: 4, stagger: true, irregularity: 0.5, seed: 1, rimMm: 20 } };
    d.pattern = { ...newPattern(normaliseDesign(d), id), slant: { degrees: 2, perFacet: true, toDegrees: -3 } };
    return d;
  },
  'the Bud vase, softened half a cell': (id) => {
    const d = bud();
    d.pattern = { ...newPattern(d, id), softenCells: 0.5 };
    return d;
  },
  'a 3 m Bud vase': (id) => {
    const d = bud();
    d.form.height = 3000;
    d.form.profile.knots = d.form.profile.knots.map((k) => ({ ...k, z: (k.z * 3000) / 210 }));
    d.pattern = newPattern(normaliseDesign(d), id);
    return d;
  },
  'the smallest bead, 0.5 mm, on a 1.2 mm radius': (id) => {
    const d = cylinder({ height: 20, radius: 1.2, baseLayers: 2 });
    Object.assign(d.layers, { beadWidthMm: 0.5, layerHeightMm: 0.2 });
    d.finish.wallSpacingMm = 0.45;
    d.pattern = newPattern(normaliseDesign(d), id);
    return d;
  },
};
// The hold-back (D114) and a smooth inner wall (D123) read a layer's outer wall before it is laid,
// so what they walk must be the points the toolpath lays: also where the seam moves back or on with
// a twist, off the Pattern's grid, on a slanted one, and off the wall's body.
test('the walk along a layer\'s outer wall reads the very points the toolpath lays', () => {
  for (const preset of presets) for (const style of SEAM_STYLES) for (const [position, twist] of [['hidden', 0], ['fixed', 300], ['fixed', -300], ['followTwist', 90]]) {
    const d = structuredClone(preset);
    d.form.twist.degrees = twist;
    d.layers.seam = { rampPoints: twist > 0 ? 12 : 4, position, angleDeg: 40, style };
    d.base.layers = twist < 0 ? 2 : 0;
    d.pattern = newPattern(normaliseDesign(d), 'lib:knit@1');
    Object.assign(d.pattern, { fromLayer: 6, toLayer: 14, softenCells: twist ? 0.5 : 0, slant: { degrees: twist / 200, perFacet: false, toDegrees: 0 } });
    const tp = buildToolpath(normaliseDesign(d), library);
    const { model: m, layerStarts, path, seams, stopTail } = tp;
    // Planar's top layer stops before its seam (D129): the points it leaves out come after the path.
    const at = (p) => (p < tp.pointCount ? path.subarray(3 * p, 3 * p + 3) : stopTail.subarray(3 * (p - tp.pointCount), 3 * (p - tp.pointCount) + 3));
    for (let i = Math.max(m.baseLayers, 1); i < m.layerCount; i++) {
      const name = `${preset.meta.name}, ${style}, ${position} at ${twist}°, layer ${i}`;
      const end = i === m.layerCount - 1 ? tp.pointCount + stopTail.length / 3 : layerStarts[i + 1];
      // A step to where the path already is lays nothing.
      let p = layerStarts[i] - 1;
      const off = (q, x, y, z) => Math.max(Math.abs(at(q)[0] - x), Math.abs(at(q)[1] - y), Math.abs(at(q)[2] - z));
      walkOuterWall(m, i, seams, MAX_POINTS_PER_LAYER, (u, z, ramp) => {
        const { x, y } = m.centrePoint(u, z, i, 1 - ramp);
        if (off(p, x, y, z) < 1e-9) return;
        p++;
        assert.ok(p < end && off(p, x, y, z) < 1e-9, `${name}: point ${p - layerStarts[i]} of the walk is not the path's`);
      });
      assert.equal(p, end - 1, `${name}: the walk ends with the path`);
    }
  }
});
test('the hold-back keeps every bead two bead widths from the axis on the edge cases of #26, in the preview and the print, with either seam style (D114)', () => {
  for (const [edge, make] of Object.entries(holdEdges)) {
    for (const id of ['lib:knit@1', 'lib:seed@1']) for (const style of SEAM_STYLES) {
      const name = `${edge}, ${style}`;
      const design = normaliseDesign(make(id));
      design.layers.seam.style = style;
      const preview = computePreview(design, { library });
      assert.ok(!preview.warnings.some((w) => w.id === 'narrow'), `${name}, ${id}: ${preview.warnings.map((w) => w.message).join('; ')}`);
      const tp = buildToolpath(design, library, { walls: design.finish.walls });
      const { rMin } = tp.model;
      const lp = tp.model.pattern;
      let held = 0;
      for (let i = lp.first; i <= lp.last; i++) if (lp.held(i) < 1) held++;
      // Knit is held on each of these slim walls, and Seed on the shortest pots and the smallest bead.
      if (id === 'lib:knit@1') assert.ok(held > 0, `${name}: Knit is held nowhere`);
      assert.equal(preview.pattern.lessDeep === '', held === 0, `${name}, ${id}: ${preview.pattern.lessDeep}`);
      for (let p = 0; p < tp.pointCount; p++) {
        assert.equal(tp.issues[p] & ISSUE.narrow, 0, `${name}, ${id}: point ${p} is narrow`);
        if (tp.kinds[p] === KIND.outer && tp.layerOf[p] >= lp.first) {
          const r = Math.hypot(tp.path[3 * p], tp.path[3 * p + 1]);
          assert.ok(r >= rMin + HOLD_SLACK_MM - 1e-9, `${name}, ${id}: a bead ${r.toFixed(3)} mm from the axis`);
        }
      }
    }
  }
});

test('the hold-back keeps D123\'s two smooth walls: the presets that hold back are held on them, and no inner loop is clamped (D114)', () => {
  // The tests above read every starter on two smooth walls on every preset: the
  // inner wall 7.2 mm inside the outer wall, moving no more than a layer may lean.
  // On the slim ones the Pattern is held there too, inner loops and all.
  for (const name of ['Bud vase', 'Oval flask']) {
    for (const id of ['lib:knit@1', 'lib:rib-2x2@1', 'lib:diamond@1']) {
      const design = twoSmoothWalls(presets.find((p) => p.meta.name === name), id);
      const tp = buildToolpath(design, library, { walls: 2 });
      const lp = tp.model.pattern;
      let held = 0;
      for (let i = lp.first; i <= lp.last; i++) if (lp.held(i) < 1) held++;
      assert.ok(held > 5, `${name} with ${id}: ${held} layers held`);
      for (let p = 0; p < tp.pointCount; p++) assert.equal(tp.issues[p] & ISSUE.narrow, 0, `${name} with ${id}: point ${p} (kind ${tp.kinds[p]}) is narrow`);
    }
  }
});
