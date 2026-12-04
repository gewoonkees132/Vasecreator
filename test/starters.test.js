// Slice 2 of the pattern studio (docs/design/v2-pattern-studio.md §11): the
// starter Patterns (D47, §3.8), one tap on the pot, the density readout and
// its two faces (D40), rows that stay rows when the layer height changes,
// and the Fade's Diagonal (D54).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normaliseDesign, designsEqual } from '../core/design.js';
import { HOLD_SLACK_MM, KIND, MAX_POINTS_PER_LAYER, buildToolpath } from '../core/toolpath.js';
import { designChecks } from '../core/checks.js';
import { normalisePrinter } from '../core/printer.js';
import { computePreview } from '../core/engine.js';
import { validateRecipe, bitmapValues } from '../core/patterns.js';
import { DEPTH_BEADS, MAX_NODES, SPACING_BEADS, patternReadout } from '../core/layer-pattern.js';
import { createStore } from '../store/store.js';
import { DOCK_TOOLS } from '../ui/dock-tools.js';
import {
  densityLimits, densityText, softenText, findLayerEntry, pickLayerPattern, setDensityFace, setLayerPattern,
} from '../ui/pattern-actions.js';
import { shapeOnly } from '../ui/steps.js';
import { cylinder, library, presets } from './support/fixtures.js';

const printer = normalisePrinter(null);
const STARTERS = library.layerPatterns;
/** The default pot as the app first opens it: the Classic vase as a shape, flutes and all (D52). */
const defaultPot = () => shapeOnly(normaliseDesign(presets[0]));
const warningsOf = (design) => {
  const n = normaliseDesign(design);
  return designChecks(buildToolpath(n, library), n, printer).map((w) => w.id);
};
const withStarter = (design, id) => {
  setLayerPattern(design, findLayerEntry(library, id));
  return normaliseDesign(design);
};

test('the starter library: the eight Patterns of D47, in order, each a valid bitmap', () => {
  assert.deepEqual(STARTERS.map((p) => p.name), ['Knit', 'Rib 1×1', 'Rib 2×2', 'Brick bond', 'Seed', 'Herringbone', 'Basket', 'Diamond']);
  const ids = new Set(STARTERS.map((p) => p.id));
  assert.equal(ids.size, STARTERS.length);
  for (const p of STARTERS) {
    assert.match(p.id, /^lib:[a-z0-9-]+@1$/);
    assert.equal(p.recipe.kind, 'bitmap');
    validateRecipe(p.recipe);
    assert.equal(p.recipe.edges, undefined, 'a Pattern is always crisp (D53)');
    assert.equal(p.defaults, undefined, `${p.name}: every drawing starts at the standard depth and spacing (D61, D64)`);
    assert.ok(typeof p.description === 'string' && p.description.length > 10, p.name);
    assert.ok(!/clay|slicer|material/i.test(`${p.name} ${p.description}`), `${p.name}: plain design words (D7)`);
  }
});

test('no starter cell flips straight from out to in between rows, so a step is at most one depth', () => {
  for (const p of STARTERS) {
    const { columns, rows } = p.recipe;
    const v = bitmapValues(p.recipe);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < columns; c++) {
        const step = Math.abs(v[((r + 1) % rows) * columns + c] - v[r * columns + c]);
        assert.ok(step <= 1, `${p.name}: column ${c} flips between rows ${r} and ${(r + 1) % rows}`);
      }
    }
  }
});

test('every starter starts two thirds of a bead deep (D61): fine on a straight wall, and on a leaning one only bead support and the curve speak up', () => {
  assert.deepEqual(warningsOf(defaultPot()), [], 'the default pot warns about nothing on its own');
  assert.equal(DEPTH_BEADS.default, 2 / 3);
  assert.equal(DEPTH_BEADS.max, 2 / 3);
  for (const p of STARTERS) {
    // A straight wall at the standard support rule (70 % of a bead): no row steps more than one depth.
    const can = withStarter(cylinder({ height: 60, radius: 40 }), p.id);
    assert.equal(can.pattern.depthMm, 2, `${p.name}: two thirds of the 3 mm bead`);
    // A starter is cut into the wall (#15). Centred, no row bridges; inset, the
    // range's first and last layer step in from the plain wall by up to twice
    // the depth, which bead support warns about where a run hangs free for
    // more than three bead widths (D115; a note before, #11).
    assert.equal(can.pattern.sits, 'inset', p.name);
    const centred = normaliseDesign({ ...can, pattern: { ...can.pattern, sits: 'centre' } });
    assert.ok(!warningsOf(centred).includes('support'), `${p.name} centred on a straight wall`);
    // On the presets the wall's own lean adds to the step, so bead support (a warning since D115) and the curve check may show; nothing else does.
    for (const preset of presets) {
      const before = warningsOf(shapeOnly(normaliseDesign(preset)));
      const after = warningsOf(withStarter(shapeOnly(normaliseDesign(preset)), p.id));
      // Inset reaches up to twice the depth in; on a slim neck (the Bud vase, the Oval flask)
      // the Pattern holds back (D114), so the wall never drops under two bead widths.
      assert.deepEqual(after.filter((id) => id !== 'support' && id !== 'finePattern'), before, `${p.name} on the ${preset.meta.name}`);
      // Centred, as starters were before #15, nothing but the two speaks up.
      const centred = withStarter(shapeOnly(normaliseDesign(preset)), p.id);
      centred.pattern.sits = 'centre';
      assert.deepEqual(warningsOf(centred).filter((id) => id !== 'support' && id !== 'finePattern'), before, `${p.name} centred on the ${preset.meta.name}`);
    }
  }
  // defaultDesign() is the same pot.
  assert.ok(designsEqual(normaliseDesign(defaultDesign()), { ...defaultPot(), meta: {} }));
});

test('the hold-back is only where the wall is too slim for the depth, and by no more than it needs (D114)', () => {
  // Inset, a drawing reaches in by its depth times its highest less its lowest cell.
  const reachOf = (d) => {
    const cells = bitmapValues(findLayerEntry(library, d.pattern.drawing).recipe);
    return d.pattern.depthMm * (Math.max(...cells) - Math.min(...cells));
  };
  // The Classic vase and a straight cylinder have room for every starter: no layer is held.
  for (const pot of [defaultPot, () => cylinder({ height: 60, radius: 40 })]) {
    for (const p of STARTERS) {
      const d = withStarter(pot(), p.id);
      const lp = buildToolpath(d, library).model.pattern;
      for (let i = lp.first; i <= lp.last; i++) assert.equal(lp.held(i), 1, `${p.name} on ${d.meta.name}, layer ${i}`);
      assert.equal(computePreview(d, { library, printer }).pattern.lessDeep, '', `${p.name} on ${d.meta.name}`);
    }
  }
  // The Bud vase's neck narrows to 21.9 mm, under two bead widths (16 mm) and the 10.66 mm a
  // deep starter reaches in; its body, 28 mm and more up to 100 mm, has room.
  const bud = presets.find((p) => p.meta.name === 'Bud vase');
  let deep = 0;
  for (const p of STARTERS) {
    const d = withStarter(shapeOnly(normaliseDesign(bud)), p.id);
    const tp = buildToolpath(d, library);
    const m = tp.model;
    const lp = m.pattern;
    const reach = reachOf(d);
    const { columns, rows } = findLayerEntry(library, p.id).recipe;
    const cells = bitmapValues(findLayerEntry(library, p.id).recipe);
    const radius = (q) => Math.hypot(tp.path[3 * q], tp.path[3 * q + 1]);
    const held = [];
    for (let i = lp.first; i <= lp.last; i++) {
      // Where the layer's row prints: from where the layer below ended to its own end, and on
      // the next layer's seam ramp, which starts on it (D60).
      let room = Infinity;
      for (let z = i * m.h; z <= (i + 2) * m.h + 1e-9; z += m.h / 8) room = Math.min(room, m.profile.at(z) - m.rMin);
      if (lp.held(i) < 1) {
        held.push(i);
        assert.ok(room < reach, `${p.name}: layer ${i} is held, with ${room.toFixed(2)} mm of room for ${reach.toFixed(2)} mm`);
      } else {
        assert.ok(m.profile.at((i + 1) * m.h) - m.rMin >= reach - 1e-9, `${p.name}: layer ${i} needs holding and is not`);
      }
      // Never nearer the axis than two bead widths and the slack.
      let least = Infinity;
      for (let q = tp.layerStarts[i]; q < tp.layerStarts[i + 1]; q++) if (tp.kinds[q] === KIND.outer) least = Math.min(least, radius(q));
      assert.ok(least >= m.rMin + HOLD_SLACK_MM - 1e-9, `${p.name}: layer ${i}'s deepest bead ${least.toFixed(3)} mm from the axis`);
      // No more than it needs: a held row that goes as deep as the drawing does touches the
      // limit, on its own beads or the next layer's ramp. Within 0.05 mm: a ramp bead is a
      // blend of two rows, each held as the deepest the drawing goes at its place (deepestAt),
      // which a row can stop short of there (0.043 mm on Herringbone, the most). The last
      // row also prints on the plain layer above's ramp, whose points lie between its nodes,
      // where the deepest the drawing goes is read between the nodes' deepest (0.22 mm off on
      // Herringbone); it is not read here.
      const row = cells.slice(lp.rowOf(i) * columns, (lp.rowOf(i) + 1) * columns);
      if (lp.held(i) < 1 && i < lp.last && Math.min(...row) === Math.min(...cells)) {
        for (let q = tp.layerStarts[i + 1], k = 0; k <= d.layers.seam.rampPoints + 1; q++) if (tp.kinds[q] === KIND.outer) { least = Math.min(least, radius(q)); k++; }
        assert.ok(least < m.rMin + HOLD_SLACK_MM + 0.05, `${p.name}: held layer ${i}'s deepest bead ${(least - m.rMin).toFixed(3)} mm outside the limit`);
      }
    }
    // The rows at a height are held alike, so the depth follows the wall's room, not the
    // row: from layer to layer it changes by about as much as the room does. A Diamond row
    // that stops short of the drawing's deepest keeps the share of the rows round it.
    for (let k = 1; k < held.length; k++) {
      const [a, b] = [held[k - 1], held[k]];
      if (b !== a + 1) continue;
      const change = Math.abs(lp.held(b) - lp.held(a)) * reach;
      const roomChange = Math.abs(m.profile.at((b + 1) * m.h) - m.profile.at((a + 1) * m.h));
      assert.ok(change <= roomChange + 0.2, `${p.name}: the depth changes ${change.toFixed(2)} mm between layers ${a} and ${b}, the room ${roomChange.toFixed(2)} mm`);
    }
    const lessDeep = computePreview(d, { library, printer }).pattern.lessDeep;
    if (reach > 6) {
      // The deep starters: held on the neck alone, from where it narrows to the Pattern's top.
      deep++;
      assert.ok(held.length > 15 && (held[0] + 1) * m.h >= 100 && held.at(-1) === lp.last, `${p.name}: held ${(held[0] + 1) * m.h}–${(held.at(-1) + 1) * m.h} mm`);
      assert.equal(lessDeep, `Less deep at ${(held[0] + 1) * m.h}–${(held.at(-1) + 1) * m.h} mm`, p.name);
    } else {
      // 5.33 mm fits the neck's 5.9 mm.
      assert.deepEqual(held, [], p.name);
      assert.equal(lessDeep, '', p.name);
    }
  }
  assert.equal(deep, 5, 'Knit, the two Ribs, Herringbone and Diamond reach 10.66 mm in');
});

test('one tap puts Knit on the pot, as one history step', () => {
  const store = createStore({ design: defaultPot(), label: 'Opened: Classic vase' });
  const ctx = { store, library };
  assert.equal(pickLayerPattern(ctx, 'lib:knit@1'), true);
  const d = store.state.design;
  assert.equal(d.pattern.drawing, 'lib:knit@1');
  assert.deepEqual(store.history().map((s) => s.label), ['Pattern: Knit', 'Opened: Classic vase']);
  // The standard depth (D61) and spacing (#14): two thirds of the 8 mm bead, a bead width apart, cut into the wall (#15).
  assert.equal(d.pattern.depthMm, 5.33);
  assert.deepEqual(d.pattern.density, { by: 'spacing', spacingMm: 8, points: 96 });
  assert.equal(d.pattern.sits, 'inset');
  // On the wall layers from 8 mm to 10 mm below the rim (#20): layer 3 (15 mm) to layer 32 (160 mm).
  assert.deepEqual([d.pattern.fromLayer, d.pattern.toLayer], [3, 32]);
  const r = computePreview(d, { library, printer });
  assert.ok(r.pattern && r.pattern.nodes > 0 && r.pattern.columns === 4);
  // Tapping it again changes nothing; None takes it off.
  pickLayerPattern(ctx, 'lib:knit@1');
  assert.equal(store.history().length, 2);
  pickLayerPattern(ctx, null);
  assert.equal(store.state.design.pattern, null);
  assert.equal(pickLayerPattern(ctx, 'lib:nothing@1'), false);
});

test('switching drawings keeps From / To, Fade and Soften and takes the starter\'s depth and density', () => {
  const d = defaultPot();
  setLayerPattern(d, findLayerEntry(library, 'lib:knit@1'));
  Object.assign(d.pattern, { fromLayer: 6, toLayer: 18, fade: { shape: 'middle', amount: 0.5 }, softenCells: 0.5, depthMm: 1 });
  setLayerPattern(d, findLayerEntry(library, 'lib:rib-1x1@1'));
  assert.deepEqual(
    { ...d.pattern },
    { drawing: 'lib:rib-1x1@1', depthMm: 5.33, density: { by: 'spacing', spacingMm: 8, points: 96 }, fromLayer: 6, toLayer: 18, fade: { shape: 'middle', amount: 0.5 }, softenCells: 0.5, slant: { degrees: 0, perFacet: false, toDegrees: 0 }, sits: 'inset' },
  );
});

test('the density readout shows the points per layer and the mm range, the same numbers the preview gives', () => {
  for (const preset of presets) {
    for (const p of STARTERS) {
      const d = withStarter(shapeOnly(normaliseDesign(preset)), p.id);
      const r = patternReadout(d, library);
      const preview = computePreview(d, { library, printer }).pattern;
      for (const k of ['nodes', 'columns', 'rows', 'repeats', 'clamped']) assert.equal(r[k], preview[k], `${preset.meta.name} ${p.name} ${k}`);
      assert.ok(Math.abs(r.spacingMinMm - preview.spacingMinMm) < 1e-9 && Math.abs(r.spacingMaxMm - preview.spacingMaxMm) < 1e-9);
      assert.match(densityText(r), /^\d+ points per layer · \d+\.\d–\d+\.\d mm · [\d,]+ in all$/);
    }
  }
  // The Classic vase: the narrow neck is finest, the belly widest.
  const knit = patternReadout(withStarter(defaultPot(), 'lib:knit@1'), library);
  assert.equal(densityText(knit), `${knit.nodes} points per layer · ${knit.spacingMinMm.toFixed(1)}–${knit.spacingMaxMm.toFixed(1)} mm · ${(knit.nodes * knit.layers).toLocaleString('en-US')} in all`);
  // The spacing asked for is the average layer's (#14): the neck is finer, the belly wider.
  assert.ok(Math.abs(knit.spacingMm - 8) < 0.5 && knit.spacingMinMm < knit.spacingMm && knit.spacingMaxMm > 1.5 * knit.spacingMinMm);
  // A cylinder has one spacing; the cap says so.
  const can = withStarter(cylinder({ height: 40, radius: 30 }), 'lib:seed@1');
  assert.match(densityText(patternReadout(can, library)), /^\d+ points per layer · \d+\.\d mm apart · [\d,]+ in all$/);
  // Soften adds points between the cells (D59): the readout names both, the dock's line the points.
  const soft = patternReadout(normaliseDesign({ ...can, pattern: { ...can.pattern, softenCells: 0.5 } }), library);
  assert.ok(soft.extra >= 1);
  assert.equal(densityText(soft).split(' · ')[0], `${soft.nodes} cells, ${soft.pointsPerLayer} points per layer`);
  assert.equal(densityText(soft, { compact: true }).split(' · ')[0], `${soft.pointsPerLayer} points per layer`);
  assert.match(softenText(0.5, soft), /adds \d+ points? between cells: [\d,]+ more points/);
  assert.match(softenText(0, patternReadout(can, library)), /^Crisp/);
  assert.match(densityText({ ...patternReadout(can, library), clamped: true }), / · the most a layer takes$/);
  assert.equal(MAX_NODES, MAX_POINTS_PER_LAYER);
  assert.equal(patternReadout(defaultPot(), library), null);
});

test('the density\'s two faces: switching keeps the pot, and the points face moves in whole tiles', () => {
  for (const preset of presets) {
    for (const p of STARTERS) {
      const d = withStarter(shapeOnly(normaliseDesign(preset)), p.id);
      const r = patternReadout(d, library);
      const lim = densityLimits(d, r);
      assert.equal(lim.points.step, r.columns);
      assert.ok(lim.points.min <= r.nodes && r.nodes <= lim.points.max && lim.points.min % r.columns === 0 && lim.points.max % r.columns === 0);
      setDensityFace(d, 'points', r);
      const byPoints = patternReadout(normaliseDesign(d), library);
      assert.equal(byPoints.nodes, r.nodes, `${preset.meta.name} ${p.name}: to points`);
      setDensityFace(d, 'spacing', byPoints);
      const back = patternReadout(normaliseDesign(d), library);
      assert.equal(back.nodes, r.nodes, `${preset.meta.name} ${p.name}: back to spacing`);
    }
  }
  // The points face keeps its count when the pot grows.
  const d = withStarter(defaultPot(), 'lib:knit@1');
  setDensityFace(d, 'points', patternReadout(d, library));
  const nodes = patternReadout(d, library).nodes;
  DOCK_TOOLS.shape.find((t) => t.id === 'width').set(d, 200);
  assert.equal(patternReadout(normaliseDesign(d), library).nodes, nodes);
});

test('changing the layer height keeps the drawing row for row', () => {
  const tool = DOCK_TOOLS.layers.find((t) => t.id === 'layer');
  const base = withStarter(defaultPot(), 'lib:herringbone@1');
  const { columns, rows } = findLayerEntry(library, 'lib:herringbone@1').recipe;
  const cells = bitmapValues(findLayerEntry(library, 'lib:herringbone@1').recipe);
  for (const h of [1.5, 1.2, 1.0, 1.8]) {
    const d = structuredClone(base);
    tool.set(d, h, null);
    const n = normaliseDesign(d);
    assert.deepEqual(n.pattern, base.pattern, `h ${h}: the Pattern itself is unchanged`);
    const lp = buildToolpath(n, library).model.pattern;
    // The same wall layers at every layer height (#20).
    assert.equal(lp.first, n.base.layers + n.pattern.fromLayer - 1);
    assert.equal(lp.last - lp.first + 1, base.pattern.toLayer - base.pattern.fromLayer + 1, `h ${h}: as many patterned layers`);
    // Row k of the drawing on the k-th layer from From, node for node, all the way up.
    for (let i = lp.first; i <= lp.last; i++) {
      const row = (i - lp.first) % rows;
      assert.equal(lp.rowOf(i), row);
      for (let j = 0; j < lp.nodes; j += 7) {
        // Inset (#15): the drawing's outermost cell lies on the plain wall.
        const want = n.pattern.depthMm * (cells[row * columns + (j % columns)] - Math.max(...cells));
        assert.ok(Math.abs(lp.at(i, j / lp.nodes) - want) < 1e-12, `h ${h}, layer ${i}, node ${j}`);
      }
    }
  }
});
