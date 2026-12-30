// The Pattern (D35–D43): a bead-scale bitmap, one row per layer, one cell per
// node. Slice 1 of docs/design/v2-pattern-studio.md §11.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEAM_STYLES, defaultDesign, normaliseDesign, setHeight, setLayerHeight } from '../core/design.js';
import { KIND, MAX_POINTS_PER_LAYER, buildToolpath, onBody, pointsAround } from '../core/toolpath.js';
import { designChecks } from '../core/checks.js';
import { normaliseDesignReport } from '../core/corrections.js';
import { normalisePrinter } from '../core/printer.js';
import { computePreview } from '../core/engine.js';
import { potNumbers } from '../core/numbers.js';
import { createProfile } from '../core/profile.js';
import { defaultPatternRange, fadeAt, layerCounts, nodesAround, patternReadout, plainWall, roundMm } from '../core/layer-pattern.js';
import { TILES, cylinder, library, linearDesign, presets, withPattern } from './support/fixtures.js';

const TAU = 2 * Math.PI;
const build = (d, walls = 1) => {
  const design = normaliseDesign(d);
  return { design, tp: buildToolpath(design, library, { walls }) };
};
const warningsOf = (design, tp) => designChecks(tp, design, normalisePrinter(null));

/**
 * The outer wall beads of layer i: their position around (u, from the angle:
 * a circle with no twist), their height and how far they sit off the profile.
 */
function layerPoints(design, tp, i) {
  const profile = createProfile(design.form.profile);
  const out = [];
  for (let p = tp.layerStarts[i]; p < tp.layerStarts[i + 1]; p++) {
    if (tp.kinds[p] !== KIND.outer) continue;
    const x = tp.path[3 * p];
    const y = tp.path[3 * p + 1];
    const z = tp.path[3 * p + 2];
    let u = Math.atan2(y, x) / TAU;
    if (u < 0) u += 1;
    out.push({ u, z, off: Math.hypot(x, y) - profile.at(z) });
  }
  return out;
}

/**
 * Checks a layer against a zigzag of ±depth: exact at every node, straight
 * between. Points before `fromU` only count as printed: the layer's start,
 * where it changes over from the row below (D60).
 */
function assertZigzag(points, N, depth, label, fromU = 0) {
  const nodes = new Set();
  for (const { u, off } of points) {
    const x = u * N;
    const j = Math.round(x);
    if (Math.abs(x - j) < 1e-6) {
      const node = j % N;
      nodes.add(node);
      if (u < fromU - 1e-9) continue;
      assert.ok(Math.abs(off - (node % 2 ? -depth : depth)) < 1e-9, `${label}: node ${node} at ${off}`);
    } else if (u >= fromU - 1e-9) {
      const j0 = Math.floor(x);
      const f = x - j0;
      const a = j0 % 2 ? -depth : depth;
      assert.ok(Math.abs(off - (a + f * (-a - a))) < 1e-9, `${label}: between nodes at u ${u}, ${off}`);
    }
  }
  assert.equal(nodes.size, N, `${label}: every node prints`);
}

test('a 2-column in/out tile prints as an exact zigzag at ± depth, node for node', () => {
  const { design, tp } = build(withPattern(cylinder({ height: 30, radius: 30, baseLayers: 2 })));
  const lp = tp.model.pattern;
  // 2π·30 mm round, 3 mm apart, 2 columns: 31 whole repeats.
  assert.equal(lp.repeats, 31);
  assert.equal(lp.nodes, 62);
  assert.ok(Math.abs(lp.spacingMinMm - (TAU * 30) / 62) < 1e-9);
  // From 6 mm to 24 mm: the layers whose middles lie in between.
  assert.deepEqual([lp.first, lp.last], [4, 15]);
  // Crisp, a layer has its nodes and nothing else (D58).
  assert.equal(tp.model.patternPoints, 62);
  // The first layer comes in from the plain wall over the seam ramp: 15 mm, 5 whole cells.
  for (let i = lp.first; i <= lp.last; i++) {
    assertZigzag(layerPoints(design, tp, i), 62, 0.75, `layer ${i}`, i === lp.first ? 5 / 62 : 0);
  }
  // Outside the range the wall is plain, and the base never has the Pattern.
  for (const i of [0, 1, 2, 3, 16, 19]) {
    // Layer 16 leaves the last row over its seam ramp.
    for (const { u, off } of layerPoints(design, tp, i)) {
      if (i === 16 && u < 0.1) continue;
      assert.ok(Math.abs(off) < 1e-9, `layer ${i}: ${off}`);
    }
  }
});

test('the seam never steps sideways: a layer starts on the row below and changes over on the ramp', () => {
  // The knit changes row every layer; the seam is fixed at u = 0, on a node.
  // One range runs up the whole wall, so every wall layer is read: the
  // growing bead's, the laps that catch up with the ramp, those under the
  // rim and the top one (D113) start on the row below with a move along the
  // wall and lay their own row past the ramp, as the body's do. The other
  // lies on the body, with a plain layer above it. Only on the wall's body
  // does a layer climb over the ramp alone, so only there is the climb
  // shared out over the ramp's cells: with Planar every wall layer is on it
  // (D129), with Spiral ends all but those at the ends (D113).
  for (const [fromMm, toMm] of [[0, 40], [12, 22]]) for (const style of SEAM_STYLES) {
    const d = withPattern(cylinder({ height: 40, radius: 30 }), TILES.knit, { fromMm, toMm });
    d.layers.seam.style = style;
    const { design, tp } = build(d);
    const lp = tp.model.pattern;
    const h = design.layers.layerHeightMm;
    const P = tp.path;
    const L = tp.layerStarts.length - 1;
    const first = Math.max(design.base.layers, 1);
    if (fromMm === 0) assert.ok(lp.first <= first && lp.last >= L - 1, `range ${lp.first}–${lp.last} of ${L} layers`);
    else assert.ok(onBody(tp.model, lp.first) && onBody(tp.model, lp.last + 1));
    const cells = design.layers.seam.rampPoints;
    assert.ok(cells >= 2, 'the ramp spans several cells');
    let body = 0;
    for (let i = Math.max(lp.first, first); i <= Math.min(lp.last + 1, L - 1); i++) {
      const p = tp.layerStarts[i];
      const at = `${style}, range ${fromMm}–${toMm} mm, layer ${i}`;
      // No bead goes sideways at the seam (it would be up to the 0.75 mm depth): the first move runs along the wall.
      const step = Math.hypot(P[3 * p] - P[3 * p - 3], P[3 * p + 1] - P[3 * p - 2]);
      assert.ok(step > 1, `${at} starts with a step of ${step}`);
      if (i > lp.last) continue;
      // Past the ramp the nodes are the layer's own row.
      for (const { u, off } of layerPoints(design, tp, i)) {
        const j = Math.round(u * lp.nodes) % lp.nodes;
        if (j < cells) continue;
        assert.ok(Math.abs(off - lp.at(i, j / lp.nodes)) < 1e-9, `${at}, node ${j}`);
      }
      if (!onBody(tp.model, i)) continue;
      // The climb is shared out evenly over the ramp's cells, then the layer runs flat.
      for (let c = 1; c <= cells + 1; c++) {
        const want = i * h + h * Math.min(c / cells, 1);
        assert.ok(Math.abs(P[3 * (p + c - 1) + 2] - want) < 1e-9, `${at}, cell ${c}`);
      }
      body += 1;
    }
    assert.ok(body >= 5, `${style}: ${body} layers of the range on the body`);
    if (fromMm === 0) assert.ok(style === 'planar' ? body === L - first : body <= L - first - 10, `${style}: ${body} of ${L - first} wall layers on the body`);
  }
});

test('Soften adds the same points to every gap, on a smooth curve, and counts them', () => {
  const crisp = build(withPattern(cylinder({ height: 30, radius: 30 }), TILES.knit));
  const soft = build(withPattern(cylinder({ height: 30, radius: 30 }), TILES.knit, { softenCells: 0.5 }));
  const lp = soft.tp.model.pattern;
  assert.equal(crisp.tp.model.pattern.extra, 0);
  assert.equal(lp.nodes, crisp.tp.model.pattern.nodes, 'Soften keeps the nodes');
  // About 3 mm between nodes and a 3 mm bead: a point in between brings it to half a bead.
  assert.ok(lp.extra >= 1);
  assert.equal(soft.tp.model.patternPoints, lp.nodes * (lp.extra + 1));
  for (let i = lp.first + 1; i <= lp.last; i++) {
    assert.equal(soft.tp.layerStarts[i + 1] - soft.tp.layerStarts[i], lp.nodes * (lp.extra + 1), `layer ${i}`);
  }
  // The readout counts them, a layer and over the Pattern's layers.
  const r = patternReadout(soft.design, library);
  assert.equal(r.pointsPerLayer, lp.nodes * (lp.extra + 1));
  assert.equal(r.points, r.pointsPerLayer * (lp.last - lp.first + 1));
  assert.equal(patternReadout(crisp.design, library).pointsPerLayer, lp.nodes);
  // The curve passes through the nodes and runs smoothly in between: halfway
  // between two nodes it leaves the straight line where the wall turns.
  const i = lp.first + 3;
  let bent = 0;
  for (let j = 0; j < lp.nodes; j++) {
    const a = lp.at(i, j / lp.nodes);
    const b = lp.at(i, (j + 1) / lp.nodes);
    const mid = lp.at(i, (j + 0.5) / lp.nodes);
    assert.ok(Math.abs(mid) <= lp.depthMm + 1e-9);
    if (Math.abs(mid - (a + b) / 2) > 1e-4) bent++;
  }
  assert.ok(bent > 0, 'the points in between leave the straight line');
});

test('columns line up on a tapered pot, with the same point count on every layer', () => {
  // From above the base and the growing bead's layer (D113), which may start
  // with a step onto its seam, so only the Pattern shapes the counts.
  const d = withPattern(linearDesign([[0, 25], [45, 45]]), TILES.zigzag, { fromMm: 12, toMm: 39 });
  const { design, tp } = build(d);
  const lp = tp.model.pattern;
  // The spacing is measured on the average layer in the range (#14): the
  // whole number of tiles that comes nearest the 3 mm asked for there.
  const profile = createProfile(design.form.profile);
  let mean = 0;
  for (let i = lp.first; i <= lp.last; i++) mean += profile.at((i + 1) * design.layers.layerHeightMm) / (lp.last - lp.first + 1);
  assert.equal(lp.repeats, Math.round((TAU * mean) / (2 * 3)));
  assert.ok(Math.abs(lp.spacingMm - 3) < 0.05, `spacing ${lp.spacingMm}`);
  assert.ok(lp.spacingMinMm < lp.spacingMm && lp.spacingMm < lp.spacingMaxMm);
  // Crisp, the nodes are the only points, also where the pot is wider (D58).
  const n = tp.model.patternPoints;
  assert.equal(n, lp.nodes);
  const h = design.layers.layerHeightMm;
  assert.ok(lp.first > Math.max(design.base.layers, 1));
  for (let i = lp.first; i <= lp.last; i++) {
    assert.equal(pointsAround(tp.model, i * h, (i + 1) * h).n, n, `layer ${i}`);
    assert.equal(tp.layerStarts[i + 1] - tp.layerStarts[i], n, `points on layer ${i}`);
    // The first layer comes in from the plain wall over its seam ramp (D60).
    assertZigzag(layerPoints(design, tp, i), lp.nodes, 0.75, `layer ${i}`, i === lp.first ? 0.2 : 0);
  }
  // Below the range the layers follow the bead spacing as before.
  assert.notEqual(pointsAround(tp.model, 2 * h, 3 * h).n, n);
});

test('one row is one layer, also after the layer height changes', () => {
  for (const layerHeightMm of [1.5, 1.2]) {
    const d = withPattern(cylinder({ height: 30, radius: 30 }), TILES.stack, { depthMm: 0.5 });
    d.layers.layerHeightMm = layerHeightMm;
    const { design, tp } = build(d);
    const lp = tp.model.pattern;
    for (let k = 0; k < 6; k++) {
      const i = lp.first + k;
      // A node across the pot from the seam, clear of the ramp.
      const across = Math.floor(lp.nodes / 2) / lp.nodes;
      const first = layerPoints(design, tp, i).find((pt) => Math.abs(pt.u - across) < 1e-6);
      assert.ok(Math.abs(first.off - [0.5, 0, -0.5][k % 3]) < 1e-9, `h ${layerHeightMm}, row ${k}: ${first.off}`);
    }
  }
});

test('bead support flags a bridge over half a bead and not at it; the Pattern is exempt from the overhang rule', () => {
  // Rows of out over in: each layer steps 2 × depth off the one below.
  const at = (depthMm, rules) => {
    const d = withPattern(cylinder({ height: 30, radius: 30 }), TILES.rows, { depthMm });
    // Half a bead here, unless the test sets the rule (the standard is 70 %, D61).
    d.rules = rules ?? { ...d.rules, supportRatio: 0.5 };
    const { design, tp } = build(d);
    return warningsOf(design, tp).map((w) => w.id);
  };
  // A quarter bead deep: out over in is exactly half a bead.
  assert.deepEqual(at(0.75), []);
  assert.deepEqual(at(0.76), ['support']);
  // Steps of 2.8 mm, past the 2.25 mm the pot itself may lean at: still only bead support.
  assert.deepEqual(at(1.4), ['support']);
  // The rule is a design setting.
  assert.deepEqual(at(0.85, { restShare: 0.25, supportRatio: 0.6 }), []);
  assert.deepEqual(at(0.95, { restShare: 0.25, supportRatio: 0.6 }), ['support']);
});

test('bead support counts the sharp start and stop of the range and every other term', () => {
  // A single row of out cells starts a full half bead out from the plain layer below.
  const flat = { kind: 'bitmap', columns: 1, rows: 1, cells: '+' };
  const d = withPattern(cylinder({ height: 30, radius: 30 }), flat, { depthMm: 1.5 });
  d.rules.supportRatio = 0.5;
  const { design, tp } = build(d);
  const w = warningsOf(design, tp).find((x) => x.id === 'support');
  assert.equal(w, undefined, 'exactly half a bead at the start and the stop');
  // A leaning profile adds to the step.
  const cone = withPattern(linearDesign([[0, 30], [30, 31.5]]), flat, { depthMm: 1.5 });
  cone.rules.supportRatio = 0.5;
  const built = build(cone);
  const warning = warningsOf(built.design, built.tp).find((x) => x.id === 'support');
  assert.ok(warning, 'the start of the range steps out past half a bead on a flaring wall');
  // Heights are layer tops: the first layer in the range ends at 7.5 mm.
  // A warning (D115; a note before, #11): the whole lap hangs free, far more
  // than three bead widths. The run goes on over the seam (review round 1
  // of #26) and ends on the next layer's first bead, the move over the seam
  // back onto clay, which is flagged with it: that layer ends at 9 mm.
  assert.equal(warning.severity, 'warning');
  assert.match(warning.message, /^Pattern bridges too far between 8 and 9 mm$/);
});

test('Fade runs over From–To and never changes the drawing', () => {
  const run = (fade) => {
    const { design, tp } = build(withPattern(cylinder({ height: 30, radius: 30 }), TILES.zigzag, { fade }));
    const lp = tp.model.pattern;
    const nodeOff = (i, j) => layerPoints(design, tp, i).find((pt) => Math.abs(pt.u * lp.nodes - j) < 1e-6).off;
    return { design, lp, nodeOff };
  };
  // Node 30 is across the pot from the seam, clear of the ramp.
  const up = run({ shape: 'fadesUp', amount: 1 });
  assert.ok(Math.abs(up.nodeOff(up.lp.first, 30) - 0.75) < 1e-9, 'full at From');
  assert.ok(Math.abs(up.nodeOff(up.lp.last, 30)) < 1e-9, 'gone at To');
  const down = run({ shape: 'fadesDown', amount: 0.5 });
  assert.ok(Math.abs(down.nodeOff(down.lp.first, 30) - 0.375) < 1e-9, 'half at From');
  assert.ok(Math.abs(down.nodeOff(down.lp.last, 30) - 0.75) < 1e-9, 'full at To');
  const middle = run({ shape: 'middle', amount: 1 });
  assert.ok(Math.abs(middle.nodeOff(middle.lp.first, 30) - 0.75) < 1e-9);
  assert.ok(Math.abs(middle.nodeOff(middle.lp.last, 30) - 0.75) < 1e-9);
  // Diagonal: a band without pattern that winds once round over From–To.
  assert.equal(fadeAt({ shape: 'diagonal', amount: 1 }, 0, 0.5), 0);
  assert.equal(fadeAt({ shape: 'diagonal', amount: 1 }, 0.25, 0.25), 0);
  assert.equal(fadeAt({ shape: 'diagonal', amount: 1 }, 0, 0), 1);
  assert.equal(fadeAt({ shape: 'even', amount: 1 }, 0.5, 0.5), 1);
  // The drawing in the design stays in / flat / out.
  assert.equal(up.design.assets['user:tile'].recipe.cells, '+-');
});

test('Soften blurs the cells, wrapping round the tile, and keeps the zigzag symmetric', () => {
  const { design, tp } = build(withPattern(cylinder({ height: 30, radius: 30 }), TILES.zigzag, { softenCells: 0.5 }));
  const lp = tp.model.pattern;
  const pts = layerPoints(design, tp, lp.first);
  const node = (j) => pts.find((pt) => Math.abs(pt.u * lp.nodes - j) < 1e-6).off;
  // Away from the seam, where the first layer comes in from the plain wall.
  assert.ok(node(30) > 0.05 && node(30) < 0.75, `${node(30)}`);
  assert.ok(Math.abs(node(31) + node(30)) < 1e-6, 'the wrap keeps in and out the same depth');
  assert.equal(design.assets['user:tile'].recipe.cells, '+-');
});

test('density: points per layer is a whole number of tiles; spacing snaps to whole repeats; both clamp at the cap', () => {
  assert.deepEqual(nodesAround({ by: 'points', points: 100, spacingMm: 3 }, 3, 500), { repeats: 33, nodes: 99, clamped: false });
  assert.deepEqual(nodesAround({ by: 'spacing', points: 0, spacingMm: 3 }, 4, 100), { repeats: 8, nodes: 32, clamped: false });
  assert.deepEqual(nodesAround({ by: 'spacing', points: 0, spacingMm: 3 }, 4, 5), { repeats: 1, nodes: 4, clamped: false });
  assert.deepEqual(nodesAround({ by: 'points', points: 1600, spacingMm: 3 }, 7, 0), { repeats: 228, nodes: 1596, clamped: true });
  // The points face keeps its count when the pot changes size.
  for (const radius of [30, 60]) {
    const d = withPattern(cylinder({ height: 30, radius }), TILES.knit, { density: { by: 'points', spacingMm: 3, points: 96 } });
    const { tp } = build(d);
    assert.equal(tp.model.pattern.nodes, 96);
    assert.ok(tp.model.patternPoints <= MAX_POINTS_PER_LAYER);
  }
});
test('Soften adds no more points between the nodes than a layer has room for', () => {
  // Half a 3 mm bead apart, 100 nodes on 2827 mm round would take 18 points each: 1900 a layer.
  const r = patternReadout(normaliseDesign(withPattern(cylinder({ radius: 450 }), TILES.zigzag, { softenCells: 0.5, density: { by: 'points', points: 100, spacingMm: 3 } })), library);
  assert.deepEqual([r.nodes, r.extra, r.pointsPerLayer], [100, 15, MAX_POINTS_PER_LAYER]);
});
test('the pot\'s numbers count the wall above the base', () => {
  const n = potNumbers(normaliseDesign(cylinder({ height: 30, baseLayers: 4 })), library);
  assert.deepEqual([n.layers, n.baseLayers, n.wallLayers, n.grid.layers], [20, 4, 16, 16]);
  // One mm out for every mm up: the wall's layers are 30.25 mm from the axis on average, all layers, which a Morph's map covers, 25.75 mm.
  const cone = potNumbers(normaliseDesign(linearDesign([[0, 10], [30, 40]], { base: { layers: 6 } })), library);
  const round = (r) => Math.round(TAU * r * 100) / 100;
  assert.equal(cone.wallLayers, 14);
  assert.equal(cone.grid.pointsRound, Math.round((TAU * 30.25) / 3));
  assert.deepEqual([cone.morphMap.roundMm, cone.morphMap.roundNarrowestMm, cone.morphMap.roundWidestMm], [round(25.75), round(11.5), round(40)]);
});
test('the wall round the pot is measured at the top of each layer', () => {
  // One mm out for every mm up, from 10 to 41: the tops of layers 0 to 3 are at 1.5 to 6 mm.
  const d = normaliseDesign(linearDesign([[0, 10], [31, 41]]));
  const radii = (first, last) => Object.values(roundMm(plainWall(d), d, first, last)).map((mm) => Math.round((mm / TAU) * 1e6) / 1e6);
  assert.deepEqual(radii(0, 3), [13.75, 11.5, 16], 'the mean, the least and the most');
  assert.deepEqual(radii(20, 20), [41, 41, 41], 'the top layer ends half a mm over the rim');
  assert.deepEqual(radii(5, 4), [25.5, 25.5, 25.5], 'without a layer, halfway up');
});

test('every layer in the range starts on the seam column, and the seam moves at most a bead a layer all the way up (D65)', () => {
  for (const preset of presets) {
    for (const position of ['hidden', 'fixed', 'followTwist']) {
      const d = withPattern(structuredClone(preset), TILES.knit, { fromMm: 30, toMm: 90 });
      d.layers.seam.position = position;
      const { design, tp } = build(d);
      const lp = tp.model.pattern;
      const w = design.layers.beadWidthMm;
      const profile = createProfile(design.form.profile);
      const name = `${preset.meta.name}, ${position}`;
      // Hidden takes the knit's quiet column (1); the others the node nearest
      // their angle, on any column (#17), and keep that column all the way up.
      const first = Math.round(tp.seams[lp.first] * lp.nodes);
      const column = position === 'hidden' ? 1 : ((first % lp.columns) + lp.columns) % lp.columns;
      for (let i = lp.first; i <= lp.last; i++) {
        const x = tp.seams[i] * lp.nodes;
        assert.ok(Math.abs(x - Math.round(x)) < 1e-9, `${name}: layer ${i} seam at node ${x}`);
        assert.equal(((Math.round(x) % lp.columns) + lp.columns) % lp.columns, column, `${name}: layer ${i}`);
        assert.equal(tp.seams[i], tp.seams[lp.first], `${name}: layer ${i} keeps the seam's place`);
      }
      for (let i = 1; i < tp.seams.length; i++) {
        let du = tp.seams[i] - tp.seams[i - 1];
        du -= Math.round(du);
        const moved = Math.abs(du) * profile.at((i + 1) * design.layers.layerHeightMm) * tp.model.plan.unitPerimeter;
        // A fixed seam on the twisting pot turns against the twist outside the range, as before.
        if (position === 'fixed' && design.form.twist.degrees !== 0 && !lp.inRange(i) && !lp.inRange(i - 1)) continue;
        assert.ok(moved <= w + 1e-6, `${name}: layer ${i} seam moved ${moved.toFixed(2)} mm`);
      }
    }
  }
});

test('a hidden seam takes the column where the rows change least, a groove before a flat one (D66)', () => {
  // Columns 2 (flat) and 4 (in) never change; the rest do.
  const recipe = { kind: 'bitmap', columns: 5, rows: 3, cells: '+-0+-' + '-+0--' + '++0--' };
  const d = withPattern(cylinder({ height: 30, radius: 30 }), recipe, { fromMm: 9, toMm: 24 });
  d.layers.seam = { rampPoints: 1, position: 'hidden', angleDeg: 0 };
  const { tp } = build(d);
  const lp = tp.model.pattern;
  assert.equal(lp.seamColumn(1), 4);
  for (let i = lp.first; i <= lp.last; i++) assert.equal(Math.round(tp.seams[i] * lp.nodes) % lp.columns, 4, `layer ${i}`);
  // Over a longer ramp the cells after the column count too, less and less.
  assert.equal(TILES.knit.columns, 4);
  const knit = build(withPattern(cylinder({ height: 30, radius: 30 }), TILES.knit)).tp.model.pattern;
  assert.equal(knit.seamColumn(4), 1);
  assert.equal(knit.seamColumn(1), 1);
});

test('a drawing that is missing prints plain and says so', () => {
  const d = withPattern(cylinder(), TILES.zigzag);
  d.pattern.drawing = 'user:gone';
  const { design, tp } = build(d);
  assert.equal(tp.model.pattern, null);
  assert.deepEqual(warningsOf(design, tp).map((w) => w.id), ['missingPattern']);
  // A library drawing resolves from library.layerPatterns.
  const lib = { ...library, layerPatterns: [{ id: 'lib:zigzag@1', name: 'Zigzag', recipe: TILES.zigzag }] };
  d.pattern.drawing = 'lib:zigzag@1';
  const n = normaliseDesign(d);
  assert.equal(buildToolpath(n, lib).model.pattern.nodes, 62);
});

test('normalising a Pattern clamps it to the bead and the pot', () => {
  const d = defaultDesign();
  assert.equal(d.pattern, null);
  assert.equal(normaliseDesign({ ...d, pattern: { drawing: 7 } }).pattern, null);
  assert.equal(normaliseDesign({ ...d, pattern: 'knit' }).pattern, null);
  const n = normaliseDesign({
    ...d,
    pattern: {
      drawing: 'lib:knit@1', depthMm: 9, density: { by: 'lots', spacingMm: 0.1, points: 9000.4 },
      fromLayer: 400, toLayer: -3, fade: { shape: 'sideways', amount: 3 }, softenCells: -1,
    },
  });
  assert.deepEqual(n.pattern, {
    // The standard 8 mm bead (D62): two thirds of it deep at most (D61), half of it apart at least (#14), inset (#15).
    drawing: 'lib:knit@1', depthMm: (2 / 3) * 8, density: { by: 'spacing', spacingMm: 4, points: 1600 },
    // The range is whole wall layers, on the wall, From no higher than To (#20).
    fromLayer: 1, toLayer: 34, fade: { shape: 'even', amount: 1 }, softenCells: 0, slant: { degrees: 0, perFacet: false, toDegrees: 0 }, sits: 'inset',
  });
  // Soften stops at a cell (#15).
  assert.equal(normaliseDesign({ ...d, pattern: { drawing: 'lib:knit@1', softenCells: 1.5 } }).pattern.softenCells, 1);
  // Missing fields get the defaults: two thirds of a bead deep (D61), a bead
  // apart (#14), on the layers from 8 mm to 10 mm below the rim (#20), cut into the wall (#15).
  const bare = normaliseDesign({ ...d, pattern: { drawing: 'lib:knit@1' } }).pattern;
  assert.deepEqual(bare, {
    drawing: 'lib:knit@1', depthMm: (2 / 3) * 8, density: { by: 'spacing', spacingMm: 8, points: 96 },
    fromLayer: 3, toLayer: 32, fade: { shape: 'even', amount: 1 }, softenCells: 0, slant: { degrees: 0, perFacet: false, toDegrees: 0 }, sits: 'inset',
  });
  const plain = normaliseDesign(cylinder({ height: 80 }));
  // 1.5 mm layers over a base of two: 8 mm is wall layer 4, 70 mm wall layer 45.
  assert.deepEqual(defaultPatternRange(plain), { fromLayer: 4, toLayer: 45 });
});

test('the Pattern\'s range is wall layers: the height keeps the first, and a last near the rim keeps its place under it (#20)', () => {
  const d = defaultDesign();
  const at = (fromLayer, toLayer, mm) => {
    const x = normaliseDesign({ ...d, pattern: { drawing: 'lib:knit@1', fromLayer, toLayer } });
    setHeight(x, mm);
    return [x.pattern.fromLayer, x.pattern.toLayer];
  };
  // 34 wall layers at 170 mm, 68 at 340 mm, 20 at 100 mm.
  assert.deepEqual(at(1, 34, 340), [1, 68], 'a Pattern to the top runs to the top');
  assert.deepEqual(at(3, 32, 340), [3, 66], 'the starting range keeps stopping two layers under the rim');
  assert.deepEqual(at(2, 10, 340), [2, 10], 'a band near the foot stays where it is');
  assert.deepEqual(at(3, 32, 100), [3, 18]);
  assert.deepEqual(at(15, 30, 60), [8, 8], 'a pot too low for the range keeps a layer of it');
  // Normalising keeps the layers, whatever the layer height or base; the range only stays on the wall.
  const x = normaliseDesign({ ...d, pattern: { drawing: 'lib:knit@1', fromLayer: 3, toLayer: 34 } });
  assert.deepEqual([normaliseDesign({ ...x, layers: { ...x.layers, layerHeightMm: 2.5 } }).pattern.toLayer], [34]);
  assert.deepEqual([normaliseDesign({ ...x, layers: { ...x.layers, layerHeightMm: 10 } }).pattern.toLayer], [17]);
  assert.deepEqual([normaliseDesign({ ...x, base: { ...x.base, layers: 2 } }).pattern.toLayer], [32]);
});

test('the layer height keeps the Pattern where it is on the pot (#44)', () => {
  const d = defaultDesign();
  const at = (fromLayer, toLayer, base = 0) => normaliseDesign({ ...d, base: { ...d.base, layers: base }, pattern: { drawing: 'lib:knit@1', fromLayer, toLayer } });
  // Where From's layer starts and To's ends, from the foot (D125).
  const place = (x) => {
    const { base } = layerCounts(x);
    const h = x.layers.layerHeightMm;
    return [(base + x.pattern.fromLayer - 1) * h, (base + x.pattern.toLayer) * h];
  };
  // The issue's pot: 170 mm, no base, the Pattern on layers 10 to 25, 45–125 mm.
  const x = at(10, 25);
  for (const [h, range] of [[2.5, [19, 50]], [1, [46, 125]], [5, [10, 25]]]) {
    setLayerHeight(x, h);
    assert.deepEqual([x.layers.layerHeightMm, x.pattern.fromLayer, x.pattern.toLayer], [h, ...range], `${h} mm`);
    assert.deepEqual(place(x), [45, 125], `${h} mm`);
  }
  // Every range, with and without a base: 5 → 2.5 → 1 → 5 mm keeps it within a layer of where it was,
  // one from the first wall layer still starts there, one to the top still runs to the top, and the base keeps its layers.
  for (const base of [0, 2]) {
    const { wall } = layerCounts(at(1, 1, base));
    for (let from = 1; from <= wall; from++) {
      for (let to = from; to <= wall; to++) {
        const y = at(from, to, base);
        const [fromMm, toMm] = place(y);
        for (const h of [2.5, 1, 5]) {
          setLayerHeight(y, h);
          const name = `base ${base}, layers ${from}–${to} at ${h} mm`;
          const [fromNow, toNow] = place(y);
          if (from === 1) assert.equal(y.pattern.fromLayer, 1, name);
          else assert.ok(Math.abs(fromNow - fromMm) <= h, `${name}: from ${fromNow} mm, was ${fromMm} mm`);
          if (to === wall) assert.equal(y.pattern.toLayer, layerCounts(y).wall, name);
          else assert.ok(Math.abs(toNow - toMm) <= h, `${name}: to ${toNow} mm, was ${toMm} mm`);
          assert.equal(y.base.layers, base, name);
        }
        assert.deepEqual([y.pattern.fromLayer, y.pattern.toLayer], [from, to], `base ${base}, layers ${from}–${to} back at 5 mm`);
      }
    }
  }
});

test('a design from before version 7 keeps its Pattern on the layers its heights printed on (#20)', () => {
  for (const preset of presets) {
    for (const [fromMm, toMm] of [[8, preset.form.height - 10], [20, 100], [0, preset.form.height], [33.3, 47.1]]) {
      for (const base of [0, 2]) {
        const v6 = { ...structuredClone(preset), version: 6, pattern: { drawing: 'lib:knit@1', fromMm, toMm } };
        v6.base.layers = base;
        const n = normaliseDesign(v6);
        const h = n.layers.layerHeightMm;
        const layers = Math.round(n.form.height / h);
        // The rule before version 7: the layers whose middle lies between From and To, never the base.
        const to = Math.min(toMm, n.form.height);
        const from = Math.min(fromMm, Math.max(to - h, 0));
        const first = Math.max(base, Math.ceil(from / h - 0.5 - 1e-9));
        const last = Math.min(layers - 1, Math.floor(to / h - 0.5 + 1e-9));
        if (first > last) continue;
        const { tp } = build(n);
        const name = `${preset.meta.name} ${fromMm}–${toMm} mm, base ${base}`;
        assert.deepEqual([tp.model.pattern.first, tp.model.pattern.last], [first, last], name);
        assert.deepEqual(normaliseDesignReport(v6).corrections.filter((c) => c.path.startsWith('pattern.')), [], `${name}: no correction`);
      }
    }
  }
  // A version 7 design names layers; a range in mm there is not part of it.
  const v7 = normaliseDesignReport({ ...defaultDesign(), pattern: { drawing: 'lib:knit@1', fromMm: 20 } });
  assert.deepEqual(v7.corrections.map((c) => [c.path, c.reason]), [['pattern.fromMm', 'not part of a design']]);
});

test('the preview reports the density readout', () => {
  const r = computePreview(withPattern(cylinder({ height: 30, radius: 30 })), { library });
  assert.deepEqual(
    { nodes: r.pattern.nodes, repeats: r.pattern.repeats, columns: r.pattern.columns, rows: r.pattern.rows, pointsPerLayer: r.pattern.pointsPerLayer },
    { nodes: 62, repeats: 31, columns: 2, rows: 1, pointsPerLayer: 62 },
  );
  assert.ok(Math.abs(r.pattern.spacingMinMm - r.pattern.spacingMaxMm) < 1e-9, 'a cylinder has one spacing');
  assert.equal(computePreview(cylinder(), { library }).pattern, null);
});

test('the curve check runs node to node, so the points between nodes never make a corner of a node', () => {
  // The knit at a quarter bead on the Classic vase, softened a little: its
  // narrow neck puts the nodes 3.2 mm apart with points between, which
  // measured point to point would read as corners tighter than half a bead.
  const d = withPattern(structuredClone(presets[0]), TILES.knit, { fromMm: 10, toMm: 150, softenCells: 0.3 });
  const { design, tp } = build(d);
  const lp = tp.model.pattern;
  assert.ok(tp.model.patternPoints / lp.nodes >= 2);
  assert.ok(!warningsOf(design, tp).some((w) => w.id === 'finePattern'));
  // Past the ramp-in layers, every layer in the range marks its N nodes (a few more or fewer where the hidden seam moved, at most a bead width).
  for (const i of [lp.first + 6, lp.last]) {
    let count = 0;
    for (let p = tp.layerStarts[i]; p < tp.layerStarts[i + 1]; p++) count += tp.nodes[p];
    const most = Math.ceil(design.layers.beadWidthMm / lp.spacingMinMm);
    assert.ok(Math.abs(count - lp.nodes) <= most, `layer ${i}: ${count}`);
  }
  assert.equal(build(cylinder()).tp.nodes, null);
});

// Sits (D78): the plain wall on the Pattern's middle, its outside or its inside.
test('Sits: inset keeps the Pattern at or inside the plain wall, offset at or outside it', () => {
  const offs = (sits, recipe = TILES.zigzag, patch = {}) => {
    const { design, tp } = build(withPattern(cylinder({ height: 30, radius: 30, baseLayers: 2 }), recipe, { sits, ...patch }));
    const lp = tp.model.pattern;
    const all = [];
    // Past the first layer, which comes in from the plain wall over the seam ramp.
    for (let i = lp.first + 1; i <= lp.last; i++) for (const q of layerPoints(design, tp, i)) all.push(q.off);
    const plain = layerPoints(design, tp, lp.last + 2).map((q) => q.off);
    return { lo: Math.min(...all), hi: Math.max(...all), plain };
  };
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} for ${b}`);
  // In / out, 0.75 mm deep: ±0.75 centred; 0 to −1.5 inset; 0 to +1.5 offset.
  let r = offs('centre'); near(r.lo, -0.75); near(r.hi, 0.75);
  r = offs('inset'); near(r.lo, -1.5); near(r.hi, 0);
  r = offs('offset'); near(r.lo, 0); near(r.hi, 1.5);
  // The plain wall above the Pattern stays on the profile, whichever way.
  for (const off of r.plain) near(off, 0);
  // A drawing with flat and out cells only: its flat cells are its inside.
  const bumps = { kind: 'bitmap', columns: 2, rows: 1, cells: '+0' };
  r = offs('offset', bumps); near(r.lo, 0); near(r.hi, 0.75);
  r = offs('inset', bumps); near(r.lo, -0.75); near(r.hi, 0);
  // A Pattern that names no sits, or one the app doesn't know, is cut into the wall (#15).
  assert.equal(normaliseDesign(withPattern(cylinder(), TILES.zigzag, { sits: 'sideways' })).pattern.sits, 'inset');
  const bare = withPattern(cylinder());
  delete bare.pattern.sits;
  assert.equal(normaliseDesign(bare).pattern.sits, 'inset');
  // One saved with its sits keeps it.
  assert.equal(normaliseDesign(withPattern(cylinder(), TILES.zigzag, { sits: 'centre' })).pattern.sits, 'centre');
});

test('inside a Pattern a fixed seam steps from one printed point to the next as its angle turns (#17)', () => {
  for (const twist of [0, 90]) {
    const d = withPattern(cylinder({ height: 60, radius: 40 }), TILES.knit, { fromMm: 10, toMm: 50 });
    d.form.twist.degrees = twist;
    d.layers.seam = { rampPoints: 4, position: 'fixed', angleDeg: 0 };
    const nodeAt = (angleDeg) => {
      const x = structuredClone(d);
      x.layers.seam.angleDeg = angleDeg;
      const { tp } = build(x);
      const lp = tp.model.pattern;
      const at = tp.seams[lp.first] * lp.nodes;
      assert.ok(Math.abs(at - Math.round(at)) < 1e-9, 'the seam sits on a node');
      for (let i = lp.first; i <= lp.last; i++) assert.equal(tp.seams[i], tp.seams[lp.first], 'every layer keeps the column');
      return { node: Math.round(at), nodes: lp.nodes };
    };
    const { node: start, nodes } = nodeAt(0);
    const step = 360 / nodes;
    // Every step of one point's angle moves the seam one node, on any column, all the way round.
    for (let k = 1; k <= nodes; k++) {
      const { node } = nodeAt(k * step);
      assert.equal(((node - start - k) % nodes + nodes) % nodes, 0, `twist ${twist}: step ${k} lands on node ${node}`);
    }
  }
});
