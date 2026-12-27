// Tests for the mobile stage (docs/design/v2-mobile-stage.md): the ruler
// dial's math, the dock's tools per step and the pattern actions the dock
// and the Pattern section share.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseDesign, cloneDesign, setHeight } from '../core/design.js';
import { pxPerStep, dragPosition, snapToStep, wrapNear, wrap, typedValue, dragValue } from '../ui/dial.js';
import { DOCK_TOOLS, toolsFor, currentTool, drawingInfo, chipValue, openGroup, depthLine, depthReach, forgetHeldBack } from '../ui/dock-tools.js';
import { computePreview } from '../core/engine.js';
import { layerStartMm, layerTopMm } from '../core/layer-pattern.js';
import { FACETS_MAP } from '../core/morph.js';
import { findLayerEntry, setLayerPattern, rangeText, readoutOf, slantText, slantAngle } from '../ui/pattern-actions.js';
import { keepInView, tabKeys } from '../ui/controls.js';
import { STEP_LIST, shapeOnly } from '../ui/steps.js';
import { twistPastNote } from '../ui/sections/shape.js';
import { library, presets, cylinder } from './support/fixtures.js';

const state = (design, view = {}) => ({ design, view: { step: 'shape', tools: {}, sizeLocked: true, ...view } });
const env = { library };
const ids = (list) => list.map((t) => t.id);
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

// ---------- The dial ----------

test('dial: short ranges get wide ticks, long ranges and angles narrow ones', () => {
  assert.equal(pxPerStep(0, 20, 1), 18);       // base layers
  assert.equal(pxPerStep(0, 8, 0.1), 12);      // pattern depth, 80 steps
  assert.equal(pxPerStep(20, 1000, 1), 8);     // height
  assert.equal(pxPerStep(0, 359, 1, true), 8); // seam angle wraps
});

test('dial: dragging the ticks left brings higher values under the mark', () => {
  assert.equal(dragPosition(170, -80, 8, 1), 180);
  assert.equal(dragPosition(170, 80, 8, 1), 160);
  close(dragPosition(1.5, -24, 12, 0.1), 1.7);
});

test('dial: values land on the grid of whole steps', () => {
  assert.equal(snapToStep(172.4, 1), 172);
  assert.equal(snapToStep(0.30000000000000004, 0.1), 0.3);
  assert.equal(snapToStep(20.2, 1.5), 19.5);   // a tile height in whole 1.5 mm layers
});

test('dial: typing sends nothing when nothing was typed, so a value past the range stays (D119)', () => {
  // Tap the value of a twist of 400° and tap away, press Enter or pick another chip: nothing is sent.
  assert.equal(typedValue('400', false, 0), null);
  // A number typed is sent, rounded to the dial's decimals; the dial holds it to its range,
  // so 400 typed gives 180, as in the panel's field.
  assert.equal(typedValue('400', true, 0), 400);
  assert.equal(typedValue('12,345', true, 1), 12.3);
  assert.equal(typedValue('', true, 0), null);
  assert.equal(typedValue('abc', true, 0), null);
});

test('dial: from past an end, a drag sends nothing until it has moved into the range (D119)', () => {
  const twist = { min: -180, max: 180, step: 5 };
  // A twist of 400° with the ruler resting at 180: further out, or a jitter, sends nothing.
  assert.equal(dragValue(400, 181, twist), null);
  assert.equal(dragValue(400, 180, twist), null);
  assert.equal(dragValue(400, 179, twist), null);         // under a quarter step in
  assert.equal(dragValue(400, 178.5, twist), 180);        // a quarter step in: the end first
  assert.equal(dragValue(400, 177, twist), 175);
  assert.equal(dragValue(-400, -183, twist), null);
  assert.equal(dragValue(-400, -179, twist), null);
  assert.equal(dragValue(-400, -178.5, twist), -180);
  // Inside the range, as before: on the grid, held to the ends.
  assert.equal(dragValue(180, 183, twist), 180);
  assert.equal(dragValue(100, 102, twist), 100);
  assert.equal(dragValue(100, 103, twist), 105);
});

test('dial: a wrapped angle takes the short way round', () => {
  assert.equal(wrapNear(5, 350, 360), 365);
  assert.equal(wrapNear(355, 10, 360), -5);
  assert.equal(wrapNear(90, 80, 360), 90);
  assert.equal(wrap(-5, 360), 355);
  assert.equal(wrap(725, 360), 5);
});

test('steps: every tab is described, by its step\'s first section, on every preset', () => {
  for (const preset of presets) {
    const design = normaliseDesign(preset);
    for (const step of STEP_LIST) assert.ok(step.sections[0].summary(design, { library }), `${preset.meta.name} ${step.id}`);
  }
});

// ---------- Rows of tabs: the steps, a step's parts, the dock's tools ----------

test('tabs: the arrows go round, Home and End go to the ends, and any other key is left alone', (t) => {
  globalThis.document = { activeElement: null };
  t.after(() => { delete globalThis.document; });
  const tabs = ['a', 'b', 'c'].map((id) => ({ id, focus() { document.activeElement = this; } }));
  const picked = [];
  let onKey;
  tabKeys({ addEventListener: (type, fn) => { onKey = fn; } }, () => tabs, (tab) => picked.push(tab.id));
  const press = (key) => {
    let taken = false;
    onKey({ key, preventDefault() { taken = true; } });
    return taken;
  };
  assert.equal(press('ArrowRight'), false, 'nothing while no tab has the focus');
  tabs[0].focus();
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'Home', 'End']) assert.equal(press(key), true, key);
  assert.deepEqual(picked, ['b', 'c', 'a', 'c', 'a', 'c']);
  assert.equal(press('ArrowDown'), false);
  assert.equal(document.activeElement, tabs[2]);
});

test('tabs: a row scrolls until a tab that is cut off is in the middle, and leaves one in sight where it is', () => {
  const row = { scrollWidth: 900, clientWidth: 300, scrollLeft: 0, offsetLeft: 10 };
  keepInView(row, { offsetLeft: 110, offsetWidth: 80 });
  assert.equal(row.scrollLeft, 0);
  keepInView(row, { offsetLeft: 290, offsetWidth: 80 });
  assert.equal(row.scrollLeft, 170);
  const all = { ...row, scrollWidth: 300, scrollLeft: 0 };
  keepInView(all, { offsetLeft: 290, offsetWidth: 80 });
  assert.equal(all.scrollLeft, 0, 'a row that shows all of its tabs');
});

// ---------- The tools per step ----------

test('dock: every step but Print has tools; Print is the sheet', () => {
  const s = state(normaliseDesign(presets[0]));
  for (const step of ['shape', 'pattern', 'layers', 'base']) assert.ok(toolsFor(step, s).length > 0, step);
  assert.deepEqual(toolsFor('print', s), []);
});

test('dock: Shape\'s Morph is a plain tool that opens the sheet; no step has a group since the Detailed morph went (D63)', () => {
  const s = state(normaliseDesign(presets[0]), { tools: { shape: 'morph' } });
  const morph = DOCK_TOOLS.shape.find((t) => t.id === 'morph');
  assert.equal(morph.kind, 'sheet');
  assert.equal(morph.part, 'morph');
  assert.equal(morph.value(s), 'Off');
  assert.equal(currentTool('shape', s).id, 'morph');
  for (const step of Object.keys(DOCK_TOOLS)) {
    assert.ok(DOCK_TOOLS[step].every((t) => t.kind !== 'group' && t.kind !== 'patterns'), step);
    assert.equal(openGroup(step, s), null);
  }
});

test('dock: Corners only for a rectangle', () => {
  const round = normaliseDesign(presets[0]);
  const square = normaliseDesign(presets[2]);
  assert.ok(!ids(toolsFor('shape', state(round))).includes('corners'));
  assert.ok(ids(toolsFor('shape', state(square))).includes('corners'));
});

test('dock: the Pattern step shows the drawings, and every tool once there is a Pattern', () => {
  const d = normaliseDesign(presets[0]);
  const s = (view) => state(d, { step: 'pattern', ...view });
  assert.deepEqual(ids(toolsFor('pattern', s())), ['drawing']);
  assert.equal(drawingInfo(s(), library).name, 'None');
  setLayerPattern(d, findLayerEntry(library, 'lib:knit@1'));
  assert.deepEqual(ids(toolsFor('pattern', s())), ['drawing', 'depth', 'sits', 'density', 'from', 'to', 'fade', 'soften', 'slant']);
  assert.equal(drawingInfo(s(), library).name, 'Knit');
  // The fade's amount once it fades.
  d.pattern.fade.shape = 'diagonal';
  assert.deepEqual(ids(toolsFor('pattern', s())), ['drawing', 'depth', 'sits', 'density', 'from', 'to', 'fade', 'fadeAmount', 'soften', 'slant']);
  const density = DOCK_TOOLS.pattern.find((t) => t.id === 'density');
  assert.match(density.dial(s(), env).note, /^\d+ points per layer · \d+\.\d–\d+\.\d mm · [\d,]+ in all$/);
  assert.equal(density.dial(s(), env).label, 'Spacing');
  d.pattern.density.by = 'points';
  const spec = density.dial(s(), env);
  assert.equal(spec.label, 'Points per layer');
  assert.equal(spec.step, 4, 'whole tiles of the 4-column knit');
  assert.equal(spec.value % 4, 0);
});

test('dock: every chip has a value to show, the Pattern\'s drawing chip its drawing', () => {
  // The drawing chip was left empty and unnamed on a phone (#27): it now goes
  // through chipValue like every other chip.
  const d = normaliseDesign(presets[0]);
  const s = () => state(d, { step: 'pattern' });
  const drawing = DOCK_TOOLS.pattern.find((t) => t.id === 'drawing');
  assert.equal(chipValue(drawing, s(), env), 'None');
  setLayerPattern(d, findLayerEntry(library, 'lib:knit@1'));
  assert.equal(chipValue(drawing, s(), env), 'Knit');
  for (const step of Object.keys(DOCK_TOOLS)) {
    for (const t of toolsFor(step, state(d, { step }))) {
      const value = chipValue(t, state(d, { step }), env);
      assert.ok(typeof value === 'string' && value.length > 0, `${step}.${t.id}: ${value}`);
    }
  }
});

test('dock: a choice takes every option it offers, and its chip says the one chosen', () => {
  const d = normaliseDesign({ ...presets[0], form: { ...presets[0].form, morph: { map: FACETS_MAP } } });
  setLayerPattern(d, findLayerEntry(library, 'lib:knit@1'));
  const said = {};
  for (const tools of Object.values(DOCK_TOOLS)) {
    for (const t of tools.filter((x) => x.kind === 'options')) {
      said[t.id] = t.options.map((o) => {
        const made = cloneDesign(d);
        t.choose(made, o.value);
        const s = state(normaliseDesign(made));
        assert.equal(t.current(s), o.value, `${t.id} ${o.value}`);
        return t.value(s);
      });
    }
  }
  assert.deepEqual(said, {
    footprint: ['Circle', 'Rectangle'],
    curve: ['Smooth', 'Gentle', 'Angular'],
    sits: ['Centred', 'Inset', 'Offset'],
    fade: ['None', 'Fades up', 'Fades down', 'Middle', 'Diagonal'],
    slantFacets: ['Even', 'Each facet'],
    seam: ['Fixed', 'Follows twist', 'Hidden'],
    style: ['Planar', 'Spiral ends'],
    base: ['Off', 'On'],
  });
  // The step the history shows.
  const curve = DOCK_TOOLS.shape.find((t) => t.id === 'curve');
  assert.deepEqual(curve.options.map((o) => curve.label(o.value)), ['Smooth curve', 'Gentle curve', 'Angular curve']);
});

test('dock: every dial starts inside its own range on every preset', () => {
  for (const preset of presets) {
    for (const drawing of [null, ...library.layerPatterns.map((p) => p.id)]) {
      const d = normaliseDesign(preset);
      if (drawing) setLayerPattern(d, findLayerEntry(library, drawing));
      for (const by of ['spacing', 'points']) {
        if (d.pattern) d.pattern.density.by = by;
        const views = [];
        for (const step of Object.keys(DOCK_TOOLS)) views.push({ step });
        for (const view of views) {
          const s = state(d, view);
          for (const t of toolsFor(view.step, s).filter((x) => x.kind === 'dial')) {
            const spec = t.dial(s, env);
            const name = `${preset.meta.name} ${drawing ?? ''} ${view.step} ${t.id}`;
            assert.ok(spec.step > 0, `${name} step`);
            assert.ok(Number.isFinite(spec.value), `${name} value`);
            if (!spec.wrap) assert.ok(spec.min <= spec.value + 1e-9 && spec.value <= spec.max + 1e-9, `${name}: ${spec.min} ≤ ${spec.value} ≤ ${spec.max}`);
            assert.equal(typeof t.value(s, env), 'string');
          }
        }
      }
    }
  }
});

test('dock: tools edit the design like the sheet does', () => {
  const tool = (step, id) => DOCK_TOOLS[step].find((t) => t.id === id);
  const d = normaliseDesign(presets[0]);
  const s = state(d);

  const h = cloneDesign(d);
  tool('shape', 'height').set(h, 200, s);
  assert.equal(h.form.height, 200);
  assert.equal(h.form.profile.knots.at(-1).z, 200);

  const c = cloneDesign(normaliseDesign(presets[2]));
  tool('shape', 'corners').set(c, 40, s);
  assert.equal(c.form.plan.cornerRounding, 0.4);

  // The Pattern's From stays no higher than its To, a whole layer (#20); its depth stays under two thirds of a bead (D61).
  const pr = cloneDesign(d);
  setLayerPattern(pr, findLayerEntry(library, 'lib:seed@1'));
  tool('pattern', 'from').set(pr, 1000, s);
  assert.equal(pr.pattern.fromLayer, pr.pattern.toLayer);
  tool('pattern', 'to').set(pr, 1000, s);
  assert.equal(pr.pattern.toLayer, Math.round(pr.form.height / pr.layers.layerHeightMm));
  tool('pattern', 'from').set(pr, 2.4, s);
  assert.equal(pr.pattern.fromLayer, 2);
  tool('pattern', 'depth').set(pr, 9, s);
  assert.equal(pr.pattern.depthMm, 5.33);

  // The seam angle wraps.
  const a = cloneDesign(d);
  tool('layers', 'angle').set(a, 370, s);
  assert.equal(a.layers.seam.angleDeg, 10);
  tool('layers', 'angle').set(a, -5, s);
  assert.equal(a.layers.seam.angleDeg, 355);

  // The layer height keeps the Pattern where it is on the pot (#44): layers 2 to 34 at 5 mm and 3 to 68 at 2.5 mm are both 5–170 mm.
  const l = cloneDesign(pr);
  tool('layers', 'layer').set(l, 2.5, state(pr));
  assert.deepEqual([l.layers.layerHeightMm, l.pattern.fromLayer, l.pattern.toLayer], [2.5, 3, 68]);

  // Fade amount in per cent.
  setLayerPattern(pr, findLayerEntry(library, 'lib:seed@1'));
  pr.pattern.fade.shape = 'fadesUp';
  tool('pattern', 'fadeAmount').set(pr, 35, s);
  close(pr.pattern.fade.amount, 0.35);
});

test('dock: the layer height stepped as the dial sends it keeps the Pattern where it was, not where the last step put it (#44)', () => {
  const layer = DOCK_TOOLS.layers.find((t) => t.id === 'layer');
  // Layers 10 to 25 of the Classic vase: 45–125 mm.
  let s = state(normaliseDesign({ ...presets[0], pattern: { drawing: 'lib:knit@1', fromLayer: 10, toLayer: 25 } }));
  // Each step changes a copy of the design the last one made, as store.change does.
  const to = (mm) => {
    const next = cloneDesign(s.design);
    layer.set(next, mm, s);
    s = state(next);
    return next;
  };
  const place = (x) => [layerStartMm(x, x.pattern.fromLayer), layerTopMm(x, x.pattern.toLayer)];
  for (let i = 1; i <= 80; i++) {
    const x = to((500 - 5 * i) / 100);
    const h = x.layers.layerHeightMm;
    const [fromMm, toMm] = place(x);
    assert.ok(Math.abs(fromMm - 45) <= h / 2 + 1e-9 && Math.abs(toMm - 125) <= h / 2 + 1e-9, `${h} mm: ${fromMm}–${toMm} mm`);
  }
  for (let i = 1; i <= 80; i++) to((100 + 5 * i) / 100);
  assert.deepEqual([s.design.pattern.fromLayer, s.design.pattern.toLayer], [10, 25]);
  // A Pattern moved in between keeps the place it was moved to: layer 31 at 2.5 mm starts at 75 mm, as layer 16 does at 5 mm.
  to(2.5);
  const moved = cloneDesign(s.design);
  moved.pattern.fromLayer = 31;
  s = state(moved);
  assert.equal(to(5).pattern.fromLayer, 16);
});

test('dock: Twist takes −180° to 180°, and a saved twist past that shows as it is (D119)', () => {
  const twist = DOCK_TOOLS.shape.find((t) => t.id === 'twist');
  // A pot saved, or made by an AI, with 400°: the design keeps it (LIMITS.twist is ±720°).
  const d = normaliseDesign({ ...presets[0], form: { ...presets[0].form, twist: { degrees: 400 } } });
  assert.equal(d.form.twist.degrees, 400);
  const s = state(d);
  assert.equal(twist.value(s), '400°');
  const spec = twist.dial(s);
  assert.deepEqual([spec.min, spec.max, spec.value], [-180, 180, 400], 'the dial keeps its range and shows 400');
  // What the dial sends is held to the range, also typed.
  const e = cloneDesign(d);
  twist.set(e, 400, s);
  assert.equal(e.form.twist.degrees, 180);
  twist.set(e, -200, s);
  assert.equal(e.form.twist.degrees, -180);
  twist.set(e, 95, s);
  assert.equal(e.form.twist.degrees, 95);
});

// W1 and W10 of the words review: a twist past half a turn says so, else the slider looks stuck.
test('a twist past half a turn says so under the slider, and 180° does not (W1, D119)', () => {
  assert.equal(twistPastNote(400), 'Twists more than half a turn, as it was saved or as an AI set it. You can set up to 180° either way.');
  assert.equal(twistPastNote(-400), twistPastNote(400));
  for (const degrees of [180, -180, 0, 95]) assert.equal(twistPastNote(degrees), '', `${degrees}°`);
});

test('dock: the Twist dial says a twist past half a turn, and 180° does not (W10, D119)', () => {
  const twist = DOCK_TOOLS.shape.find((t) => t.id === 'twist');
  const at = (degrees, name = 'Twisted column') => {
    const d = normaliseDesign(presets.find((p) => p.meta.name === name));
    d.form.twist.degrees = degrees;
    return state(d);
  };
  assert.equal(twist.dial(at(400)).note, 'More than half a turn: you can set up to 180°');
  assert.equal(twist.dial(at(-400)).note, 'More than half a turn: you can set up to 180°');
  for (const degrees of [180, -180, 60]) assert.equal(twist.dial(at(degrees)).note, '', `${degrees}°`);
  // On a plain round pot, where twist turns nothing, the dial says that first, as before.
  assert.equal(twist.dial(at(400, 'Classic vase')).note, 'Shows once there’s a pattern, a corner or a morph');
});

// W11: the phone hears where the Pattern holds back where it sets the depth, in one line.
test('dock: the Depth dial says how far the Pattern reaches, and where it is less deep (W11, D114)', () => {
  const depth = DOCK_TOOLS.pattern.find((t) => t.id === 'depth');
  // The Bud vase with Knit, one tap: the neck is too slim for 10.66 mm in from 110 mm up.
  const d = normaliseDesign(presets.find((p) => p.meta.name === 'Bud vase'));
  setLayerPattern(d, findLayerEntry(library, 'lib:knit@1'));
  const result = computePreview(d, { library });
  const env = { library, resultDesign: () => d, resultIsPlain: () => false };
  assert.equal(depth.dial({ ...state(d, { step: 'pattern' }), result }, env).note, 'In up to 10.66 mm · less deep at 110–200 mm');
  // It reads the hold-back as the panel does: while a newer design's preview is on its way it keeps
  // the last it read, a preview of the shape alone says nothing of the Pattern, and with none read it has none.
  const deeper = cloneDesign(d);
  deeper.pattern.depthMm = 5;
  assert.equal(depth.dial({ ...state(deeper, { step: 'pattern' }), result }, env).note, 'In up to 10 mm · less deep at 110–200 mm');
  const fresh = { library, resultDesign: () => d, resultIsPlain: () => true };
  assert.equal(depth.dial({ ...state(d, { step: 'pattern' }), result }, fresh).note, 'In up to 10.66 mm from the plain wall');
  assert.equal(depth.dial(state(d, { step: 'pattern' }), { library }).note, 'In up to 10.66 mm from the plain wall');
  // Centred and Offset the same way, each in one line.
  const sits = (s, held) => depthReach({ ...d.pattern, sits: s }, held);
  assert.deepEqual(['inset', 'centre', 'offset'].map((s) => sits(s)),
    ['In up to 10.66 mm from the plain wall', 'Out up to 5.33 mm, in up to 5.33 mm', 'Out up to 10.66 mm from the plain wall']);
  assert.deepEqual(['centre', 'offset'].map((s) => sits(s, 'at 110–200 mm')),
    ['Out and in up to 5.33 mm · less deep at 110–200 mm', 'Out up to 10.66 mm · less deep at 110–200 mm']);
  for (const s of ['inset', 'centre', 'offset']) assert.ok(sits(s, 'at 110–200 mm').length <= 50, s);
});

// The dock hears of every state (ui/dock.js): with no Pattern, Depth's note forgets where the last one
// held back, as the panel forgets its line, so a Pattern tapped on next doesn't say the last pot's heights.
test('dock: the Depth dial forgets where a Pattern held back once the pot has none (W11, D114)', () => {
  const depth = DOCK_TOOLS.pattern.find((t) => t.id === 'depth');
  const knit = (d) => { setLayerPattern(d, findLayerEntry(library, 'lib:knit@1')); return d; };
  const bud = knit(normaliseDesign(presets.find((p) => p.meta.name === 'Bud vase')));
  const result = computePreview(bud, { library });
  const seen = { library, resultDesign: () => bud, resultIsPlain: () => false };
  assert.equal(depth.dial({ ...state(bud, { step: 'pattern' }), result }, seen).note, 'In up to 10.66 mm · less deep at 110–200 mm');
  // While there is a Pattern it keeps what it read, so a drag doesn't make it jump.
  forgetHeldBack(state(bud), seen);
  const deeper = cloneDesign(bud);
  deeper.pattern.depthMm = 5;
  assert.equal(depth.dial({ ...state(deeper, { step: 'pattern' }), result }, seen).note, 'In up to 10 mm · less deep at 110–200 mm');
  // Another pot without one opens, then Knit is tapped on it before its own preview comes.
  const classic = normaliseDesign(presets.find((p) => p.meta.name === 'Classic vase'));
  forgetHeldBack(state(classic), seen);
  assert.equal(depth.dial({ ...state(knit(classic), { step: 'pattern' }), result }, seen).note, 'In up to 10.66 mm from the plain wall');
});

// W3: Depth's line under the panel's slider says how far the Pattern reaches, then the most Depth goes to.
test('the Pattern\'s Depth line says how far it reaches each way, and the most Depth goes to (W3)', () => {
  const d = normaliseDesign(presets[0]);
  setLayerPattern(d, findLayerEntry(library, 'lib:knit@1'));
  const line = (sits, depthMm = d.pattern.depthMm) => depthLine({ ...d.pattern, sits, depthMm }, 5.33);
  assert.equal(line('inset'), 'In up to 10.66 mm from the plain wall · Depth goes up to 5.33 mm, ⅔ of a bead');
  assert.equal(line('centre'), 'Out up to 5.33 mm, in up to 5.33 mm · Depth goes up to 5.33 mm, ⅔ of a bead');
  assert.equal(line('offset'), 'Out up to 10.66 mm from the plain wall · Depth goes up to 5.33 mm, ⅔ of a bead');
  assert.equal(line('inset', 0), 'Flat: the drawing doesn’t print');
});

test('dock: the hole dial is off without a floor', () => {
  const d = normaliseDesign(presets[2]);
  d.base.layers = 0;
  const spec = DOCK_TOOLS.base.find((t) => t.id === 'hole').dial(state(d));
  assert.equal(spec.disabled, true);
});

test('dock: depth follows width while locked', () => {
  const d = normaliseDesign(presets[0]);
  const depth = DOCK_TOOLS.shape.find((t) => t.id === 'depth');
  assert.equal(depth.dial(state(d)).disabled, true);
  assert.equal(depth.dial(state(d, { sizeLocked: false })).disabled, false);
});

test('dock: Seam style is Planar or Spiral ends, after the seam ramp (D129)', () => {
  const style = DOCK_TOOLS.layers.find((t) => t.id === 'style');
  const d = normaliseDesign(presets[0]);
  const layers = ids(toolsFor('layers', state(d, { step: 'layers' })));
  assert.equal(layers.indexOf('style'), layers.indexOf('ramp') + 1);
  assert.equal(style.current(state(d)), 'planar');
  assert.equal(style.value(state(d)), 'Planar');
  assert.equal(style.note(state(d)), 'Every layer level, with a ramp at the seam');
  style.choose(d, 'spiralEnds');
  assert.equal(d.layers.seam.style, 'spiralEnds');
  assert.equal(style.value(state(d)), 'Spiral ends');
  assert.equal(style.note(state(d)), 'The first layer grows and the top one thins');
  assert.equal(style.label('spiralEnds'), 'Seam style');
});

// ---------- Pattern actions (shared by the sheet and the carousel) ----------

test('shapeOnly keeps the whole form, the Morph included, and leaves out only the Pattern', () => {
  const d = normaliseDesign(presets[0]);
  setLayerPattern(d, findLayerEntry(library, 'lib:knit@1'));
  d.form.morph = { map: 'lib:lobes@1', softnessMm: 24, strengthMm: 6, repeats: 4, blend: 0.8 };
  const shape = shapeOnly(d);
  assert.equal(shape.pattern, null);
  assert.deepEqual(shape.form, d.form);
  assert.equal(shape.form.morph.map, 'lib:lobes@1');
  assert.equal(d.pattern.drawing, 'lib:knit@1', 'the design given is not changed');
});

// D125: From shows where its layer starts, To where its layer ends, as the blue bracket runs.
test('the Pattern\'s range reads where From\'s layer starts and To\'s ends, in the panel and the dock (D125)', () => {
  const d = normaliseDesign(presets[0]);   // the Classic vase: 170 mm, 5 mm layers, no base
  setLayerPattern(d, findLayerEntry(library, 'lib:knit@1'));
  assert.deepEqual([d.pattern.fromLayer, d.pattern.toLayer], [3, 32], 'its starting range');
  assert.equal(rangeText(d), 'Wall layers 3 to 32 of 34, at 10–160 mm');
  const s = state(d, { step: 'pattern' });
  const tool = (id) => DOCK_TOOLS.pattern.find((t) => t.id === id);
  assert.equal(tool('from').value(s), '3 · 10 mm');
  assert.equal(tool('to').value(s), '32 · 160 mm');
  assert.equal(tool('from').dial(s).note, 'Layer 3 (10 mm) · or drag the bracket');
  assert.equal(tool('to').dial(s).note, 'Layer 32 (160 mm) · or drag the bracket');
  // Above a base of two layers the same wall layers start and end 10 mm higher.
  const b = normaliseDesign({ ...d, base: { ...d.base, layers: 2 } });
  assert.equal(rangeText(b), 'Wall layers 3 to 32 of 32, at 20–170 mm');
  // One layer is one layer.
  const one = normaliseDesign({ ...d, pattern: { ...d.pattern, fromLayer: 5, toLayer: 5 } });
  assert.equal(rangeText(one), 'Wall layer 5 of 34, at 20–25 mm');
  // The dock's chips give the heights as the line does, to the half mm of a 2.5 mm layer.
  const fine = normaliseDesign({ ...d, layers: { ...d.layers, layerHeightMm: 2.5 }, pattern: { ...d.pattern, fromLayer: 2, toLayer: 9 } });
  const f = state(fine, { step: 'pattern' });
  assert.equal(rangeText(fine), 'Wall layers 2 to 9 of 68, at 2.5–22.5 mm');
  assert.deepEqual([tool('from').value(f), tool('to').value(f)], ['2 · 2.5 mm', '9 · 22.5 mm']);
  assert.deepEqual([tool('from').dial(f).note, tool('to').dial(f).note],
    ['Layer 2 (2.5 mm) · or drag the bracket', 'Layer 9 (22.5 mm) · or drag the bracket']);
});

// #54: the dial's note is one line, 278 px wide on a phone 390 px wide, in
// 11.5 px Inter. The old note, "layer 9 (22.5 mm). Or drag the bracket beside
// the pot", 50 to 55 characters, was cut short at nearly every layer of the
// Classic vase with 2.5 mm layers. The owner's words (W12) take 46 characters
// at most, on any pot, which fit.
test('From and To\'s notes fit the dock\'s one line at every layer of the Classic vase with 2.5 mm layers (#54)', () => {
  const d = normaliseDesign(presets[0]);
  setLayerPattern(d, findLayerEntry(library, 'lib:knit@1'));
  const tool = (id) => DOCK_TOOLS.pattern.find((t) => t.id === id);
  const at = (design, layer) => state(normaliseDesign({ ...design, pattern: { ...design.pattern, fromLayer: layer, toLayer: layer } }), { step: 'pattern' });
  const fine = normaliseDesign({ ...d, layers: { ...d.layers, layerHeightMm: 2.5 } });
  const top = tool('from').dial(at(fine, 1)).max;
  assert.equal(top, 68, 'the dials run over 68 wall layers');
  for (let layer = 1; layer <= top; layer++) {
    const s = at(fine, layer);
    for (const id of ['from', 'to']) {
      // The chip's layer and height: "9 · 22.5 mm" reads "Layer 9 (22.5 mm) · or drag the bracket".
      const [n, mm] = tool(id).value(s).split(' · ');
      const note = tool(id).dial(s).note;
      assert.ok(note.length <= 46, `${id} at layer ${layer}: "${note}" is ${note.length} characters`);
      assert.equal(note, `Layer ${n} (${mm}) · or drag the bracket`);
    }
  }
  // The longest note a pot can give: five digits of layer and a height to the hundredth.
  const tall = normaliseDesign({ ...d, layers: { ...d.layers, layerHeightMm: 0.25 } });
  setHeight(tall, 3000);
  assert.equal(tool('from').dial(at(tall, 12000)).note, 'Layer 12000 (2999.75 mm) · or drag the bracket');
});

// D126: Slant's angle is measured from upright, as every other lean in the app is.
test('Slant reads how far the Pattern leans from upright, in the panel and the dock (D126)', () => {
  // The angle from upright is 90° less the one from the horizontal: a layer
  // up for the turn's length across.
  for (const [deg, h, perimeter] of [[2, 5, 720], [8, 5, 300], [-3, 1.5, 200], [0.5, 2, 1000]]) {
    const across = (Math.abs(deg) / 360) * perimeter;
    close(slantAngle(deg, h, perimeter), 90 - (Math.atan(h / across) * 180) / Math.PI, 1e-9);
  }
  assert.equal(slantAngle(0, 5, 720), 0, 'without slant the lines stand upright');
  const slanted = (design, degrees) => {
    const d = normaliseDesign(design);
    setLayerPattern(d, findLayerEntry(library, 'lib:knit@1'));
    d.pattern.slant.degrees = degrees;
    const n = normaliseDesign(d);
    return { n, r: readoutOf(n, library) };
  };
  // A cylinder of 8 mm beads and 5 mm layers, 2° a layer: 51° from the horizontal, 39° from upright.
  const pot = cylinder({ height: 170, radius: 115, baseLayers: 0 });
  pot.layers.beadWidthMm = 8;
  pot.layers.layerHeightMm = 5;
  const right = slanted(pot, 2);
  assert.equal(slantText(right.n, right.r), 'The Pattern leans 39° right of upright · turns 2° per layer');
  assert.equal(slantText(right.n, right.r, { compact: true }), 'Leans 39° right · turns 2° per layer');
  const left = slanted(pot, -2);
  assert.equal(slantText(left.n, left.r), 'The Pattern leans 39° left of upright · turns 2° per layer');
  assert.equal(slantText(left.n, left.r, { compact: true }), 'Leans 39° left · turns 2° per layer');
  // The Classic vase at 8° a layer: from its narrowest layer to its widest.
  const vase = slanted(presets[0], 8);
  assert.equal(slantText(vase.n, vase.r), 'The Pattern leans 40°–60° right of upright · turns 8° per layer');
  assert.equal(slantText(vase.n, vase.r, { compact: true }), 'Leans 40°–60° right · turns 8° per layer');
  // Per facet, the turns the faces take.
  const facets = slanted(pot, -2);
  facets.n.pattern.slant = { degrees: -2, perFacet: true, toDegrees: 3 };
  assert.equal(slantText(facets.n, facets.r, { perFacet: true }), 'Each facet takes its own slant, turning -2° to 3° per layer');
  assert.equal(slantText(facets.n, facets.r, { perFacet: true, compact: true }), 'Each facet turns -2° to 3° per layer');
  // The dock's Slant dial carries the compact words.
  const dial = DOCK_TOOLS.pattern.find((t) => t.id === 'slant').dial(state(right.n, { step: 'pattern' }), env);
  assert.equal(dial.note, 'Leans 39° right · turns 2° per layer');
});
