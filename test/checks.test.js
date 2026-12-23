import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ISSUE, describeHeights, heightRanges } from '../core/checks.js';
import { defaultDesign, leanLimitDeg, normaliseDesign } from '../core/design.js';
import { computePreview, computePrint } from '../core/engine.js';
import { applyPatch } from '../core/patch.js';
import { hashRaster } from '../core/raster.js';
import { KIND, buildToolpath } from '../core/toolpath.js';
import { defaultPrinter } from '../core/printer.js';
import { setLayerPattern } from '../ui/pattern-actions.js';
import { shapeOnly } from '../ui/steps.js';
import { TILES, cylinder, library, linearDesign, presets, spiralEnds, withPattern } from './support/fixtures.js';

// A crisp zigzag half a bead apart and a quarter bead deep: the tightest
// corner the Pattern makes, a circle of half a bead (1.5 mm) through three nodes.
const tightZigzag = (d, patch = {}) => withPattern(d, TILES.zigzag, { depthMm: 0.75, density: { by: 'spacing', spacingMm: 1.5, points: 96 }, ...patch });

const warning = (result, id) => result.warnings.find((w) => w.id === id);

// Heights of the beads flagged with a bit.
function flaggedHeights(result, bit) {
  const zs = [];
  for (let p = 0; p < result.pointCount; p++) if (result.issues[p] & bit) zs.push(result.positions[3 * p + 2]);
  return zs;
}

test('the presets and a plain cylinder have no warnings', () => {
  for (const d of [...presets, cylinder()]) {
    const r = computePreview(d, { library });
    assert.deepEqual(r.warnings, [], d.meta.name);
    assert.ok(r.issues.every((i) => i === 0), d.meta.name);
  }
});

test('a steep cone leans past the limit between the expected heights', () => {
  // The rule (#10): a quarter of the 3 mm bead must rest, so a 1.5 mm layer may
  // move 2.25 mm sideways, 56° from upright. Straight from r 40 to r 70
  // between 40 and 55 mm is 2 mm out per mm up: 3 mm a layer (63°).
  const d = linearDesign([[0, 40], [40, 40], [55, 70], [100, 70]]);
  const r = computePreview(d, { library });
  const w = warning(r, 'overhang');
  assert.ok(w, 'overhang warning');
  assert.equal(w.severity, 'warning');
  assert.equal(w.bit, ISSUE.overhang);
  const zs = flaggedHeights(r, ISSUE.overhang);
  assert.ok(Math.min(...zs) >= 40 && Math.max(...zs) <= 57, `flagged ${Math.min(...zs)}–${Math.max(...zs)}`);
  assert.match(w.message, /^Leans past 56° between 4\d and 5\d mm$/);
  // A gentler lean (0.75 mm per mm, 37°) passes.
  assert.equal(warning(computePreview(linearDesign([[0, 40], [40, 40], [80, 70], [100, 70]]), { library }), 'overhang'), undefined);
});

test('the overhang limit follows the share of the bead that must rest, the bead and the layer', () => {
  // 0.75 mm out per mm up: 1.125 mm a layer. Fine with a quarter resting (2.25 mm),
  // too far with three quarters (0.75 mm a layer, 27°).
  const d = linearDesign([[0, 40], [40, 40], [80, 70], [100, 70]]);
  assert.equal(Math.round(leanLimitDeg(normaliseDesign(d))), 56);
  d.rules.restShare = 0.75;
  assert.match(warning(computePreview(d, { library }), 'overhang').message, /^Leans past 27° /);
  // The share stays; a wider bead lets the same layer move further, so the angle grows and the warning goes.
  d.layers.beadWidthMm = 6;
  assert.equal(Math.round(leanLimitDeg(normaliseDesign(d))), 45);
  assert.equal(warning(computePreview(d, { library }), 'overhang'), undefined);
  // The standard: a quarter of an 8 mm bead on 5 mm layers is about 50°.
  assert.equal(Math.round(leanLimitDeg(defaultDesign())), 50);
});

test('a needle is too narrow for the bead where its shape is; a Pattern on it is held back instead (D114)', () => {
  // At two bead widths (6 mm for the tests' 3 mm bead) the wall has no room for the
  // Pattern's in cells: they used to pull it under, and the clamp said "Too narrow". Now
  // every layer keeps none of its depth, and the Pattern panel says so.
  const d = withPattern(linearDesign([[0, 6], [80, 6]]), TILES.zigzag, { fromMm: 10, toMm: 70 });
  const r = computePreview(d, { library });
  assert.equal(warning(r, 'narrow'), undefined);
  assert.equal(r.pattern.lessDeep, 'Less deep at 12–71 mm');
  // A waist morphed under two bead widths is too narrow, Pattern or not.
  const waist = withPattern(linearDesign([[0, 12], [80, 12]]), TILES.zigzag, { fromMm: 10, toMm: 70 });
  waist.form.morph = { map: 'lib:waist@1', softnessMm: 0, strengthMm: 20, repeats: 1, blend: 1 };
  const t = computePreview(waist, { library });
  const w = warning(t, 'narrow');
  assert.ok(w);
  assert.match(w.message, /^Too narrow for the bead between 1\d and [67]\d mm$/);
  // The clamp holds the wall at two bead widths.
  for (let p = 0; p < t.pointCount; p++) {
    if (t.kinds[p] === 1) assert.ok(Math.hypot(t.positions[3 * p], t.positions[3 * p + 1]) >= 6 - 1e-4);
  }
});

test('a pot bigger than the bed is an error', () => {
  const d = cylinder({ radius: 160 });
  const r = computePreview(d, { library });
  const w = warning(r, 'bed');
  assert.ok(w);
  assert.equal(w.severity, 'error');
  assert.equal(w.message, "Doesn't fit the printer bed");
  assert.ok(r.issues.some((i) => i & ISSUE.bed));
  const print = computePrint(d, { library });
  assert.equal(print.canExport, false);
  // Fits a bigger bed.
  const printer = defaultPrinter();
  printer.machine.bedWidthMm = printer.machine.bedDepthMm = 500;
  assert.equal(warning(computePreview(d, { library, printer }), 'bed'), undefined);
});

test('a tall pot is off the bed too', () => {
  const printer = defaultPrinter();
  printer.machine.maxHeightMm = 100;
  assert.ok(warning(computePreview(cylinder({ height: 120 }), { library, printer }), 'bed'));
});

test('an unusual layer height for the bead is a warning without beads', () => {
  const d = cylinder();
  d.layers.layerHeightMm = 2.5;
  const w = warning(computePreview(d, { library }), 'layerRatio');
  assert.deepEqual(w, { id: 'layerRatio', severity: 'warning', bit: 0, message: 'Layer height is unusual for this bead' });
});

test('a pattern finer than the bead is flagged', () => {
  const d = tightZigzag(cylinder({ radius: 30, height: 60 }));
  d.rules.curveRatio = 1;
  const r = computePreview(d, { library });
  const w = warning(r, 'finePattern');
  assert.ok(w);
  assert.equal(w.bit, ISSUE.finePattern);
  assert.match(w.message, /^Pattern finer than the bead can print at \d+–\d+ mm$/);
});

test('the tightest curve is a design setting (rules.curveRatio)', () => {
  const zigzag = (curveRatio) => {
    const d = tightZigzag(cylinder({ radius: 30, height: 60 }));
    d.rules.curveRatio = curveRatio;
    return computePreview(d, { library });
  };
  // A stricter rule flags the zigzag; a looser one lets the same zigzag pass.
  assert.equal(warning(zigzag(1), 'finePattern').bit, ISSUE.finePattern);
  const loose = zigzag(0.3);
  assert.equal(warning(loose, 'finePattern'), undefined);
  assert.ok(loose.issues.every((i) => !(i & ISSUE.finePattern)));
});

// ---------- The same wall at any number of points a layer (#59) ----------

const byName = (name) => normaliseDesign(presets.find((p) => p.meta.name === name));

/**
 * The preview, or with two walls the print, of a design with a Morph drawn as an image: `push(across, up)`,
 * each 0 to 1, gives −1 to 1. Its busiest height sets the points of every layer: 8 a bump, 64 to 1600.
 */
function drawnMorph(design, strengthMm, push, spiral = false) {
  const width = 1000;
  const height = 32;
  const data = Uint8Array.from({ length: width * height }, (_, i) =>
    Math.round(127.5 + 127.5 * push(((i % width) + 0.5) / width, 1 - (Math.floor(i / width) + 0.5) / height)));
  const raster = { width, height, data };
  const hash = hashRaster(raster);
  const d = spiral ? spiralEnds(design) : structuredClone(design);
  d.assets = { ...(d.assets ?? {}), [`img:${hash}`]: { kind: 'image', name: 'Drawn', hash, width, height } };
  d.form.morph = { map: `img:${hash}`, strengthMm, softnessMm: 0, repeats: 1, blend: 1 };
  return (d.finish.walls === 2 ? computePrint : computePreview)(d, { library, images: new Map([[hash, raster]]) });
}
// Bumps round the foot alone, in the lowest eighth of the pot; `above` draws the wall over them.
const bumpyFoot = (bumps, above = () => 0) => (across, up) => (up < 1 / 8 ? Math.sign(Math.sin(2 * Math.PI * bumps * across)) : above(across));
// The layers over the foot that the fineness check flags.
function fineLayers(r) {
  const layers = [];
  for (let i = Math.ceil((r.layerStarts.length - 1) / 4); i + 1 < r.layerStarts.length; i++) {
    if (r.issues.subarray(r.layerStarts[i], r.layerStarts[i + 1]).some((bits) => bits & ISSUE.finePattern)) layers.push(i);
  }
  return layers;
}
/** A pot with the standard 8 mm bead and 5 mm layer. */
function standardPot(knots) {
  const d = linearDesign(knots);
  d.layers.beadWidthMm = 8;
  d.layers.layerHeightMm = 5;
  return d;
}

/** A pot `r` mm in radius and 100 mm tall, with a zigzag of `points` nodes round it from 40 mm up. */
const zigzagPot = (r, points, patch) => withPattern(standardPot([[0, r], [100, r]]), TILES.zigzag,
  { fromMm: 40, toMm: 70, depthMm: 4, sits: 'inset', density: { by: 'points', spacingMm: 8, points }, ...patch });

test('the end of the seam\'s ramp does not warn when a layer has more points (#59)', () => {
  // As found: the map is plain but for its lowest row, whose 16 bumps give every layer 128 points, not 64.
  const plain = '0'.repeat(32);
  for (const strengthMm of [0.5, 1, 2]) {
    for (const softnessMm of [0, 8]) {
      const { design } = applyPatch(byName('Bud vase'), {
        assets: { 'map:seam': { kind: 'levels', name: 'Seam', rows: [plain, plain, plain, plain, plain, '90'.repeat(16)] } },
        form: { morph: { map: 'map:seam', strengthMm, softnessMm, repeats: 1, blend: 1 } },
      });
      const r = computePreview(design, { library });
      const name = `Strength ${strengthMm}, Softness ${softnessMm}`;
      assert.equal(r.pointCount, 5365, name);
      // The bumps themselves are too fine at 2 mm with sharp edges, and only there.
      if (strengthMm === 2 && softnessMm === 0) assert.match(warning(r, 'finePattern').message, / at 5–20 mm$/);
      else assert.deepEqual(r.warnings, [], name);
    }
  }
});

test('a plain wall passes at 256 to 1600 points a layer, with either seam (#59)', () => {
  // Every preset, and a cone that leans 45°, where the climb takes the path out by half a bead a layer.
  // 250 bumps need more points than a layer may have, but only at the foot.
  for (const design of [...presets, linearDesign([[0, 30], [60, 90]])]) {
    for (const [bumps, points] of [[32, 256], [100, 800], [250, 1600]]) {
      for (const spiral of [false, true]) {
        const r = drawnMorph(design, 0.5, bumpyFoot(bumps), spiral);
        const name = `${design.meta.name}, ${points} points a layer${spiral ? ', Spiral ends' : ''}`;
        assert.equal(r.layerStarts[11] - r.layerStarts[10], points, name);
        assert.deepEqual(fineLayers(r), [], name);
      }
    }
  }
});

test('a Morph that needs many points at every height does not make the seam warn (#59)', () => {
  // 24 lobes 0.1 mm in and out: 192 points a layer, and hardly a curve but the pot's own.
  for (const preset of presets) {
    const d = structuredClone(preset);
    d.form.morph = { map: 'lib:lobes@1', strengthMm: 0.1, softnessMm: 0, repeats: 24, blend: 1 };
    assert.equal(warning(computePreview(d, { library }), 'finePattern'), undefined, preset.meta.name);
  }
  // Nor do deep lobes under a long ramp: they pass at the points they need, and the plain outline's would misread them.
  const deep = linearDesign([[0, 50], [30, 62], [60, 49]]);
  Object.assign(deep.layers, { beadWidthMm: 6, layerHeightMm: 4 });
  Object.assign(deep.layers.seam, { rampPoints: 30, angleDeg: 81 });
  deep.form.morph = { map: 'lib:lobes@1', strengthMm: 14, softnessMm: 0, repeats: 22, blend: 1 };
  deep.base.layers = 0;
  assert.equal(warning(computePreview(deep, { library }), 'finePattern'), undefined, 'deep lobes');
  // Nor where a strong twist folds the ramp back once the lobes make it shorter: without them the pot passes.
  const twisted = byName('Classic vase');
  twisted.form.twist.degrees = -400;
  for (const repeats of [4, 24]) {
    twisted.form.morph = { map: 'lib:lobes@1', strengthMm: 0.1, softnessMm: 0, repeats, blend: 1 };
    assert.equal(warning(computePreview(twisted, { library }), 'finePattern'), undefined, `twisted, ${repeats} lobes`);
  }
  // Nor on top of a Pattern, where the ramp also leaves its last row.
  const pot = byName('Classic vase');
  setLayerPattern(pot, library.layerPatterns.find((entry) => entry.name === 'Knit'));
  Object.assign(pot.pattern, { fromLayer: 10, toLayer: 22 });
  for (const repeats of [4, 16]) {
    pot.form.morph = { map: 'lib:lobes@1', strengthMm: 0.5, softnessMm: 0, repeats, blend: 1 };
    assert.equal(warning(computePreview(pot, { library }), 'finePattern'), undefined, `Knit under ${repeats} lobes`);
  }
});

test('a busy row of a map counts at another height only as deep as it is there (#59)', () => {
  // The layer at 55 mm lies on the middle of the plain top row. The row below has 16 bumps, and nothing to say there.
  const pot = standardPot([[0, 40], [60, 40]]);
  pot.form.plan = { footprint: 'rectangle', depthRatio: 1, cornerRounding: 0.1 };
  assert.equal(warning(computePreview(pot, { library }), 'finePattern'), undefined);
  const plain = '4'.repeat(32);
  pot.assets = { ...pot.assets, 'map:row': { kind: 'levels', name: 'Row', rows: [plain, '90'.repeat(16), plain, plain, plain, plain] } };
  pot.form.morph = { map: 'map:row', strengthMm: 0.5, softnessMm: 0, repeats: 1, blend: 1 };
  assert.equal(warning(computePreview(pot, { library }), 'finePattern'), undefined);
});

test('a fold gets one answer at any number of points a layer, shallow or sharp (#59)', () => {
  // Eight folds round a cylinder, straight from crest to groove: they turn by about 15° at 1 mm, 42° at 3 mm
  // and 75° at 6 mm. A layer of its own has 64 points; the bumps at the foot make that 96 to 1600. The two
  // seams put the points on the folds, and beside them. An inner wall is smaller round, so its folds are tighter.
  const folds = (across) => 4 * Math.abs(((8 * across) % 1) - 0.5) - 1;
  for (const [walls, tightFromMm] of [[1, 5], [2, 4]]) {
    for (const angleDeg of [0, 10]) {
      for (const strengthMm of [1, 2, 3, 4, 5, 6]) {
        const pot = standardPot([[0, 40], [60, 40]]);
        pot.layers.seam.angleDeg = angleDeg;
        Object.assign(pot.finish, { walls, wallSpacingMm: 7.2 });
        const [own, ...more] = [0, 12, 32, 100, 200].map((bumps) => fineLayers(drawnMorph(pot, strengthMm, bumpyFoot(bumps, folds))));
        const name = `folds of ${strengthMm} mm, the seam at ${angleDeg}°, ${walls} walls`;
        for (const answer of more) assert.deepEqual(answer, own, name);
        assert.equal(own.length > 0, strengthMm >= tightFromMm, name);
      }
    }
  }
});

test('the seam, the rim and the last row of a Pattern get one answer at any number of points a layer (#59)', () => {
  const plain = () => 0;
  const folds = (count) => (across) => 4 * Math.abs(((count * across) % 1) - 0.5) - 1;
  const oneFold = (at) => (across) => 2 * Math.max(0, 1 - 50 * Math.abs(across - at)) - 1;
  const cylinder24 = standardPot([[0, 24], [100, 24]]);
  const twisted = (d, degrees, seam = {}) => {
    d.form.twist.degrees = degrees;
    Object.assign(d.layers.seam, seam);
    return d;
  };
  const twoWalls = zigzagPot(40, 24, { depthMm: 5 });
  Object.assign(twoWalls.finish, { walls: 2, innerWall: 'smooth', wallSpacingMm: 7.2 });
  for (const [name, warns, d, strengthMm, wall, spiral] of [
    ['a twist that folds the path back at the seam', true, twisted(byName('Square planter'), -360), 0.5, plain, false],
    ['a ramp that runs back over itself, a line and no circle', false, twisted(standardPot([[0, 30], [100, 30]]), -270, { rampPoints: 2 }), 0.5, plain, true],
    ['a seam that moves on, so its step is part of the wall', true, twisted(structuredClone(cylinder24), -270), 0.5, folds(8), false],
    ['a fold where the last loop stops before its seam', true, cylinder24, 2, oneFold(0.93), false],
    ['a fold where the thinning bead has ended', true, twisted(structuredClone(cylinder24), -360), 2, oneFold(0.98), true],
    ['the last row of a Pattern', true, zigzagPot(24, 40, { toMm: 90 }), 1, plain, false],
    ['the last row of a Pattern, tight only right after the seam', false, zigzagPot(30, 40), 0.5, plain, false],
    ['the last row of a Pattern under a level rim', false, twisted(zigzagPot(40, 40, { toMm: 90 }), -180, { position: 'hidden' }), 0.5, folds(12), true],
    ['an inner wall that a Pattern moves in', true, twoWalls, 2, folds(8), false],
  ]) {
    const [own, ...more] = [0, 32, 100].map((bumps) => fineLayers(drawnMorph(d, strengthMm, bumpyFoot(bumps, wall), spiral)));
    assert.equal(own.length > 0, warns, name);
    for (const answer of more) assert.deepEqual(answer, own, name);
  }
});

test('the beads at a tight fold are flagged, and no others, at any number of points a layer (#59)', () => {
  // One fold halfway round, tight at its crest. A layer of its own has a bead every 5.6°.
  const fold = (across) => 2 * Math.max(0, 1 - 50 * Math.abs(across - 0.5)) - 1;
  for (const bumps of [0, 32, 100]) {
    const r = drawnMorph(standardPot([[0, 24], [100, 24]]), 2, bumpyFoot(bumps, fold));
    let flagged = 0;
    for (let p = r.layerStarts[Math.ceil((r.layerStarts.length - 1) / 4)]; p < r.pointCount; p++) {
      if (!(r.issues[p] & ISSUE.finePattern)) continue;
      flagged++;
      const degrees = (Math.atan2(r.positions[3 * p + 1], -r.positions[3 * p]) * 180) / Math.PI;
      assert.ok(Math.abs(degrees) < 4, `${bumps} bumps: a bead ${degrees.toFixed(1)}° from the crest`);
    }
    assert.ok(flagged > 0, `${bumps} bumps`);
  }
});

test('an inner wall that follows the Pattern is read as the Pattern is (#59)', () => {
  // Soften rounds the nodes and lays more points between them than the plain wall needs: those are not corners.
  for (const spiral of [false, true]) {
    const pot = zigzagPot(30, 36, { sits: 'offset', softenCells: 0.5 });
    Object.assign(pot.finish, { walls: 2, innerWall: 'followPattern' });
    assert.equal(warning(computePrint(spiral ? spiralEnds(pot) : pot, { library }), 'finePattern'), undefined);
  }
});

test('a layer that climbs the whole lap is read at the heights it passes (#59)', () => {
  // One row of bumps, between 11 and 17 mm: the lap from 10 to 20 mm meets them, though the wall is plain at both.
  const pot = standardPot([[0, 40], [100, 40]]);
  Object.assign(pot.layers, { beadWidthMm: 16, layerHeightMm: 10 });
  pot.base.layers = 0;
  const band = (across, up) => (up > 0.13 && up < 0.15 ? Math.sign(Math.sin(2 * Math.PI * 64 * across)) : 0);
  assert.match(warning(drawnMorph(pot, 0.5, band, true), 'finePattern').message, / at 20 mm$/);
});

test('ripples finer than a quarter bead still warn (#59)', () => {
  // 190 round, 2 mm long and 1 mm high, on every layer.
  const r = drawnMorph(standardPot([[0, 60], [60, 60]]), 0.5, (across) => Math.sin(2 * Math.PI * 190 * across));
  const flagged = flaggedHeights(r, ISSUE.finePattern);
  assert.ok(flagged.length > r.pointCount / 2, `${flagged.length} of ${r.pointCount} points`);
});

// ---------- The seam (D121) ----------

// A pot four layers tall: too short for the climb to reach the level rim
// smoothly (D113): its top layer is two layers above the growing bead's, and
// the line under the rim climbs from the growing bead's top for one lap, not
// the six (CLIMB_LAYERS) the climb needs, so it steps up 1 − 1/6 of a layer,
// five sixths, at its seam.
function shortPot() {
  const d = defaultDesign();
  d.form.height = 20;
  d.base.layers = 0;
  return normaliseDesign(d);
}
// A wide, short cylinder with half a turn of twist and its seam fixed at one
// angle: the wall turns under it, so the seam moves back 12.6 mm along the
// wall a layer, four bead widths. A seam that follows the twist stays on
// the same place of the wall, however far it turns round the axis.
function twistedSeam(position = 'fixed') {
  const d = cylinder({ height: 30, radius: 80 });
  d.form.twist.degrees = 180;
  d.layers.seam = { rampPoints: 4, position, angleDeg: 0 };
  return normaliseDesign(d);
}

test('the seam warning: a step straight up of more than half a layer, or a shift of more than a bead width (D121)', () => {
  // With Spiral ends the short pot's climb falls short of the rim (D113); with Planar no seam steps up (D129).
  assert.equal(warning(computePreview(shortPot(), { library }), 'seam'), undefined);
  const step = computePreview(spiralEnds(shortPot()), { library });
  const stepWarning = warning(step, 'seam');
  assert.ok(stepWarning, 'a seam that steps up five sixths of a layer is a warning');
  assert.equal(stepWarning.severity, 'warning');
  assert.equal(stepWarning.bit, ISSUE.seam);
  // The step is at the top layer's seam, 15–20 mm up, and the message says so in mm.
  assert.match(stepWarning.message, /^Seam steps up .*\d+ mm$/);
  const stepped = flaggedHeights(step, ISSUE.seam);
  assert.ok(stepped.length > 0 && stepped.every((z) => z > 15 - 1e-9), `flagged at ${stepped}`);

  const shift = computePreview(twistedSeam(), { library });
  const shiftWarning = warning(shift, 'seam');
  assert.ok(shiftWarning, 'a seam that moves four bead widths a layer is a warning');
  assert.equal(shiftWarning.severity, 'warning');
  assert.match(shiftWarning.message, /^Seam shifts sideways .*\d+ mm$/);
  assert.ok(flaggedHeights(shift, ISSUE.seam).length > 0);
  // Following the twist, it turns 12.6 mm round the axis a layer but stays on its place of the wall.
  assert.equal(warning(computePreview(twistedSeam('followTwist'), { library }), 'seam'), undefined);
});

test('the seam warning reads the seam\'s move along the wall, as the layers below lie under it (D121)', () => {
  // Along the outline, which turns with a twist, and in a slanted Pattern's
  // range along its columns, which turn with the slant: the layer below's
  // beads lie under the layer's own in that frame. A Hidden seam on the
  // Twisted column with each starter, and each preset with each starter
  // slanting 8° a layer either way, stay on their column; where the seam
  // walks to and from it, it moves a bead width a layer at most.
  const pots = [];
  for (const entry of library.layerPatterns) {
    const d = shapeOnly(normaliseDesign(presets[1]));
    d.layers.seam = { ...d.layers.seam, position: 'hidden' };
    setLayerPattern(d, entry);
    pots.push([`Twisted column, Hidden, with ${entry.name}`, d]);
    for (const preset of presets) {
      for (const degrees of [8, -8]) {
        const e = shapeOnly(normaliseDesign(preset));
        setLayerPattern(e, entry);
        e.pattern.slant = { degrees, perFacet: false, toDegrees: degrees };
        pots.push([`${preset.meta.name} with ${entry.name} slanting ${degrees}°`, e]);
      }
    }
  }
  for (const [name, d] of pots) {
    const r = computePreview(normaliseDesign(d), { library });
    assert.equal(warning(r, 'seam'), undefined, `${name}: ${warning(r, 'seam')?.message}`);
  }
});

test('the seam warning shows on no preset, plain or with any starter put on with one tap (D121)', () => {
  // Each preset as it ships, as the app first opens it (its shape alone), and
  // with each starter put on as one tap puts it (inset) and centred, as the
  // starters were before #15. The closest are the seams walking to and from
  // a Pattern's seam column a bead width a layer (D65), read as the walk is.
  for (const preset of presets) {
    const pots = [[preset.meta.name, normaliseDesign(structuredClone(preset))], [`${preset.meta.name} plain`, shapeOnly(normaliseDesign(preset))]];
    for (const entry of library.layerPatterns) {
      for (const sits of ['inset', 'centre']) {
        const d = shapeOnly(normaliseDesign(preset));
        setLayerPattern(d, entry);
        d.pattern.sits = sits;
        pots.push([`${preset.meta.name} with ${entry.name} ${sits}`, d]);
      }
    }
    for (const [name, d] of pots) {
      const r = computePreview(normaliseDesign(d), { library });
      assert.equal(warning(r, 'seam'), undefined, `${name}: ${warning(r, 'seam')?.message}`);
    }
  }
});

// Free runs read the long way, as the clay lies (D115): each bead with clay
// of a Pattern's layer, or of the layer on top of it, against every bead
// laid on a layer below at the height its foot is on (its top less its
// height, within half a layer), in plan: the layers below, the inner loop,
// the connectors and the base's fill alike; and from half a lap on, the move
// onto its own layer (the step onto its seam, or its first bead), which the
// end of the lap comes round over. A run is where the nearest of them is
// more than rules.supportRatio of a bead width off, with the free share of
// the moves in and out. It starts on the outer wall (its loop, or the step
// onto its seam) and is followed along the path as it is laid, through
// whatever the path lays (with two walls the connector in, the inner loop
// and the connector out; the next layer, whatever that layer is), until a
// bead meets support; a point that lays no clay ends it. The toolpath reads
// round a window of angles, against the two layers below's paths, inner
// loops and a floor drawn from the base's top; this reads every bead.
function freeRuns(tp, design) {
  const { path, kinds, layerStarts, layerOf, heights } = tp;
  const lp = tp.model.pattern;
  const h = design.layers.layerHeightMm;
  const limit = design.rules.supportRatio * design.layers.beadWidthMm + 1e-9;
  const L = layerStarts.length - 1;
  const read = (i) => i >= Math.max(tp.model.baseLayers, 1) && (lp.inRange(i) || lp.inRange(i - 1));
  // Clay by the height it spans, a layer at a time, and each layer's outer beads.
  const byHeight = Array.from({ length: L + 2 }, () => []);
  const outerCount = new Array(L).fill(0);
  const band = (z) => Math.min(Math.max(Math.floor(z / h), 0), L + 1);
  for (let q = 0; q < kinds.length; q++) {
    if (kinds[q] === KIND.outer) outerCount[layerOf[q]]++;
    if (q === 0 || kinds[q] === KIND.none) continue;
    const [za, zb] = [path[3 * q - 1], path[3 * q + 2]];
    for (let b = band(Math.min(za, zb)); b <= band(Math.max(za, zb)); b++) byHeight[b].push(q);
  }
  const off = (p) => {
    const [x, y, z] = [path[3 * p], path[3 * p + 1], path[3 * p + 2]];
    const j = layerOf[p];
    const foot = z - heights[p];
    const lapEnd = 2 * (p - layerStarts[j]) >= outerCount[j];
    let best = Infinity;
    for (let b = band(foot - h / 2); b <= band(foot + h / 2); b++) {
      for (const q of byHeight[b]) {
        if (!(layerOf[q] < j || (q === layerStarts[j] && q < p && lapEnd))) continue;
        const [za, zb] = [path[3 * q - 1], path[3 * q + 2]];
        if (Math.max(za, zb) < foot - h / 2 || Math.min(za, zb) > foot + h / 2) continue;
        const [ax, ay, dx, dy] = [path[3 * q - 3], path[3 * q - 2], path[3 * q] - path[3 * q - 3], path[3 * q + 1] - path[3 * q - 2]];
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        best = Math.min(best, Math.hypot(ax + t * dx - x, ay + t * dy - y));
      }
    }
    return best;
  };
  const length = (a, b) => Math.hypot(path[3 * b] - path[3 * a], path[3 * b + 1] - path[3 * a + 1], path[3 * b + 2] - path[3 * a + 2]);
  const runs = [];
  let run = null;
  let [last, lastOff] = [-2, 0];
  const end = () => {
    if (run) runs.push(run);
    run = null;
  };
  for (let p = 0; p < kinds.length; p++) {
    const j = layerOf[p];
    if (!(read(j) || (run && p === last + 1))) continue;
    // A bead that doesn't follow on from the last one read starts afresh, from the move into it.
    if (p !== last + 1) {
      end();
      lastOff = 0;
    }
    if (kinds[p] === KIND.none) {
      end();
      [last, lastOff] = [p, 0];
      continue;
    }
    const [here, before] = [off(p), lastOff];
    const move = length(p - 1, p);
    if (here > limit) {
      if (run) {
        run.length += move;
        run.beads.push(p);
      } else if (kinds[p] === KIND.outer || p === layerStarts[j]) {
        run = { layer: j, length: before > limit ? move : (move * (here - limit)) / (here - before), beads: [p] };
      }
    } else if (run) {
      run.length += (move * (before - limit)) / (before - here);
      run.beads.push(p);
      end();
    }
    [last, lastOff] = [p, here];
  }
  end();
  return runs;
}

// The beads the toolpath flags for bead support.
const supportBeads = (tp) => tp.issues.reduce((list, bits, p) => (bits & ISSUE.support ? [...list, p] : list), []);

test('a bridge is a length: beads that hang free warn past three bead widths along the path, at any bead (D115)', () => {
  // A row of eight "+" and two "-" cells, cut into a straight wall (Inset): on the
  // Pattern's first layer the two "-" nodes lie 2 × depth in from the plain wall
  // below, past 70 % of a bead, and the moves to them hang free from 70 % of the way
  // down on. 70 nodes round a wider wall space them further apart: the cylinder's
  // radius sets the run, 3 w less or more half a mm (23.50 and 24.49 mm on an 8 mm
  // bead, 11.49 and 12.50 mm on a 4 mm one).
  const pot = (w, radius) => {
    const d = cylinder({ height: 12 * w, radius, baseLayers: 0 });
    d.layers.beadWidthMm = w;
    d.layers.layerHeightMm = w / 2;
    d.finish.wallSpacingMm = 0.9 * w;
    return normaliseDesign(withPattern(d, { kind: 'bitmap', columns: 10, rows: 1, cells: '++++++++--' }, {
      depthMm: Math.floor((2 / 3) * w * 100) / 100, density: { by: 'points', spacingMm: w, points: 70 },
      sits: 'inset', fromMm: 3 * w, toMm: 6 * w,
    }));
  };
  for (const [w, under, over] of [[8, 117.5, 124.2], [4, 57.1, 63.9]]) {
    for (const [radius, long] of [[under, false], [over, true]]) {
      const d = pot(w, radius);
      const tp = buildToolpath(d, library);
      const runs = freeRuns(tp, d);
      const longest = Math.max(...runs.map((r) => r.length));
      const name = `${w} mm bead, radius ${radius}`;
      assert.ok(Math.abs(longest - 3 * w) < 0.6 && longest > 3 * w === long, `${name}: the longest run is ${longest.toFixed(2)} mm`);
      const r = computePreview(d, { library });
      if (long) {
        // Each long run's free beads and the one that ends it, on the Pattern's first layer.
        const want = runs.filter((x) => x.length > 3 * w).flatMap((x) => x.beads).sort((a, b) => a - b);
        assert.deepEqual(supportBeads(tp), want, name);
        assert.equal(want.length, 3 * 7, `${name}: two free nodes and the one after, seven times round`);
        assert.deepEqual(warning(r, 'support'), { id: 'support', severity: 'warning', bit: ISSUE.support, message: `Pattern bridges at ${(tp.model.pattern.first + 1) * d.layers.layerHeightMm} mm` }, name);
      } else {
        assert.deepEqual(supportBeads(tp), [], name);
        assert.equal(warning(r, 'support'), undefined, name);
      }
    }
  }
});

test('a leaning bead is read against the nearest place on the bead below, between its points (D115, #19)', () => {
  // Rib 1×1 cut into a straight wall, slanted 8° a layer: each layer's nodes lie
  // about 0.7 of a cell further round than the row below's, over the slope from
  // its "+" to its "-". Straight in towards the axis the row below is up to
  // 8.33 mm off, past 70 % of the 8 mm bead (5.6 mm), which read as a bridge
  // before; the nearest place on the bead below, on that slope, is 5.41 mm away
  // at most. The bead lies on the one below, and nothing hangs free.
  const d = cylinder({ height: 80, radius: 40, baseLayers: 0 });
  d.layers.beadWidthMm = 8;
  d.layers.layerHeightMm = 4;
  d.finish.wallSpacingMm = 7.2;
  setLayerPattern(d, library.layerPatterns.find((e) => e.name === 'Rib 1×1'));
  d.pattern.slant = { degrees: 8, perFacet: false, toDegrees: 0 };
  const n = normaliseDesign(d);
  const tp = buildToolpath(n, library);
  const lp = tp.model.pattern;
  const i = lp.first + 5;
  const outer = (k) => {
    const out = [];
    for (let q = tp.layerStarts[k]; q < tp.layerStarts[k + 1]; q++) if (tp.kinds[q] === KIND.outer) out.push([tp.path[3 * q], tp.path[3 * q + 1]]);
    return out;
  };
  const below = outer(i - 1);
  let radialMost = 0;
  let nearestMost = 0;
  for (const [x, y] of outer(i)) {
    let nearest = Infinity;
    let radial = NaN;
    below.forEach(([ax, ay], k) => {
      const [bx, by] = below[(k + 1) % below.length];
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
      nearest = Math.min(nearest, Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y));
      // Where the ray from the axis through the point crosses this move.
      const [c1, c2] = [ax * y - ay * x, bx * y - by * x];
      if (c1 * c2 <= 0 && ax * x + ay * y > 0) {
        const s = c1 / (c1 - c2 || 1e-12);
        radial = Math.hypot(x, y) - Math.hypot(ax + s * (bx - ax), ay + s * (by - ay));
      }
    });
    radialMost = Math.max(radialMost, Math.abs(radial));
    nearestMost = Math.max(nearestMost, nearest);
  }
  assert.ok(radialMost > 0.7 * 8 && nearestMost < 0.7 * 8, `straight in ${radialMost.toFixed(2)} mm, nearest ${nearestMost.toFixed(2)} mm`);
  assert.equal(warning(computePreview(n, { library }), 'support'), undefined);
});

test('bridges on a real pot: only where a run of beads hangs free past three bead widths, as the long reading finds (D115)', () => {
  // Every starter on every preset as one tap puts it on (Inset), and Centred:
  // 128 pots. Before review round 1 of #26 two of them differed: on the
  // Petal bowl with Herringbone a run reached the end of the layer on top of
  // the Pattern and stopped there, and on the Twisted column with Brick bond
  // (Centred) the end of a lap was read off its own first bead under it.
  const classic = presets[0];
  const w = classic.layers.beadWidthMm;
  for (const preset of presets) {
    for (const entry of library.layerPatterns) {
      for (const sits of ['inset', 'centre']) {
        const d = shapeOnly(normaliseDesign(preset));
        setLayerPattern(d, entry);
        d.pattern.sits = sits;
        const n = normaliseDesign(d);
        const tp = buildToolpath(n, library);
        const runs = freeRuns(tp, n);
        const want = runs.filter((x) => x.length > 3 * n.layers.beadWidthMm).flatMap((x) => x.beads).sort((a, b) => a - b);
        const name = `${preset.meta.name} with ${entry.name}, ${sits}`;
        assert.deepEqual(supportBeads(tp), want, name);
        const found = warning(computePreview(n, { library }), 'support');
        assert.equal(found?.severity, want.length ? 'warning' : undefined, name);
      }
    }
  }
  // Knit's free runs are short (13.1 mm at most); Brick bond's mortar rows, 5.33 mm in
  // from the bricks under them and more where the wall leans in, run up to 48.2 mm.
  const longest = (name) => {
    const d = shapeOnly(normaliseDesign(classic));
    setLayerPattern(d, library.layerPatterns.find((e) => e.name === name));
    const n = normaliseDesign(d);
    return Math.max(0, ...freeRuns(buildToolpath(n, library), n).map((r) => r.length));
  };
  assert.ok(longest('Knit') < 3 * w && longest('Brick bond') > 5 * w, `${longest('Knit')} and ${longest('Brick bond')} mm`);
});

test('a free run that reaches the end of its lap goes on over the seam: one run, worked out by hand (D115)', () => {
  // A cylinder 40.74 mm in radius: 64 points round, the seam fixed at 0°,
  // ramped over two points. A Pattern on one layer, Inset and 5.33 mm deep,
  // cuts the lap's last six columns and the one at the seam 10.66 mm in, to
  // r 30.08. The lap runs from the column after the seam round to it, so the
  // cut is its last seven beads, and the next layer is plain. Worked along
  // the path as it is laid:
  //   each cut bead lies D·cos(π/64) from the plain layer below (the nearest
  //   place is between its points), past 70 % of the 8 mm bead (5.6 mm);
  //   the move in from the plain wall is free past 5.6 mm of that;
  //   six moves round the cut are free all along;
  //   that is 23.02 mm to the end of the lap, short of 24 mm (3 w);
  //   the move over the seam, up half a layer to the next layer's first
  //   point (plain, over the plain wall), is free as far as the move in;
  //   one run of 28.46 mm, past 24 mm: a bridge, on the seven cut beads and
  //   the one that ends it. Read a lap at a time (before review round 1 of
  //   #26) it stopped at 23.02 mm, and nothing warned.
  const [r, D, w, h, N] = [40.74, 10.66, 8, 5, 64];
  const d = cylinder({ height: 100, radius: r, baseLayers: 0 });
  d.layers.beadWidthMm = w;
  d.layers.layerHeightMm = h;
  d.finish.wallSpacingMm = 0.9 * w;
  d.layers.seam = { position: 'fixed', angleDeg: 0, rampPoints: 2 };
  const cells = Array.from({ length: N }, (_, c) => (c >= N - 6 || c === 0 ? '-' : '+')).join('');
  const n = normaliseDesign(withPattern(d, { kind: 'bitmap', columns: N, rows: 1, cells }, {
    depthMm: D / 2, density: { by: 'points', spacingMm: w, points: N }, sits: 'inset', fromLayer: 11, toLayer: 11,
  }));
  const tp = buildToolpath(n, library);
  const F = tp.model.pattern.first;
  assert.equal(tp.layerStarts[F + 1] - tp.layerStarts[F], N);
  const at = (p) => [tp.path[3 * p], tp.path[3 * p + 1], tp.path[3 * p + 2]];
  // The path as built: the cut's last seven points, 10.66 mm in, and the next layer's first, half a layer up the ramp.
  for (let j = N - 7; j < N; j++) assert.ok(Math.abs(Math.hypot(...at(tp.layerStarts[F] + j).slice(0, 2)) - (r - D)) < 1e-6, `point ${j}`);
  assert.ok(Math.abs(at(tp.layerStarts[F + 1])[2] - at(tp.layerStarts[F + 1] - 1)[2] - h / 2) < 1e-9);
  // By hand.
  const half = Math.PI / N;
  const off = D * Math.cos(half);
  const share = (off - 0.7 * w) / off;
  const across = Math.sqrt(r * r + (r - D) ** 2 - 2 * r * (r - D) * Math.cos(2 * half));
  const lap = across * share + 6 * 2 * (r - D) * Math.sin(half);
  const run = lap + Math.hypot(across, h / 2) * share;
  assert.deepEqual([lap, run].map((x) => x.toFixed(2)), ['23.02', '28.46']);
  // The long reading finds the same run, and the toolpath flags its beads.
  const runs = freeRuns(tp, n).filter((x) => x.beads.some((p) => tp.layerOf[p] === F));
  assert.equal(runs.length, 1);
  assert.ok(Math.abs(runs[0].length - run) < 1e-6, `${runs[0].length} against ${run}`);
  const want = [...Array.from({ length: 7 }, (_, k) => tp.layerStarts[F] + N - 7 + k), tp.layerStarts[F + 1]];
  assert.deepEqual(runs[0].beads, want);
  assert.deepEqual(supportBeads(tp), want);
  assert.equal(warning(computePreview(n, { library }), 'support').message, `Pattern bridges between ${(F + 1) * h} and ${(F + 2) * h} mm`);
});

test('a point that lays no clay ends a free run (D115, review round 2 of #26)', () => {
  // The hand-worked cylinder 20 mm high, the Pattern on the layer under the
  // top: too short for the climb to the rim, that layer ends 4.17 mm under
  // it, and the level top layer starts with a step up that lays nothing
  // (KIND.none, no bead). The cut's seven beads run free for 23.03 mm to the
  // end of the lap, short of 24 mm (3 w); the step ends the run there. Carried
  // over the step into the top layer (before review round 2) it went on to
  // that layer's first bead, nine beads flagged and "Pattern bridges between
  // 15 and 20 mm". With Spiral ends (D113): with Planar the top layer climbs
  // over its ramp, with no step (D129).
  const [r, D, w, h, N] = [40.74, 10.66, 8, 5, 64];
  const d = cylinder({ height: 20, radius: r, baseLayers: 0 });
  d.layers.beadWidthMm = w;
  d.layers.layerHeightMm = h;
  d.finish.wallSpacingMm = 0.9 * w;
  d.layers.seam = { position: 'fixed', angleDeg: 0, rampPoints: 2, style: 'spiralEnds' };
  const cells = Array.from({ length: N }, (_, c) => (c >= N - 6 || c === 0 ? '-' : '+')).join('');
  const n = normaliseDesign(withPattern(d, { kind: 'bitmap', columns: N, rows: 1, cells }, {
    depthMm: D / 2, density: { by: 'points', spacingMm: w, points: N }, sits: 'inset', fromLayer: 3, toLayer: 3,
  }));
  const tp = buildToolpath(n, library);
  const F = tp.model.pattern.first;
  const top = tp.layerStarts.length - 2;
  assert.equal(F, top - 1);
  const step = tp.layerStarts[top];
  assert.equal(tp.kinds[step], KIND.none);
  assert.equal(tp.heights[step], 0);
  assert.equal((tp.path[3 * step + 2] - tp.path[3 * step - 1]).toFixed(2), '4.17');
  const runs = freeRuns(tp, n);
  const longest = runs.reduce((a, b) => (b.length > a.length ? b : a));
  assert.equal(longest.length.toFixed(2), '23.03');
  assert.deepEqual(longest.beads, Array.from({ length: 7 }, (_, k) => step - 7 + k));
  assert.deepEqual(supportBeads(tp), []);
  assert.equal(warning(computePreview(n, { library }), 'support'), undefined);
});

// The review's seam scan: a cylinder 240 mm round, 30 nodes 8 mm apart, two
// rows that differ by 10.66 mm on a stretch of five columns (40 mm) and are
// plain elsewhere, Centred, on six layers, the seam fixed at `angle`.
function seamScanPot(angle, walls = 1, innerWall = 'followPattern') {
  const d = defaultDesign();
  d.form.height = 60;
  const R = 240 / (2 * Math.PI);
  d.form.profile = { interp: 'linear', tension: 0.5, cornerMm: 0, knots: [{ z: 0, r: R }, { z: 60, r: R }] };
  d.layers.seam = { rampPoints: 4, position: 'fixed', angleDeg: angle };
  d.finish.walls = walls;
  d.finish.innerWall = innerWall;
  d.assets = { 'user:t': { kind: 'recipe', name: 'T', recipe: { kind: 'bitmap', columns: 30, rows: 2, cells: `+++++${'0'.repeat(25)}-----${'0'.repeat(25)}` } } };
  d.pattern = {
    drawing: 'user:t', depthMm: 5.33, density: { by: 'points', spacingMm: 8, points: 30 }, fromLayer: 3, toLayer: 8,
    fade: { shape: 'even', amount: 1 }, softenCells: 0, sits: 'centre', slant: { degrees: 0, perFacet: false, toDegrees: 0 },
  };
  return normaliseDesign(d);
}

// The seam angles, 3° apart, where the print's flags and the long reading
// differ, or the preview's warning and the print's flags; and those with no warning.
function seamScan(walls, innerWall) {
  const disagree = [];
  const quiet = [];
  for (let angle = 0; angle < 360; angle += 3) {
    const n = seamScanPot(angle, walls, innerWall);
    const w = n.layers.beadWidthMm;
    const tp = buildToolpath(n, library, { walls });
    const want = freeRuns(tp, n).filter((x) => x.length > 3 * w).flatMap((x) => x.beads).sort((a, b) => a - b);
    const found = warning(computePreview(n, { library }), 'support');
    if (JSON.stringify(supportBeads(tp)) !== JSON.stringify(want) || !!found !== want.length > 0) disagree.push(angle);
    if (!found) quiet.push(angle);
  }
  return { disagree, quiet };
}

test('a bridge reads the same wherever the seam is: the warning shows where the long reading finds a run past 3 w, at every seam angle (D115)', () => {
  // Each layer of the seam scan's pot runs free over the stretch unless the
  // seam's ramp, which lays the row below, lands on it. Read a lap at a
  // time, a seam 18–27° round split a run of 30.7 mm in two and nothing
  // warned. Now the toolpath flags the beads the long reading finds at every
  // angle; none needed the allowance of a bead's length either side of 24 mm
  // the review left.
  assert.deepEqual(seamScan(1).disagree, []);
});

test('with two walls a free run goes on along the path as laid: through the connector in, round the inner loop and out (D115, review round 2 of #26)', () => {
  // The seam scan's pot with two walls, its seam at 21°: on the Pattern's
  // third and fifth layers the stretch runs free from the move in (3.99 mm of its
  // 10.06) over two beads (9.10 mm each) to the end of the outer loop,
  // 22.19 mm, short of 24 mm (3 w). The path goes on along the connector in,
  // 17.86 mm to the inner loop, which lies on the inner loop below: free for
  // (10.66 − 5.6) / 10.66 of it. One run of 30.67 mm, a bridge, on the
  // stretch's beads and the connector. Ended at the outer loop's end (before
  // review round 2) it was 22.19 mm and nothing warned, as at 18–27°. With
  // Spiral ends (D113), as worked out.
  for (const innerWall of ['followPattern', 'smooth']) {
    const n = spiralEnds(seamScanPot(21, 2, innerWall));
    const w = n.layers.beadWidthMm;
    const tp = buildToolpath(n, library, { walls: 2 });
    const runs = freeRuns(tp, n).filter((x) => x.length > 3 * w);
    const F = tp.model.pattern.first;
    assert.deepEqual(runs.map((x) => x.layer), [F + 2, F + 4], innerWall);
    const run = runs[0];
    const last = run.beads.at(-1);
    assert.equal(tp.kinds[last], KIND.connector, innerWall);
    assert.ok(run.beads.slice(0, -1).every((p) => tp.kinds[p] === KIND.outer), innerWall);
    assert.equal(run.length.toFixed(2), '30.67', innerWall);
    assert.deepEqual(supportBeads(tp), runs.flatMap((x) => x.beads).sort((a, b) => a - b), innerWall);
    assert.ok(supportBeads(tp).includes(last), innerWall);
    assert.equal(warning(computePreview(n, { library }), 'support')?.message, 'Pattern bridges between 25 and 35 mm', innerWall);
  }
});

test('with two walls a bridge reads wherever the seam is as the long reading finds it, and the seam moves it as with one wall (D115, review round 2 of #26)', () => {
  // The seam scan with two walls, either inner wall: at every angle the
  // print flags the beads the long reading finds and the preview warns where
  // they are. The warning still depends on the seam, as with one wall: at
  // 0–15° and 342–357° the seam's ramp, which lays the row below, lands on
  // the stretch and the longest run is 21.6 mm at most; there neither warns.
  // Before review round 2, with a run ended at the end of the outer loop,
  // 18–27° did not warn with two walls either.
  const quiet = [0, 3, 6, 9, 12, 15, 342, 345, 348, 351, 354, 357];
  assert.deepEqual(seamScan(1).quiet, quiet);
  for (const innerWall of ['followPattern', 'smooth']) {
    const scan = seamScan(2, innerWall);
    assert.deepEqual(scan.disagree, [], innerWall);
    assert.deepEqual(scan.quiet, quiet, innerWall);
  }
});

test('over a base with a drainage hole the floor carries a bead only as far in as the base is laid (D115)', () => {
  // The review's hole case: a cylinder 40 mm in radius on two base layers, a
  // Pattern of one "+" and seven "-" on the first wall layer, Inset, 5.33 mm
  // deep: its cut beads lie at r 29.34, 10.66 mm in from the ring below.
  // Without a hole the base's top is laid to the middle and carries them.
  // With a 64 mm hole it is laid only from r 32 out, its innermost bead at
  // r 36, 6.66 mm from them: they hang free (a run of 38.4 mm the long way),
  // which read as carried before, the floor taken in to the axis.
  const pot = (hole) => {
    const d = defaultDesign();
    d.form.height = 60;
    d.form.profile = { interp: 'linear', tension: 0.5, cornerMm: 0, knots: [{ z: 0, r: 40 }, { z: 60, r: 40 }] };
    d.base.layers = 2;
    d.base.hole = { diameter: hole };
    d.assets = { 'user:t': { kind: 'recipe', name: 'T', recipe: { kind: 'bitmap', columns: 8, rows: 1, cells: '+-------' } } };
    d.pattern = {
      drawing: 'user:t', depthMm: 5.33, density: { by: 'spacing', spacingMm: 8, points: 96 }, fromLayer: 1, toLayer: 1,
      fade: { shape: 'even', amount: 1 }, softenCells: 0, sits: 'inset', slant: { degrees: 0, perFacet: false, toDegrees: 0 },
    };
    return normaliseDesign(d);
  };
  for (const [hole, free] of [[0, false], [64, true]]) {
    const n = pot(hole);
    const tp = buildToolpath(n, library);
    const nb = tp.model.baseLayers;
    assert.equal(tp.model.pattern.first, nb);
    const runs = freeRuns(tp, n);
    const longest = Math.max(0, ...runs.filter((x) => x.layer === nb).map((x) => x.length));
    assert.equal(longest > 3 * n.layers.beadWidthMm, free, `hole ${hole}: ${longest.toFixed(1)} mm`);
    const want = runs.filter((x) => x.length > 3 * n.layers.beadWidthMm).flatMap((x) => x.beads).sort((a, b) => a - b);
    assert.deepEqual(supportBeads(tp), want, `hole ${hole}`);
    assert.equal(supportBeads(tp).some((p) => tp.layerOf[p] === nb), free, `hole ${hole}`);
  }
});

test('with two walls the preview reads the inner loop the print lays on the base\'s top (D115, review round 2 of #26)', () => {
  // The hole case with two walls: the print lays an inner loop on the base's
  // top too, 7.2 mm in from the ring (r 32.8), just outside the 64 mm hole's
  // edge; the Pattern's cut beads (r 29.34) lie 3.46 mm from it, and it
  // carries them. Only the plain layer over the cut runs free, at 20 mm. The
  // preview lays one wall, whose base's innermost bead is at r 36 (above):
  // read against that alone it found the cut beads free and warned "between
  // 15 and 20 mm" (before review round 2).
  for (const innerWall of ['followPattern', 'smooth']) {
    const d = defaultDesign();
    d.form.height = 60;
    d.form.profile = { interp: 'linear', tension: 0.5, cornerMm: 0, knots: [{ z: 0, r: 40 }, { z: 60, r: 40 }] };
    d.base.layers = 2;
    d.base.hole = { diameter: 64 };
    d.finish.walls = 2;
    d.finish.innerWall = innerWall;
    d.assets = { 'user:t': { kind: 'recipe', name: 'T', recipe: { kind: 'bitmap', columns: 8, rows: 1, cells: '+-------' } } };
    d.pattern = {
      drawing: 'user:t', depthMm: 5.33, density: { by: 'spacing', spacingMm: 8, points: 96 }, fromLayer: 1, toLayer: 1,
      fade: { shape: 'even', amount: 1 }, softenCells: 0, sits: 'inset', slant: { degrees: 0, perFacet: false, toDegrees: 0 },
    };
    const n = normaliseDesign(d);
    const tp = buildToolpath(n, library, { walls: 2 });
    const nb = tp.model.baseLayers;
    let innermost = Infinity;
    for (let q = tp.layerStarts[nb - 1]; q < tp.layerStarts[nb]; q++) if (tp.kinds[q] === KIND.inner) innermost = Math.min(innermost, Math.hypot(tp.path[3 * q], tp.path[3 * q + 1]));
    assert.equal(innermost.toFixed(2), '32.80', innerWall);
    const want = freeRuns(tp, n).filter((x) => x.length > 3 * n.layers.beadWidthMm).flatMap((x) => x.beads).sort((a, b) => a - b);
    assert.deepEqual(supportBeads(tp), want, innerWall);
    assert.ok(want.length > 0 && want.every((p) => tp.layerOf[p] === nb + 1), innerWall);
    assert.equal(warning(computePreview(n, { library }), 'support')?.message, 'Pattern bridges at 20 mm', innerWall);
  }
});

test('with two walls a bead is read against the clay the print lays under it, the inner loop and the layer below a thin one too (D115)', () => {
  // Diamond on the Twisted column and the Square planter with two walls:
  // the first layer climbs from the bed with its bead growing from nothing,
  // so the layer above it lies, where it starts, on the flat layer under
  // that, inner loop and all. Read against the outer loop below alone,
  // both warned with runs of 27.0 mm, which hang on that inner loop.
  for (const name of ['Twisted column', 'Square planter']) {
    for (const innerWall of ['followPattern', 'smooth']) {
      const d = shapeOnly(normaliseDesign(presets.find((p) => p.meta.name === name)));
      d.finish.walls = 2;
      d.finish.innerWall = innerWall;
      setLayerPattern(d, library.layerPatterns.find((e) => e.name === 'Diamond'));
      const n = normaliseDesign(d);
      const w = n.layers.beadWidthMm;
      const tp = buildToolpath(n, library, { walls: 2 });
      const runs = freeRuns(tp, n);
      const want = runs.filter((x) => x.length > 3 * w).flatMap((x) => x.beads).sort((a, b) => a - b);
      const label = `${name}, ${innerWall}: the longest run ${Math.max(0, ...runs.map((x) => x.length)).toFixed(2)} mm`;
      assert.deepEqual(supportBeads(tp), want, label);
      // The preview lays one wall and reads the print's inner loop where it will be.
      assert.equal(!!warning(computePreview(n, { library }), 'support'), want.length > 0, label);
    }
  }
});

// A design the review's random designs found (fuzz-support.mjs, seed and
// index in the name): the parts it sets on the default design.
function fuzzPot({ height, interp = 'catmullRomCentripetal', radii, plan, twist, morph, w, h, spacing = 0.9 * w, seam, base, hole = 0, walls, innerWall, pattern }) {
  const d = defaultDesign();
  d.form.height = height;
  d.form.profile = { interp, tension: 0.5, cornerMm: 0, knots: radii.map((r, k) => ({ z: (height * k) / (radii.length - 1), r })) };
  if (plan) d.form.plan = plan;
  if (twist) d.form.twist = { degrees: twist };
  if (morph) d.form.morph = morph;
  d.layers.beadWidthMm = w;
  d.layers.layerHeightMm = h;
  d.layers.seam = seam;
  d.base.layers = base;
  d.base.hole = { diameter: hole };
  d.finish.walls = walls;
  d.finish.wallSpacingMm = spacing;
  d.finish.innerWall = innerWall;
  d.pattern = { density: { by: 'spacing', spacingMm: 8, points: 96 }, fade: { shape: 'even', amount: 1 }, softenCells: 0, slant: { degrees: 0, perFacet: false, toDegrees: 0 }, sits: 'inset', ...pattern };
  return normaliseDesign(d);
}

// The print flags the beads the long reading finds, and the preview warns where it does.
function readsAsTheLongReading(n, name) {
  const tp = buildToolpath(n, library, { walls: n.finish.walls });
  const want = freeRuns(tp, n).filter((x) => x.length > 3 * n.layers.beadWidthMm).flatMap((x) => x.beads).sort((a, b) => a - b);
  assert.deepEqual(supportBeads(tp), want, name);
  assert.equal(!!warning(computePreview(n, { library }), 'support'), want.length > 0, name);
}

test('the floor of a base\'s top is read in every bin round the axis, near it too (D115, review round 2 of #26)', () => {
  // Seed 5, #119: a bowl 113 mm across at the foot on four base layers,
  // two walls, Basket weave on the first wall layer. The floor was read
  // every half mm along each bead; under 57 mm from the axis half a mm turns
  // more than a bin (a 720th of a turn), and a bin a bead of the fill passed
  // over without a point in it took a neighbour's innermost clay, further
  // out. Four beads read as free over the floor, and were flagged where the
  // long reading finds none. Each bead now marks every bin it passes.
  readsAsTheLongReading(fuzzPot({
    height: 22, radii: [56.5, 45.4, 45.7, 17.5], w: 8, h: 4, seam: { rampPoints: 40, position: 'hidden', angleDeg: 113 },
    base: 4, walls: 2, innerWall: 'followPattern',
    pattern: { drawing: 'lib:basket-weave@1', depthMm: 5.33, fromLayer: 1, toLayer: 1, slant: { degrees: -3.9, perFacet: false, toDegrees: 0 } },
  }), 'seed 5 #119');
});

test('the floor counts only at its own height (D115, review round 2 of #26)', () => {
  // Seed 13, #206: an oval column 150 mm high, 40–45 mm across, twisting
  // 60°, at a 4 mm bead on two base layers with a 10 mm hole, Diamond from
  // the second wall layer.
  // The floor counted wherever the base's top's ring reached the bead's foot;
  // that ring takes in the move onto the first wall layer, to 0.03 mm over
  // the floor, so a bead whose foot sat more than half a layer over the
  // floor read it as under it. The floor's own height must be in reach.
  // Before, four beads of the second wall layer read as carried, which the
  // long reading finds free.
  readsAsTheLongReading(fuzzPot({
    height: 150, radii: [20, 22.5, 20], plan: { footprint: 'circle', depthRatio: 1.29, cornerRounding: 0.45 }, twist: 60,
    w: 4, h: 2.5, seam: { rampPoints: 4, position: 'hidden', angleDeg: 6 }, base: 2, hole: 10, walls: 1, innerWall: 'followPattern',
    pattern: { drawing: 'lib:diamond@1', depthMm: 2.66, density: { by: 'spacing', spacingMm: 4, points: 96 }, fromLayer: 2, toLayer: 54 },
  }), 'seed 13 #206');
});

test('on a pot that twists the layer below is read on every lap within half a turn (D115, review round 2 of #26)', () => {
  // Seed 5, #178: a faceted pot that twists 302° in 48 mm, Seed Offset on
  // layers 4–19. A layer with the move onto the next spans more than a turn
  // of the axis; read only out from the one move that spans the bead's
  // angle, the search stopped half a turn from it and missed the nearer
  // lap. Six beads differed from the long reading; now each lap within half
  // a turn is read.
  readsAsTheLongReading(fuzzPot({
    height: 48, interp: 'linear', radii: [23.3, 65.3, 34.1, 59.9, 29.6], plan: { footprint: 'circle', depthRatio: 1.16, cornerRounding: 0.56 }, twist: 302,
    morph: { map: 'lib:facets@1', softnessMm: 2, strengthMm: 3, repeats: 6, blend: 0.3, facets: { rows: 4, stagger: true, irregularity: 0.5, seed: 1, rimMm: 20 } },
    w: 8, h: 2.5, seam: { rampPoints: 2, position: 'fixed', angleDeg: 317 }, base: 0, walls: 1, innerWall: 'smooth',
    pattern: { drawing: 'lib:seed@1', depthMm: 5.33, fromLayer: 4, toLayer: 19, sits: 'offset' },
  }), 'seed 5 #178');
});

test('with two walls on the bed the preview reads no clay where the print lays none, the step onto the first wall layer (D115, review round 3 of #26)', () => {
  // Two walls with no base: the print's connector out from the first
  // layer's inner loop onto the next layer's start lays nothing there (the
  // first wall layer climbs from a flat one, with no gap under its step),
  // and a run ends on it. The preview, which lays one wall, read its stand-in
  // for that connector as a full bead, started a run on it and warned at
  // the first wall layer where the print does not: seed 29's #256 "at 0 mm"
  // against no warning, #117 "at 8 and 60–72 mm" against "between 60 and
  // 72 mm" (review round 3's fuzz, forced onto the bed with two walls).
  // Test 'with two walls the preview reads the inner loop…' sits on a base,
  // where the layer under the first wall layer has no inner loop.
  for (const [name, n, want] of [
    ['seed 29 #256', fuzzPot({
      height: 67, radii: [3.4, 5.5, 4.2, 3.1], twist: 260, morph: { map: 'lib:swirl@1', softnessMm: 24, strengthMm: 6, repeats: 5, blend: 1 },
      w: 0.5, h: 0.2, spacing: 0.5, seam: { rampPoints: 4, position: 'fixed', angleDeg: 230 }, base: 0, walls: 2, innerWall: 'followPattern',
      pattern: { drawing: 'lib:knit@1', depthMm: 0.11, density: { by: 'spacing', spacingMm: 0.4, points: 96 }, fromLayer: 1, toLayer: 335, sits: 'centre' },
    }), undefined],
    ['seed 29 #117', fuzzPot({
      height: 86, interp: 'linear', radii: [51.6, 35.4, 29.2, 17.2, 35.6, 17.4],
      w: 8, h: 4, seam: { rampPoints: 40, position: 'followTwist', angleDeg: 355 }, base: 0, walls: 2, innerWall: 'smooth',
      pattern: { drawing: 'lib:herringbone@1', depthMm: 5.33, density: { by: 'spacing', spacingMm: 21.4, points: 96 }, fromLayer: 1, toLayer: 19 },
    }), 'Pattern bridges between 60 and 72 mm'],
  ]) {
    // As found, with Spiral ends (D113); with Planar (D129) the two agree too.
    assert.equal(warning(computePrint(spiralEnds(n), { library }), 'support')?.message, want, `${name}, the print`);
    assert.equal(warning(computePreview(spiralEnds(n), { library }), 'support')?.message, want, `${name}, the preview`);
    assert.equal(warning(computePreview(n, { library }), 'support')?.message, warning(computePrint(n, { library }), 'support')?.message, `${name}, Planar`);
  }
});

test('with two walls the preview names the heights the print does where a run ends on the inner loop and the connector out (D115, review round 3 of #26)', () => {
  // Seed 13's #287 of review round 3's fuzz, forced onto the bed with two
  // walls: a run leaves layer 34's outer loop (263 mm) and goes on through
  // the connector in, the inner loop and the connector out onto layer 35
  // (270 mm), where it ends. The print flags those beads and names both
  // heights. The preview lays one wall and reads those beads where the
  // print lays them, but has no bead of its own there to flag, so it named
  // only 263 mm. Both warn either way. With Spiral ends, as found (D113);
  // with Planar (D129) neither warns.
  const pot = fuzzPot({
    height: 288, radii: [91.8, 58.5, 84.4, 86.9, 91.2, 42.8], twist: 286,
    w: 12, h: 7.5, spacing: 10.8, seam: { rampPoints: 2, position: 'fixed', angleDeg: 89 }, base: 0, walls: 2, innerWall: 'followPattern',
    pattern: { drawing: 'lib:seed@1', depthMm: 8, density: { by: 'spacing', spacingMm: 12, points: 96 }, fromLayer: 1, toLayer: 37 },
  });
  const n = spiralEnds(pot);
  const tp = buildToolpath(n, library, { walls: 2 });
  const layers = new Set(supportBeads(tp).map((p) => tp.layerOf[p]));
  assert.ok(layers.has(34) && layers.has(35), [...layers].join(', '));
  const want = 'Pattern bridges between 263 and 270 mm';
  assert.equal(warning(computePrint(n, { library }), 'support')?.message, want, 'the print');
  assert.equal(warning(computePreview(n, { library }), 'support')?.message, want, 'the preview');
  assert.equal(warning(computePrint(pot, { library }), 'support'), undefined, 'Planar, the print');
  assert.equal(warning(computePreview(pot, { library }), 'support'), undefined, 'Planar, the preview');
});

test('warnings and refills give layer tops, (i + 1)·h, however the bead climbs to the rim (D113)', () => {
  // The last wall layers climb 1.17 h a lap to meet the level top (D113): the
  // path runs ahead of the layer count there, the heights people read don't.
  const classic = presets[0];
  const h = classic.layers.layerHeightMm;
  // Bead support warns where a run of beads hangs free for more than three bead
  // widths (D115; before, every bead more than 70 % of a bead off the one below
  // was a note, and Knit's read "at 15–45, 65–125 and 145–165 mm"): Knit's free
  // runs on the Classic vase are shorter, Herringbone's at two heights longer.
  // The one at 75 mm reaches the end of its lap and goes on over the seam into
  // the layer at 80 mm, where its first bead ends it: one run of 26.4 mm, read
  // along the path as it is laid (review round 1 of #26; it stopped at the
  // lap's end before, 17.7 mm of it, and the warning read 75 mm alone).
  const knit = shapeOnly(normaliseDesign(classic));
  setLayerPattern(knit, library.layerPatterns.find((e) => e.name === 'Knit'));
  assert.equal(warning(computePreview(knit, { library }), 'support'), undefined);
  const herringbone = shapeOnly(normaliseDesign(classic));
  setLayerPattern(herringbone, library.layerPatterns.find((e) => e.name === 'Herringbone'));
  assert.equal(warning(computePreview(herringbone, { library }), 'support').message, 'Pattern bridges at 35 and 75–80 mm');
  // Every height in every warning on the Classic vase with each starter is a
  // layer top: a whole number of 5 mm layers, at most the pot's height.
  for (const entry of library.layerPatterns) {
    const d = shapeOnly(normaliseDesign(classic));
    setLayerPattern(d, entry);
    d.pattern.density = { by: 'spacing', spacingMm: 4, points: 96 };
    for (const w of computePreview(d, { library }).warnings) {
      const heights = w.message.replace(/in \d+ places|\d+°/g, '').match(/\d+/g) ?? [];
      for (const z of heights) assert.ok(Number(z) % h === 0 && Number(z) <= classic.form.height, `${entry.name}: ${w.message}`);
    }
  }
  const printer = defaultPrinter();
  printer.reservoirMl = 60;
  const refill = computePrint(classic, { library, printer }).checks.find((c) => c.id === 'refill');
  for (const z of refill.message.split(' at ')[1].match(/\d+/g)) assert.equal(Number(z) % h, 0, refill.message);
});

test('height ranges read in mm, merged and counted', () => {
  const z = Float64Array.from({ length: 100 }, (_, i) => (i + 1) * 1.5);
  const flags = new Uint8Array(100);
  flags[63] = flags[64] = flags[66] = flags[72] = 1;
  const ranges = heightRanges(flags, z);
  assert.deepEqual(ranges, [{ from: 96, to: 100.5 }, { from: 109.5, to: 109.5 }]);
  assert.equal(describeHeights(ranges), 'at 96–101 and 110 mm');
  const many = [{ from: 6, to: 9 }, { from: 30, to: 30 }, { from: 50, to: 52.5 }, { from: 96, to: 110 }];
  assert.equal(describeHeights(many.slice(0, 3)), 'at 6–9, 30 and 50–53 mm');
  assert.equal(describeHeights(many), 'in 4 places, from 6 to 110 mm');
  assert.equal(describeHeights([ranges[0]]), 'between 96 and 101 mm');
  assert.equal(describeHeights([ranges[0]], 'dash'), 'at 96–101 mm');
  assert.equal(describeHeights([ranges[1]]), 'at 110 mm');
});

test('print checks: fits the bed, refills, wall gaps and the hole', () => {
  const printer = defaultPrinter();
  printer.reservoirMl = 100;
  // Two walls behind a Pattern: the smooth inner wall leaves gaps behind the out cells.
  const d = withPattern(structuredClone(presets[0]), TILES.knit, { fromMm: 20, toMm: 140 });
  d.finish.walls = 2;
  const print = computePrint(d, { library, printer });
  const byId = Object.fromEntries(print.checks.map((c) => [c.id, c]));
  assert.deepEqual(byId.bed, { id: 'bed', severity: 'ok', bit: 0, message: 'Fits the bed' });
  assert.match(byId.refill.message, /^\d refill pauses?, at [\d, and]+ mm$/);
  assert.equal(byId.refill.severity, 'info');
  assert.match(byId.wallGap.message, /^Walls fuse in the grooves; gaps up to \d+\.\d mm behind raised parts$/);
  assert.equal(print.canExport, true);

  const small = cylinder();
  small.base.hole.diameter = 4;
  assert.equal(computePrint(small, { library }).checks.find((c) => c.id === 'hole').severity, 'warning');

  // The skirt and the prime park point count for the bed.
  const parked = defaultPrinter();
  parked.prime.parkY = -200;
  assert.equal(computePrint(cylinder(), { library, printer: parked }).canExport, false);
  const skirted = defaultPrinter();
  skirted.skirt.offsetMm = 120;
  assert.equal(computePrint(cylinder(), { library, printer: skirted }).checks[0].severity, 'error');
});

test('the bed check counts the end lift, and a prime point over the pot is an error', () => {
  const tall = cylinder({ height: 396 });
  const printer = defaultPrinter();
  const tooTall = computePrint(tall, { library, printer });
  assert.equal(tooTall.checks.find((c) => c.id === 'bed').severity, 'error');
  assert.match(tooTall.checks.find((c) => c.id === 'bed').message, /Too tall/);
  assert.equal(tooTall.canExport, false);
  assert.equal(computePrint(cylinder({ height: 380 }), { library, printer }).canExport, true);

  const over = defaultPrinter();
  over.prime.parkY = -20;
  const result = computePrint(cylinder(), { library, printer: over });
  assert.equal(result.checks.find((c) => c.id === 'park')?.severity, 'error');
  assert.equal(result.canExport, false);
  assert.equal(computePrint(cylinder(), { library, printer }).checks.find((c) => c.id === 'park'), undefined);
});
