import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ISSUE, describeHeights, heightRanges } from '../core/checks.js';
import { defaultDesign, leanLimitDeg, normaliseDesign } from '../core/design.js';
import { computePreview, computePrint } from '../core/engine.js';
import { defaultPrinter } from '../core/printer.js';
import { setLayerPattern } from '../ui/pattern-actions.js';
import { shapeOnly } from '../ui/steps.js';
import { TILES, cylinder, library, linearDesign, presets, withPattern } from './support/fixtures.js';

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

test('a needle is too narrow for the bead', () => {
  // The Pattern's in cells pull the wall under two bead widths.
  const d = withPattern(linearDesign([[0, 6], [80, 6]]), TILES.zigzag, { fromMm: 10, toMm: 70 });
  const r = computePreview(d, { library });
  const w = warning(r, 'narrow');
  assert.ok(w);
  assert.match(w.message, /^Too narrow for the bead between 1\d and [67]\d mm$/);
  // The clamp holds the wall at two bead widths.
  for (let p = 0; p < r.pointCount; p++) {
    if (r.kinds[p] === 1) assert.ok(Math.hypot(r.positions[3 * p], r.positions[3 * p + 1]) >= 6 - 1e-4);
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
  const step = computePreview(shortPot(), { library });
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

test('warnings and refills give layer tops, (i + 1)·h, however the bead climbs to the rim (D113)', () => {
  // The last wall layers climb 1.17 h a lap to meet the level top (D113): the
  // path runs ahead of the layer count there, the heights people read don't.
  const classic = presets[0];
  const h = classic.layers.layerHeightMm;
  const knit = shapeOnly(normaliseDesign(classic));
  setLayerPattern(knit, library.layerPatterns.find((e) => e.name === 'Knit'));
  assert.equal(warning(computePreview(knit, { library }), 'support').message, 'Pattern bridges at 15–45, 65–125 and 145–165 mm');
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
