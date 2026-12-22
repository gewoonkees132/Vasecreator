// Slice 2 of the pattern studio (docs/design/v2-pattern-studio.md §11): the
// starter Patterns (D47, §3.8), one tap on the pot, the density readout and
// its two faces (D40), rows that stay rows when the layer height changes,
// and the Fade's Diagonal (D54).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normaliseDesign, designsEqual } from '../core/design.js';
import { HOLD_SLACK_MM, KIND, MAX_POINTS_PER_LAYER, MAX_PREVIEW_POINTS, buildToolpath } from '../core/toolpath.js';
import { ISSUE, designChecks } from '../core/checks.js';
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

// How far outside two bead widths the beads that carry layer i's row stay (D114): the
// layer's own outer beads, and those of the next layer's seam ramp, which starts on this row
// and changes to its own over patternRampCells cells (D60, D67), and its step onto the seam.
function rowClearance(tp, i) {
  const m = tp.model;
  const lp = m.pattern;
  const radius = (q) => Math.hypot(tp.path[3 * q], tp.path[3 * q + 1]);
  let least = Infinity;
  for (let q = tp.layerStarts[i]; q < tp.layerStarts[i + 1]; q++) if (tp.kinds[q] === KIND.outer) least = Math.min(least, radius(q));
  const cells = Math.max(1, Math.min(Math.max(m.design.layers.seam.rampPoints, Math.ceil(4 * lp.turnCells - 1e-9)), Math.floor(lp.nodes / 2)));
  const ramp = (cells * lp.pointsPerLayer) / lp.nodes + 2;
  if (i + 1 < m.layerCount) {
    for (let q = tp.layerStarts[i + 1], k = 0; k < ramp && q < tp.layerStarts[i + 2]; q++) {
      if (tp.kinds[q] === KIND.outer) { least = Math.min(least, radius(q)); k++; }
    }
  }
  return least - m.rMin;
}

test('the hold-back is only where the wall is too slim for the depth, and by no more than it needs (D114)', () => {
  // Inset, a drawing's row reaches in by its depth times the drawing's highest cell less the row's lowest.
  const reachOf = (d, row) => {
    const { columns } = findLayerEntry(library, d.pattern.drawing).recipe;
    const cells = bitmapValues(findLayerEntry(library, d.pattern.drawing).recipe);
    const lowest = row === undefined ? Math.min(...cells) : Math.min(...cells.slice(row * columns, (row + 1) * columns));
    return d.pattern.depthMm * (Math.max(...cells) - lowest);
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
    const radius = (q) => Math.hypot(tp.path[3 * q], tp.path[3 * q + 1]);
    const held = [];
    for (let i = lp.first; i <= lp.last; i++) {
      // Where the layer's row prints: from where the layer below ended to its own end, and on
      // the next layer's seam ramp, which starts on it (D60).
      let room = Infinity;
      for (let z = i * m.h; z <= (i + 2) * m.h + 1e-9; z += m.h / 8) room = Math.min(room, m.profile.at(z) - m.rMin);
      if (lp.held(i) < 1) {
        held.push(i);
        assert.ok(room < reachOf(d, lp.rowOf(i)), `${p.name}: layer ${i} is held, with ${room.toFixed(2)} mm of room for its row's ${reachOf(d, lp.rowOf(i)).toFixed(2)} mm`);
        // No more than it needs: some bead of its row touches the limit, on its own layer or on
        // the ramp of the layer above.
        assert.ok(rowClearance(tp, i) < HOLD_SLACK_MM + 0.02, `${p.name}: held layer ${i}'s row stays ${rowClearance(tp, i).toFixed(3)} mm outside the limit`);
      } else {
        assert.ok(m.profile.at((i + 1) * m.h) - m.rMin >= reachOf(d, lp.rowOf(i)) - 1e-9, `${p.name}: layer ${i} needs holding and is not`);
      }
      // Never nearer the axis than two bead widths and the slack.
      let least = Infinity;
      for (let q = tp.layerStarts[i]; q < tp.layerStarts[i + 1]; q++) if (tp.kinds[q] === KIND.outer) least = Math.min(least, radius(q));
      assert.ok(least >= m.rMin + HOLD_SLACK_MM - 1e-9, `${p.name}: layer ${i}'s deepest bead ${least.toFixed(3)} mm from the axis`);
    }
    const lessDeep = computePreview(d, { library, printer }).pattern.lessDeep;
    if (reach > 6) {
      // The deep starters: held on the neck alone, from where it narrows to the Pattern's top.
      deep++;
      assert.ok(held.length > 15 && (held[0] + 1) * m.h >= 100 && held.at(-1) === lp.last, `${p.name}: held ${(held[0] + 1) * m.h}–${(held.at(-1) + 1) * m.h} mm`);
      assert.equal(lessDeep, `Less deep at ${(held[0] + 1) * m.h}–${(held.at(-1) + 1) * m.h} mm, where the wall is too slim for this depth`, p.name);
    } else {
      // 5.33 mm fits the neck's 5.9 mm.
      assert.deepEqual(held, [], p.name);
      assert.equal(lessDeep, '', p.name);
    }
  }
  assert.equal(deep, 5, 'Knit, the two Ribs, Herringbone and Diamond reach 10.66 mm in');
});

test('a layer is held only where its own row would come under two bead widths, on its beads or the ramp above it, slanted or not (D114)', () => {
  // The Oval flask's foot, 15–20 mm up, has room for each row's own beads: held there for the
  // deepest any row goes, Herringbone's layers 2 and 3 kept 2.2–4.4 mm clear of the limit.
  for (const name of ['Oval flask', 'Bud vase', 'Double gourd']) {
    for (const p of STARTERS) {
      for (const degrees of [0, 8, -8]) {
        const d0 = withStarter(shapeOnly(normaliseDesign(presets.find((x) => x.meta.name === name))), p.id);
        d0.pattern.slant = { degrees, perFacet: false, toDegrees: 0 };
        const d = normaliseDesign(d0);
        const tp = buildToolpath(d, library);
        const lp = tp.model.pattern;
        for (let i = lp.first; i <= lp.last; i++) {
          if (lp.held(i) === 1) continue;
          const clear = rowClearance(tp, i);
          assert.ok(clear < HOLD_SLACK_MM + 0.02, `${p.name} on the ${name}, slant ${degrees}: layer ${i} held to ${lp.held(i).toFixed(3)}, its row ${clear.toFixed(2)} mm clear`);
        }
      }
    }
  }
  const flask = withStarter(shapeOnly(normaliseDesign(presets.find((x) => x.meta.name === 'Oval flask'))), 'lib:herringbone@1');
  assert.equal(computePreview(flask, { library, printer }).pattern.lessDeep, 'Less deep at 155–170 mm, where the wall is too slim for this depth');
});

test('a wall at two bead widths, or a hair over, holds the Pattern back to nothing there rather than leaving it out (D114)', () => {
  // Each plain wall comes down to two bead widths (16 mm for the 8 mm bead) or within a
  // hundredth of a mm of it, with no room for any depth, and isn't too narrow itself. Those
  // places were left out of the hold-back, so the Pattern went in full there: "Too narrow for
  // the bead" between 15 and 95 mm on the straight pot, and no layer held.
  const knots = (pairs) => ({ interp: 'linear', tension: 0.5, cornerMm: 0, knots: pairs.map(([z, r]) => ({ z, r })) });
  const pots = {
    'a straight pot at two bead widths': () => {
      const d = defaultDesign();
      d.form.height = 100;
      d.form.profile = knots([[0, 16], [100, 16]]);
      return withStarter(normaliseDesign(d), 'lib:knit@1');
    },
    'a neck dragged down to two bead widths': () => {
      const d = defaultDesign();
      d.form.profile = knots([[0, 40], [100, 10], [170, 40]]);
      return withStarter(normaliseDesign(d), 'lib:knit@1');
    },
    'the Double gourd made oval, Herringbone softened a cell': () => {
      const d = shapeOnly(normaliseDesign(presets.find((x) => x.meta.name === 'Double gourd')));
      d.form.plan = { ...d.form.plan, depthRatio: 0.6 };
      const n = withStarter(normaliseDesign(d), 'lib:herringbone@1');
      n.pattern.softenCells = 1;
      return normaliseDesign(n);
    },
  };
  for (const [name, make] of Object.entries(pots)) {
    const d = make();
    for (const design of [{ ...d, pattern: null }, d]) {
      const r = computePreview(design, { library, printer });
      assert.ok(!r.warnings.some((w) => w.id === 'narrow'), `${name}${design.pattern ? '' : ', plain'}: ${r.warnings.map((w) => w.message).join('; ')}`);
      // The preview's one wall and the print's own (finish.walls).
      for (const walls of new Set([1, design.finish.walls])) {
        const tp = buildToolpath(design, library, { walls });
        for (let q = 0; q < tp.pointCount; q++) assert.equal(tp.issues[q] & ISSUE.narrow, 0, `${name}, ${walls} walls: point ${q} (layer ${tp.layerOf[q]}, kind ${tp.kinds[q]}) is narrow`);
      }
      if (design.pattern) assert.notEqual(r.pattern.lessDeep, '', name);
    }
  }
  // The straight pot has no room anywhere: every layer keeps none of its depth.
  const lp = buildToolpath(pots['a straight pot at two bead widths'](), library).model.pattern;
  for (let i = lp.first; i <= lp.last; i++) assert.equal(lp.held(i), 0, `layer ${i}`);
});

// The audit of 2026-12-04: the hold-back measured an inner loop's room against two bead widths, but
// the inner loop may come in to max(2 bead widths − spacing, half a bead) (innerPoint), which is half a
// bead once the walls are more than 1.5 bead widths apart. Then a loop `spacing` inside the wall needs
// more room than the outer wall: on a 100 mm cylinder of radius 30 with walls 20 mm apart, Knit's 10.66 mm
// in left 384 inner points narrow in the print, while the preview said nothing and held nothing.
test('two walls far apart hold the Pattern back for the inner loop too, as the preview says (D114)', () => {
  for (const innerWall of ['followPattern', 'smooth']) {
    const d = defaultDesign();
    d.form.height = 100;
    d.form.profile = { interp: 'linear', tension: 0.5, cornerMm: 0, knots: [{ z: 0, r: 30 }, { z: 100, r: 30 }] };
    d.base.layers = 2;
    d.finish = { ...d.finish, walls: 2, wallSpacingMm: 20, innerWall };
    const design = withStarter(normaliseDesign(d), 'lib:knit@1');
    const tp = buildToolpath(design, library, { walls: 2 });
    let narrow = 0;
    for (let q = 0; q < tp.pointCount; q++) if (tp.issues[q] & ISSUE.narrow) narrow++;
    assert.equal(narrow, 0, `${innerWall}: ${narrow} points of the print are narrow`);
    assert.notEqual(computePreview(design, { library, printer }).pattern.lessDeep, '', innerWall);
  }
});

// The audit of 2026-12-04: the outer wall's hold-back read the points of a layer as many as a layer
// may have (1600), but on a pot of thousands of layers the preview lays fewer (its point budget,
// MAX_PREVIEW_POINTS), and Soften's curve dips between the points read: on a 3 m pot of 0.5 mm layers
// with Rib 2×2 the preview laid 224 points a layer, the hold-back read 280, and 42,069 of the
// preview's points were narrow where the print's had none.
test('the hold-back reads the points the preview lays on a pot of thousands of layers (D114)', () => {
  const d0 = shapeOnly(normaliseDesign(presets[0]));
  setLayerPattern(d0, findLayerEntry(library, 'lib:rib-2x2@1'));
  d0.form.height = 3000;
  d0.form.profile = { interp: 'linear', tension: 0.5, cornerMm: 0, knots: [{ z: 0, r: 150 }, { z: 900, r: 150 }, { z: 1500, r: 19 }, { z: 3000, r: 19 }] };
  d0.form.morph = null;
  d0.layers.layerHeightMm = 0.5;
  d0.pattern.fromLayer = 1;
  d0.pattern.toLayer = 15000;
  d0.pattern.softenCells = 1;
  const d = normaliseDesign(d0);
  const preview = buildToolpath(d, library, { walls: 1, maxPoints: MAX_PREVIEW_POINTS });
  let narrow = 0;
  for (let q = 0; q < preview.pointCount; q++) if (preview.issues[q] & ISSUE.narrow) narrow++;
  assert.equal(narrow, 0, `${narrow} points of the preview are narrow`);
});

test('two smooth walls on an oval or a slant keep every inner loop off two bead widths, as the preview says (D114)', () => {
  // The inner loop stands behind the deepest groove of the rows beside it all round the
  // outline; the hold-back read the room for it only at the Pattern's own points, and on an
  // oval or a turned Pattern a point between them is slimmer: the print's inner loop was
  // clamped there (2–9 points) while the preview, one wall, said nothing.
  const cases = [
    ['Oval flask', 'lib:knit@1', (d) => { d.finish.walls = 2; d.finish.innerWall = 'smooth'; }, (p) => { p.slant = { degrees: 8, perFacet: false, toDegrees: 0 }; }],
    ['Oval flask', 'lib:rib-2x2@1', (d) => { d.layers.layerHeightMm = 2.5; d.finish.walls = 2; d.finish.innerWall = 'smooth'; }, (p) => { p.slant = { degrees: 8, perFacet: false, toDegrees: 0 }; }],
    ['Double gourd', 'lib:seed@1', (d) => { d.form.plan = { ...d.form.plan, depthRatio: 0.6 }; d.finish.walls = 2; d.finish.innerWall = 'smooth'; }, (p) => { p.slant = { degrees: 8, perFacet: false, toDegrees: 0 }; }],
    ['Classic vase', 'lib:herringbone@1', (d) => { d.form.plan = { ...d.form.plan, depthRatio: 0.6 }; d.finish.walls = 2; d.finish.innerWall = 'smooth'; }, (p) => { p.slant = { degrees: 8, perFacet: false, toDegrees: 0 }; }],
    ['Drape vase', 'lib:herringbone@1', (d) => { d.form.plan = { ...d.form.plan, depthRatio: 0.6 }; d.finish.walls = 2; d.finish.innerWall = 'smooth'; }, (p) => { p.density = { by: 'spacing', spacingMm: 24, points: 96 }; }],
    ['Drape vase', 'lib:rib-2x2@1', (d) => { d.form.plan = { ...d.form.plan, depthRatio: 0.6 }; d.finish.walls = 2; d.finish.innerWall = 'smooth'; }, () => {}],
  ];
  for (const [name, id, shape, pattern] of cases) {
    const d0 = shapeOnly(normaliseDesign(presets.find((x) => x.meta.name === name)));
    shape(d0);
    const d1 = withStarter(normaliseDesign(d0), id);
    pattern(d1.pattern);
    const d = normaliseDesign(d1);
    const narrow = (design) => {
      const tp = buildToolpath(design, library, { walls: 2 });
      let n = 0;
      for (let q = 0; q < tp.pointCount; q++) if (tp.issues[q] & ISSUE.narrow) n++;
      return n;
    };
    assert.equal(narrow({ ...d, pattern: null }), 0, `${name}, plain`);
    assert.equal(narrow(d), 0, `${name} with ${id}`);
  }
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
    tool.set(d, h, { design: base });
    const n = normaliseDesign(d);
    const { fromLayer, toLayer } = n.pattern;
    assert.deepEqual({ ...n.pattern, fromLayer: base.pattern.fromLayer, toLayer: base.pattern.toLayer }, base.pattern, `h ${h}: the Pattern itself is unchanged`);
    // Its range keeps its place on the pot, 10–160 mm, on this height's layers (#44).
    const below = n.base.layers;
    assert.ok(Math.abs((below + fromLayer - 1) * h - 10) <= h / 2 && Math.abs((below + toLayer) * h - 160) <= h / 2, `h ${h}: layers ${fromLayer} to ${toLayer}`);
    const lp = buildToolpath(n, library).model.pattern;
    // The wall layers the range names (#20).
    assert.equal(lp.first, n.base.layers + fromLayer - 1);
    assert.equal(lp.last - lp.first + 1, toLayer - fromLayer + 1, `h ${h}: as many patterned layers`);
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
