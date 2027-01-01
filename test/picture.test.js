import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PICTURE_KINDS, PICTURE_SIDE, POT_VIEWS, VIEW_SIDE, drawingView, frameOf, keepMaskAlong, layersOf, lookOf, marksOf, potView, reliefOf, wallScale, wallView } from '../core/picture.js';
import { drawText, newRgb, textWidth } from '../core/pixels.js';
import { GLYPHS, GLYPH_WIDTH, glyphOf } from '../core/glyphs.js';
import { computePreview } from '../core/engine.js';
import { KIND, MAX_PREVIEW_POINTS, buildToolpath } from '../core/toolpath.js';
import { defaultDesign, normaliseDesign } from '../core/design.js';
import { newPattern } from '../core/layer-pattern.js';
import { newMorph } from '../core/morph.js';
import { gridOf, recipeOf } from '../core/bitmap.js';
import { readRecipe } from '../core/patterns.js';
import { EXAMPLES } from '../core/guide.js';
import { applyPatch } from '../core/patch.js';
import { library, presets, spiralEnds } from './support/fixtures.js';

const VIEWS = Object.keys(POT_VIEWS);
const PAPER = 226;
const GRID = 208;
const INK = 28;
const preview = (d) => computePreview(d, { library });
const looked = (d) => { const n = normaliseDesign(d); return lookOf(n, preview(n)); };
const classic = () => normaliseDesign(presets[0]);
const px = (img, x, y) => img.data[3 * (y * img.width + x)];

/** The Classic vase with a 6 mm Morph, a Pattern 4 mm deep, both or neither. */
function vase({ morph = false, pattern = false } = {}) {
  const d = classic();
  if (morph) d.form.morph = newMorph('lib:lobes@1', null);
  if (pattern) {
    d.pattern = newPattern(d, 'lib:knit@1');
    d.pattern.depthMm = 4;
  }
  return normaliseDesign(d);
}

/** The share of the pot's pixels (in either picture) that differ by more than 24 levels. */
function changed(a, b) {
  assert.equal(a.width, b.width);
  assert.equal(a.height, b.height);
  let pot = 0, differ = 0;
  for (let i = 0; i < a.data.length; i += 3) {
    const pa = a.data[i] !== PAPER && a.data[i] !== GRID, pb = b.data[i] !== PAPER && b.data[i] !== GRID;
    if (!pa && !pb) continue;
    pot++;
    if (Math.abs(a.data[i] - b.data[i]) > 24) differ++;
  }
  return differ / pot;
}

test('every view is a bounded colour picture, the same bytes every time', () => {
  const look = looked(vase({ morph: true, pattern: true }));
  for (const view of VIEWS) {
    const img = potView(look, view);
    assert.equal(img.channels, 3, view);
    assert.ok(img.width <= VIEW_SIDE && img.height <= VIEW_SIDE, view);
    assert.ok(Math.max(img.width, img.height) >= 0.9 * VIEW_SIDE, view);
    assert.equal(img.data.length, 3 * img.width * img.height);
    assert.deepEqual(potView(look, view).data, img.data, view);
  }
  const wall = wallView(look);
  assert.equal(wall.width, VIEW_SIDE);
  assert.ok(wall.height <= VIEW_SIDE);
  assert.deepEqual(wallView(look).data, wall.data);
  assert.deepEqual(PICTURE_KINDS, [...VIEWS, 'wall', 'pattern']);
  assert.throws(() => potView(look, 'photo'), TypeError);
});

// The size of every picture of three pots and a checksum of its bytes: a bead, a line or a letter drawn elsewhere or in
// another tone gives another one. The pots: one with a Morph and a Pattern; a plain one that leans past the limit, on a
// base of lines; and a twisted one of 720,000 points with a Morph, drawn every few layers, that leans where it is off
// the printer.
test('every picture is drawn as it always was', () => {
  const leaning = vase();
  leaning.form.profile.knots = [{ z: 0, r: 40 }, { z: 60, r: 50 }, { z: 110, r: 95 }, { z: 170, r: 30 }];
  leaning.base = { ...leaning.base, layers: 4, pattern: 'lines' };
  const fine = vase({ morph: true });
  Object.assign(fine.form, { height: 600, twist: { degrees: 180 } });
  fine.form.profile.knots = [{ z: 0, r: 40 }, { z: 500, r: 60 }, { z: 600, r: 300 }];
  Object.assign(fine.layers, { beadWidthMm: 1, layerHeightMm: 0.5 });
  const drawn = [vase({ morph: true, pattern: true }), leaning, fine].map((d) => {
    const look = looked(d);
    return [...VIEWS, 'wall'].map((view) => {
      const { width, height, data } = view === 'wall' ? wallView(look) : potView(look, view);
      return [width, height, data.reduce((sum, v) => (31 * sum + v) % 1000003, 0)];
    });
  });
  assert.deepEqual(drawn, [
    [[840, 1000, 369179], [831, 1000, 292393], [999, 1000, 513907], [681, 1000, 667623], [1000, 466, 410670]],
    [[1000, 909, 637055], [1000, 909, 944681], [967, 1000, 45962], [1000, 987, 215038], [1000, 389, 377173]],
    [[959, 1000, 412821], [959, 1000, 644931], [944, 1000, 69204], [831, 1000, 853885], [1000, 446, 2614]],
  ]);
});

// Issue #23: with no browser open, a shaded front view shows a Morph of 6 mm and a Pattern 4 mm deep.
test('the front view shows a 6 mm Morph and a 4 mm Pattern, alone and together', (t) => {
  // All four at one scale and place, so they compare pixel for pixel.
  const looks = [{}, { morph: true }, { pattern: true }, { morph: true, pattern: true }].map((o) => looked(vase(o)));
  const frames = looks.map((l) => frameOf(l, 'front'));
  const frame = {
    minX: Math.min(...frames.map((f) => f.minX)), maxX: Math.max(...frames.map((f) => f.maxX)),
    minY: Math.min(...frames.map((f) => f.minY)), maxY: Math.max(...frames.map((f) => f.maxY)),
    keyLines: Math.max(...frames.map((f) => f.keyLines)),
  };
  const [plain, morph, pattern, both] = looks.map((l) => potView(l, 'front', { frame }));
  const front = () => potView(looked(vase()), 'front', { frame });
  // The same pot twice is the same picture: what differs below is the Morph or the Pattern.
  assert.equal(changed(plain, front()), 0);
  assert.ok(changed(plain, morph) > 0.15, `morph ${changed(plain, morph)}`);
  assert.ok(changed(plain, pattern) > 0.15, `pattern ${changed(plain, pattern)}`);
  // Together, each still shows on top of the other.
  assert.ok(changed(pattern, both) > 0.15, `morph over the pattern ${changed(pattern, both)}`);
  assert.ok(changed(morph, both) > 0.15, `pattern over the morph ${changed(morph, both)}`);
  t.diagnostic(`changed: morph ${changed(plain, morph).toFixed(2)}, pattern ${changed(plain, pattern).toFixed(2)}, both ${changed(pattern, both).toFixed(2)} ${changed(morph, both).toFixed(2)}`);
});

test('the relief is what the Pattern and the Morph add to the plain wall', () => {
  const plainPot = classic();
  assert.equal(reliefOf(plainPot, preview(plainPot)).values, null);
  // Read against the plain pot itself, the plain wall stands nowhere in or out.
  const asIf = reliefOf({ ...plainPot, pattern: {} }, preview(plainPot));
  assert.ok(asIf.most < 1e-3, String(asIf.most));
  const m = vase({ morph: true });
  const r = reliefOf(m, preview(m));
  // A Morph of 6 mm, blended 0.8: 4.8 mm in and out.
  assert.ok(Math.abs(r.most - 4.8) < 0.05, String(r.most));
});

/** The vertical ruler of a picture: its column and the rows of its labelled marks, bottom first. */
function readRuler(img, searchTo) {
  let x = -1, longest = 0;
  for (let c = 20; c < searchTo; c++) {
    let run = 0, best = 0;
    for (let r = 0; r < img.height; r++) { run = px(img, c, r) === INK ? run + 1 : 0; if (run > best) best = run; }
    if (best > longest) { longest = best; x = c; }
  }
  const rows = [];
  for (let r = img.height - 1; r >= 0; r--) {
    if (px(img, x, r) !== INK) continue;
    let len = 0;
    while (len < 12 && px(img, x - 1 - len, r) === INK) len++;
    if (len === 8) rows.push(r);
  }
  return { x, rows };
}

/** The number a ruler's label at row r says, read by matching the font's own drawing of each candidate. */
function readLabel(img, x, r) {
  for (const v of [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000]) {
    const probe = newRgb(img.width, img.height, PAPER);
    drawText(probe, x - 12, r - 7, String(v), [INK, INK, INK], { scale: 2, align: 'right' });
    const w = textWidth(String(v), 2);
    let same = true;
    for (let yy = r - 7; yy < r + 9 && same; yy++) for (let xx = x - 12 - w - 4; xx < x - 10; xx++) {
      if ((px(probe, xx, yy) === INK) !== (px(img, xx, yy) === INK)) { same = false; break; }
    }
    if (same) return v;
  }
  return null;
}

// W64 and W65 of the words review: the wall's scale says how far each way, and what plain means.
test('the wall picture\'s scale says how far it goes each way, and a wall plain to half a mm says so (W64, W65)', () => {
  const scale = (pattern) => {
    const d = defaultDesign();
    if (pattern) d.pattern = { ...newPattern(d, 'lib:knit@1'), ...pattern };
    const n = normaliseDesign(d);
    return wallScale(reliefOf(n, computePreview(n, { library }))).text;
  };
  // Knit, inset at 5.33 mm: in up to 10.66 mm, so black and white are 11 mm each way.
  assert.equal(scale({}), 'Out, 11 mm each way; mid grey, at the tick, is the plain wall');
  // A Pattern 0.2 mm deep moves the wall less than half a mm: the picture shows it plain, and says why.
  assert.equal(scale({ depthMm: 0.2 }), 'Plain: nothing goes in or out by half a mm or more');
  assert.equal(scale(null), 'Plain: nothing goes in or out by half a mm or more');
});

// W64's code fix: the scale rounds up to the next half mm, but not a float's hair past a whole one.
test('the steps example goes 3 mm in, and the wall\'s scale says 3 mm, not 3.5 (W64)', () => {
  const ex = EXAMPLES.find((e) => e.ask === 'Diagonal steps I drew myself, all the way up');
  const d = applyPatch(normaliseDesign(presets.find((p) => p.meta.name === ex.from)), ex.changes).design;
  const relief = reliefOf(d, computePreview(d, { library }));
  assert.ok(Math.abs(relief.most - 3) < 1e-4, String(relief.most));
  assert.deepEqual(wallScale(relief), { reach: 3, text: 'Out, 3 mm each way; mid grey, at the tick, is the plain wall' });
  // Past it by more than a hair, it is the next half mm still; and half a mm is shown, a hair less is plain.
  assert.equal(wallScale({ most: 3.01 }).reach, 3.5);
  assert.equal(wallScale({ most: 5.0000019 }).reach, 5);
  assert.equal(wallScale({ most: 5.2 }).reach, 6);
  assert.equal(wallScale({ most: 0.5 }).reach, 0.5);
  assert.equal(wallScale({ most: 0.49 }).reach, 0);
});

// Issue #23: a height read off the ruler is within 2 mm of the design's.
test('a height read off the ruler is within 2 mm of the design\'s', (t) => {
  for (const preset of [presets[0], presets[3], presets[4]]) {
    const d = normaliseDesign(preset);
    for (const view of ['front', 'side']) {
      const img = potView(lookOf(d, preview(d)), view);
      const { x, rows } = readRuler(img, img.width / 3);
      assert.ok(rows.length >= 3, `${preset.meta.name} ${view}`);
      const step = readLabel(img, x, rows[1]);
      assert.ok(step, `${preset.meta.name} ${view}: the label`);
      assert.equal(readLabel(img, x, rows[0]), null, 'the bottom mark reads 0, no step');
      // The top of the pot: the first row with clay in it, right of the ruler.
      let top = -1;
      for (let r = 0; r < img.height && top < 0; r++) {
        for (let c = x + 4; c < img.width; c++) {
          const v = px(img, c, r);
          if (v !== PAPER && v !== GRID && v !== INK) { top = r; break; }
        }
      }
      // As a person reads a ruler: the scale from its whole length, the height from the mark nearest the top.
      const pxPerMm = (rows[0] - rows.at(-1)) / ((rows.length - 1) * step);
      const near = rows.reduce((best, r, k) => (Math.abs(r - top) < Math.abs(rows[best] - top) ? k : best), 0);
      const read = near * step + (rows[near] - top + 0.5) / pxPerMm;
      assert.ok(Math.abs(read - d.form.height) <= 2, `${preset.meta.name} ${view}: read ${read}, made ${d.form.height}`);
      t.diagnostic(`${preset.meta.name} ${view}: read ${read.toFixed(2)} mm, made ${d.form.height} mm`);
    }
  }
});

// Issue #23: the rolled-out view of a pot with a slanted Pattern shows the slant and the seam.
test('the rolled-out wall shows a slanted Pattern\'s slant and the seam', () => {
  const ribbed = (cells) => {
    const d = classic();
    d.pattern = newPattern(d, 'lib:rib-2x2@1');
    d.pattern.depthMm = 3;
    d.pattern.slant = { cells, perFacet: false, toCells: 0 };
    return normaliseDesign(d);
  };
  // How far a layer's tones best line up with the layer below, in px along the wall.
  const shiftOf = (img) => {
    // The strip's rows: the band between the frame lines, read where the drawing is.
    const rowAt = (r) => Array.from({ length: 600 }, (_, k) => px(img, 200 + k, r));
    const mid = Math.round(img.height * 0.55);
    const layerPx = Math.round((img.height - 140) / 34);
    const a = rowAt(mid), b = rowAt(mid + layerPx);
    let best = 0, bestScore = Infinity;
    for (let s = -40; s <= 40; s++) {
      let score = 0;
      for (let k = 50; k < 550; k++) score += Math.abs(a[k] - b[k + s]);
      if (score < bestScore) { bestScore = score; best = s; }
    }
    return best;
  };
  const straight = wallView(looked(ribbed(0)));
  const slanted = wallView(looked(ribbed(1)));
  assert.ok(Math.abs(shiftOf(straight)) <= 1, `straight ${shiftOf(straight)}`);
  assert.ok(Math.abs(shiftOf(slanted)) >= 8, `slanted ${shiftOf(slanted)}`);
  // The seam: dashes of pure black and white, which nothing else in the strip is.
  for (const img of [straight, slanted]) {
    let black = 0, white = 0;
    for (let r = 90; r < img.height - 60; r++) for (let c = 90; c < img.width - 30; c++) {
      const v = px(img, c, r);
      if (v === 0) black++;
      if (v === 255) white++;
    }
    assert.ok(black > 50 && white > 50, `seam ${black} ${white}`);
  }
});

// Issue #23: a pot that warns shows where, in colour, with the key; a pot that does not has no colour.
test('a pot that warns shows where in colour, with the key; one that does not has no colour', () => {
  const isGray = ({ data }) => data.every((v, i) => v === data[i - (i % 3)]);
  const calm = looked(classic());
  assert.deepEqual(calm.marks.list, []);
  for (const view of VIEWS) assert.ok(isGray(potView(calm, view)), view);
  assert.ok(isGray(wallView(calm)));

  const leaning = classic();
  leaning.form.profile.knots = [{ z: 0, r: 40 }, { z: 60, r: 50 }, { z: 110, r: 95 }, { z: 170, r: 30 }];
  const look = looked(leaning);
  assert.deepEqual(look.marks.list.map((m) => [m.id, m.severity, m.colour]), [['overhang', 'warning', 'orange']]);
  const orange = (img) => {
    let n = 0;
    for (let i = 0; i < img.data.length; i += 3) if (img.data[i] > img.data[i + 2] + 60) n++;
    return n;
  };
  for (const view of VIEWS) {
    const img = potView(look, view);
    assert.ok(orange(img) > 2000, `${view} ${orange(img)}`);
    // The key's swatch sits at the top left, under the two lines of words.
    assert.ok(px(img, 18, 12 + 2 * 22 + 8) > 200 && img.data[3 * ((12 + 2 * 22 + 8) * img.width + 18) + 2] < 60, view);
  }
  assert.ok(orange(wallView(look)) > 2000);
});

test('a note marks its beads in pale blue, more lightly than a warning, with its own swatch in the key', () => {
  // Bead support was the one note that marked beads (#11) until D115 made it
  // a warning, and the test of the note's colour went with it: no check is a
  // note with beads to mark now. A made-up result keeps it: the Classic vase
  // with Brick bond, its bridge made a note in the preview's own result. The
  // same beads show in pale blue, not orange, in every view and the rolled-out
  // wall, and the key's swatch is pale blue. The AI's key (server/room.js)
  // passes on these marks as they are.
  const d = classic();
  d.pattern = newPattern(d, 'lib:brick-bond@1');
  const n = normaliseDesign(d);
  const r = preview(n);
  assert.equal(r.warnings.find((w) => w.id === 'support')?.severity, 'warning');
  const noted = { ...r, warnings: r.warnings.map((w) => (w.id === 'support' ? { ...w, severity: 'info' } : w)) };
  const [warned, note] = [lookOf(n, r), lookOf(n, noted)];
  assert.deepEqual(note.marks.list.map((m) => [m.id, m.severity, m.colour]), [['support', 'info', 'pale blue']]);
  const count = (img, is) => {
    let k = 0;
    for (let i = 0; i < img.data.length; i += 3) if (is(img.data[i], img.data[i + 1], img.data[i + 2])) k++;
    return k;
  };
  const pale = (img) => count(img, (red, green, blue) => blue > red + 15 && green > red + 10);
  const orange = (img) => count(img, (red, green, blue) => red > blue + 60);
  for (const view of VIEWS) {
    const [a, b] = [potView(warned, view), potView(note, view)];
    assert.ok(pale(b) > 2000 && orange(b) === 0 && pale(a) === 0, `${view}: ${pale(b)} pale, ${orange(b)} orange`);
    // The key's swatch sits at the top left, under the two lines of words.
    const swatch = 3 * ((12 + 2 * 22 + 8) * b.width + 18);
    assert.deepEqual([...b.data.slice(swatch, swatch + 3)], [150, 196, 204], view);
  }
  // The rolled-out wall marks the same beads, the note at 45 % over the clay against the warning's 70 %.
  const [wallWarned, wallNote] = [wallView(warned), wallView(note)];
  assert.ok(pale(wallNote) > 2000);
  assert.equal(pale(wallNote), orange(wallWarned));
  // The wall lies under the key, a line of 22 px that the same pot without marks does not have.
  const clay = wallView(lookOf(n, { ...r, warnings: [] })).data;
  const key = 3 * 22 * wallNote.width;
  const over = (colour, share, tone) => colour.map((c) => Math.round(c * share + tone * (1 - share)));
  for (let i = 3 * 90 * wallNote.width; i < wallNote.data.length; i += 3) {
    const marked = [...wallNote.data.slice(i, i + 3)];
    if (marked[2] <= marked[0] + 15) continue;
    assert.deepEqual(marked, over([150, 196, 204], 0.45, clay[i - key]));
    assert.deepEqual([...wallWarned.data.slice(i, i + 3)], over([236, 140, 0], 0.7, clay[i - key]));
  }
});

test('the notes and the warnings take their colours from the preview\'s own checks', () => {
  const p = { warnings: [
    { id: 'support', severity: 'info', bit: 16, message: 'Pattern bridges too far at 20 mm' },
    { id: 'bed', severity: 'error', bit: 8, message: 'Off the bed' },
    { id: 'overhang', severity: 'warning', bit: 1, message: 'Leans' },
    { id: 'layerRatio', severity: 'warning', bit: 0, message: 'No beads' },
    { id: 'refill', severity: 'ok', bit: 4, message: 'Fine' },
  ] };
  const marks = marksOf(p);
  assert.deepEqual(marks.list.map((m) => m.id), ['bed', 'overhang', 'support']);
  assert.deepEqual(marks.masks, { error: 8, warning: 1, info: 16 });
});

test('a picture counts each point in the layer the toolpath laid it in, not by its height (D113)', () => {
  // With Spiral ends, under the rim a layer climbs past its own top, (k + 1)·h,
  // by up to a layer: read by its height, 259 of the Classic vase's 2607 outer
  // points (on layers 26 to 32, all of layer 32's) counted as the layer above,
  // and a picture that keeps every few layers thinned by that.
  const d = normaliseDesign(spiralEnds(presets[0]));
  const r = preview(d);
  const tp = buildToolpath(d, library, { walls: 1 });
  assert.equal(r.pointCount, tp.pointCount);
  const layer = layersOf(r.layerStarts, r.pointCount);
  let above = 0;
  for (let p = 0; p < r.pointCount; p++) {
    assert.equal(layer[p], tp.layerOf[p], `point ${p}`);
    if (tp.kinds[p] === KIND.outer && r.positions[3 * p + 2] / r.layerHeightMm - 1e-3 > tp.layerOf[p] + 1) above++;
  }
  assert.equal(above, 259, 'outer points above their own layer\'s top');
});

test('a thinned picture keeps every few layers by the layer the toolpath laid each point in (D113)', () => {
  // A 3 m Classic vase is drawn every other layer (its front view's thinning),
  // counted down from the rim. Read by its height, a point under the rim
  // counted as the layer above, so the picture drew all of layer 598, which
  // it leaves out, and got parts of layers 592 to 597 the wrong way round:
  // 257 points. With Spiral ends (D113): with Planar no layer climbs past its top.
  const d0 = spiralEnds(presets[0]);
  d0.form.height = 3000;
  const d = normaliseDesign(d0);
  const r = preview(d);
  const tp = buildToolpath(d, library, { walls: 1, maxPoints: MAX_PREVIEW_POINTS });
  assert.equal(r.pointCount, tp.pointCount);
  const n = tp.pointCount, stack = 2;
  // Each point its own pixel, far from the last: none is passed over along the path.
  const { keep, stack: got } = keepMaskAlong(r, stack, Infinity, (i, out) => { out[0] = 10 * i; out[1] = 0; });
  assert.equal(got, stack);
  let top = 0;
  for (let p = 0; p < n; p++) if (tp.kinds[p] === KIND.outer && tp.layerOf[p] > top) top = tp.layerOf[p];
  assert.equal(top, tp.layerZ.length - 1);
  // Kept: every point off the outer wall, every outer point on a kept layer,
  // and the outer point before a kept one, where that layer starts (its seam).
  const kept = (p) => tp.kinds[p] !== KIND.outer || (top - tp.layerOf[p]) % stack === 0;
  const wrong = [];
  let outer = 0, drawn = 0;
  for (let p = 0; p < n; p++) {
    const want = kept(p) || (tp.kinds[p] === KIND.outer && p + 1 < n && kept(p + 1));
    if ((keep[p] !== 0) !== want) wrong.push(p);
    if (tp.kinds[p] !== KIND.outer) continue;
    outer++;
    if (keep[p] !== 0) drawn++;
  }
  const first = wrong[0];
  assert.equal(wrong.length, 0, `${wrong.length} points drawn wrongly, the first ${first} on layer ${tp.layerOf[first]}: ${keep[first] ? 'drawn' : 'left out'}`);
  assert.ok(Math.abs(drawn - outer / 2) < 0.01 * outer, `${drawn} of ${outer} outer points drawn, not about half`);
});

test('the heaviest pot draws every view quickly', () => {
  const d = defaultDesign();
  Object.assign(d.form, { height: 1000, profile: { interp: 'linear', tension: 0.5, cornerMm: 0, knots: [{ z: 0, r: 50 }, { z: 1000, r: 50 }] } });
  Object.assign(d.layers, { beadWidthMm: 0.5, layerHeightMm: 0.2 }); d.finish.wallSpacingMm = 0.45;
  const look = looked(d);
  assert.ok(look.preview.pointCount > 1_000_000);
  for (const view of [...VIEWS, 'wall']) {
    const t = performance.now();
    const img = view === 'wall' ? wallView(look) : potView(look, view);
    const ms = performance.now() - t;
    // About 100 ms on a laptop; the bound leaves room for a slow machine.
    assert.ok(ms < 1500, `${view} ${ms} ms`);
    assert.ok(img.data.length > 0);
  }
  // Seen from the front its silhouette is a straight 1000 mm column with no gaps.
  const front = potView(look, 'front');
  const mid = Math.floor(front.width / 2);
  let clay = 0;
  for (let r = 0; r < front.height; r++) if (px(front, mid, r) !== PAPER && px(front, mid, r) !== GRID) clay++;
  assert.ok(clay > 0.8 * front.height, String(clay));
});

test('an empty or odd preview still gets valid pictures', () => {
  const empty = { positions: new Float32Array(0), kinds: new Uint8Array(0), issues: new Uint8Array(0), bounds: { min: [0, 0, 0], max: [0, 0, 0] }, beadWidthMm: 3, layerHeightMm: 1.5, warnings: [], size: { heightMm: 0, widthMm: 0, depthMm: 0 } };
  const odd = { ...empty, beadWidthMm: NaN, layerHeightMm: NaN, size: undefined, warnings: undefined, issues: undefined };
  const one = { ...empty, positions: new Float32Array([-20, 0, 1.5, 20, 0, 1.5, 0, 20, 1.5]), kinds: new Uint8Array([0, 1, 1]), issues: new Uint8Array(3) };
  for (const p of [empty, odd, one]) {
    const look = lookOf(null, p);
    for (const view of VIEWS) {
      const img = potView(look, view);
      assert.equal(img.data.length, 3 * img.width * img.height);
    }
    const wall = wallView(look);
    assert.equal(wall.data.length, 3 * wall.width * wall.height);
  }
  // Without a bead, a frame of 100 mm: up from the bed, or from above round the axis.
  const around = { minX: -50, maxX: 50, keyLines: 0 };
  assert.deepEqual(frameOf(lookOf(null, empty), 'front'), { ...around, minY: 0, maxY: 100 });
  assert.deepEqual(frameOf(lookOf(null, empty), 'top'), { ...around, minY: -50, maxY: 50 });
});

test('a move without clay is not drawn, and a point laid twice leaves its bead whole', () => {
  // Beads straight across from x −40 to 40, seen from above.
  const across = (xs, kinds) => {
    const positions = Float32Array.from(xs.flatMap((x) => [x, 0, 1.5]));
    const size = { heightMm: 1.5, widthMm: 83, depthMm: 3 };
    return potView(lookOf(null, { positions, kinds: Uint8Array.from(kinds), beadWidthMm: 3, layerHeightMm: 1.5, warnings: [], size }), 'top');
  };
  const whole = across([-40, 0, 40], [0, 1, 1]);
  const clay = ({ data }) => data.filter((v) => v !== PAPER && v !== GRID && v !== INK).length;
  // A quarter of the way is a move without clay.
  const share = clay(across([-40, -10, 10, 40], [0, 1, 0, 1])) / clay(whole);
  assert.ok(Math.abs(share - 0.75) < 0.01, String(share));
  assert.deepEqual(across([-40, 0, 0, 40], [0, 1, 1, 1]).data, whole.data);
});

test('a picture passes points over until its budget holds, never the ends of a bead', () => {
  // A wall of 1,000 points a pixel apart on a base of 3,000: room for the whole wall, not for the base beside it.
  const n = 4000, budget = 1500;
  const kinds = new Uint8Array(n).fill(KIND.base, 0, 3000).fill(KIND.outer, 3000);
  kinds[1000] = KIND.none;
  const { keep, stack } = keepMaskAlong({ positions: new Float32Array(3 * n), kinds, layerStarts: [0, 3000, n] }, 1, budget, (i, out) => { out[0] = i; out[1] = 0; });
  assert.equal(stack, 1);
  const drawn = keep.reduce((sum, k) => sum + (k === 1), 0);
  assert.ok(drawn <= budget && drawn > budget / 4, `${drawn} points`);
  assert.deepEqual([keep[0], keep[999], keep[1000], keep[n - 1]], [1, 1, 1, 1]);
  assert.ok(!keep.includes(0));
});

test('the tiny font draws every glyph it has, and a character it lacks as a space', () => {
  for (const [ch, rows] of Object.entries(GLYPHS)) {
    assert.equal(rows.length, 8, ch);
    for (const bits of rows) assert.ok(bits < 1 << GLYPH_WIDTH, ch);
  }
  assert.equal(glyphOf('€'), GLYPHS[' ']);
  assert.equal(glyphOf('−'), GLYPHS['-']);
  const img = newRgb(40, 20, 255);
  drawText(img, 1, 1, '170', [0, 0, 0]);
  assert.equal(textWidth('170'), 17);
  assert.ok(img.data.some((v) => v === 0));
});

test('a drawing view shows every cell', () => {
  const recipe = library.layerPatterns.find((x) => x.id === 'lib:knit@1').recipe;
  const g = drawingView(recipe, { cell: 16, repeat: 2 });
  const grid = gridOf(recipe);
  assert.equal(g.width, Math.min(PICTURE_SIDE, grid.columns * 16 * 2));
  assert.ok(g.data.some((v) => v === 158));
});
test('a drawing view puts each tone in its cell, with grid lines and a repeated tile', () => {
  const recipe = recipeOf({ columns: 3, rows: 2, cells: Int8Array.from([1, 0, -1, -1, 1, 0]) });
  const g = drawingView(recipe, { cell: 8, repeat: 2 });
  assert.equal(g.width, 48);
  assert.equal(g.height, 32);
  const at = (c, r) => g.data[(r * 8 + 4) * g.width + c * 8 + 4];
  // The top row of the picture is the grid's top row, its row 1.
  const tones = [158, 252, 212, 252, 212, 158];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    assert.equal(at(c, r), tones[r * 3 + c]);
    assert.equal(at(c + 3, r), at(c, r));
    assert.equal(at(c, r + 2), at(c, r));
  }
  assert.equal(g.data[4 * g.width + 8], 128);
  assert.equal(g.data[8 * g.width + 4], 128);
});
test('a drawing view shows the drawing as it was written: top row at the top, in the app\'s tones (D127)', () => {
  // An AI writes rows top row first; Vasecreator keeps them bottom row first.
  const { recipe } = readRecipe({ kind: 'bitmap', rows: ['+00+', '00++', '0++0', '++00'] });
  const g = drawingView(recipe, { cell: 8, repeat: 2 });
  const at = (c, r) => g.data[(r * 8 + 4) * g.width + c * 8 + 4];
  const row = (r) => [0, 1, 2, 3].map((c) => at(c, r));
  const plus = at(0, 0);
  const zero = at(1, 0);
  assert.deepEqual(row(0), [plus, zero, zero, plus], 'the top row reads + 0 0 +');
  assert.deepEqual(row(1), [zero, zero, plus, plus], 'the second row reads 0 0 + +');
  assert.deepEqual(row(3), [plus, plus, zero, zero], 'the fourth row reads + + 0 0');
  assert.deepEqual(row(4), row(0), 'the tile below starts again with the top row');
  // Out light, In dark, as the app's editor and swatches and the wall picture show them.
  const three = drawingView(readRecipe({ kind: 'bitmap', rows: ['+0-'] }).recipe, { cell: 8, repeat: 1 });
  const [out, flat, inward] = [0, 1, 2].map((c) => three.data[4 * three.width + c * 8 + 4]);
  assert.equal(out, plus);
  assert.equal(flat, zero);
  assert.ok(out > flat && flat > inward, `+ ${out}, 0 ${flat}, - ${inward}`);
  const line = g.data[4 * g.width + 8];
  assert.equal(g.data[8 * g.width + 4], line, 'the lines between rows and between columns are one tone');
  assert.ok(![out, flat, inward].includes(line), `the lines (${line}) differ from the cells`);
});
test('a very wide tile still shows its drawing', () => {
  const cols = 300;
  const cells = new Int8Array(cols * 2).map((_, i) => (i % 2 ? 1 : -1));
  const g = drawingView(recipeOf({ columns: cols, rows: 2, cells }), { cell: 16, repeat: 2 });
  assert.equal(g.width, PICTURE_SIDE);
  assert.ok(g.data.some((v) => v === 252));
  assert.ok(g.data.some((v) => v === 158));
});
