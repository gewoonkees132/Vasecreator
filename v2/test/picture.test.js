import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PICTURE_SIDE, drawingView, sideView } from '../core/picture.js';
import { computePreview } from '../core/engine.js';
import { defaultDesign, normaliseDesign, setWidth, widestRadius } from '../core/design.js';
import { newPattern } from '../core/layer-pattern.js';
import { gridOf, recipeOf } from '../core/bitmap.js';
import { library, presets } from './support/fixtures.js';

const preview = (d) => computePreview(d, { library });
const dark = (g) => g.data.reduce((n, v) => n + (v < 100), 0);
const widthAtRow = (g, y) => { let a = -1, b = -1; for (let x = 0; x < g.width; x++) if (g.data[y * g.width + x] < 255) { if (a < 0) a = x; b = x; } return b - a; };

test('a side view is a bounded gray image, the same bytes every time', () => {
  const p = preview(presets[0]);
  const g = sideView(p);
  assert.equal(g.width, PICTURE_SIDE);
  assert.ok(g.height >= 120 && g.height <= PICTURE_SIDE);
  assert.equal(g.data.length, g.width * g.height);
  assert.deepEqual(sideView(p).data, g.data);
});
test('a wider pot is wider in the picture, a Pattern adds dots', () => {
  const d = normaliseDesign(presets[0]);
  const w = structuredClone(d); setWidth(w, 2 * widestRadius(d) * 1.5);
  const mid = (g) => widthAtRow(g, Math.floor(g.height / 2));
  assert.ok(mid(sideView(preview(w))) > mid(sideView(preview(d))));
  const k = structuredClone(d); k.pattern = newPattern(d, 'lib:knit@1');
  assert.notDeepEqual(sideView(preview(normaliseDesign(k))).data, sideView(preview(d)).data);
});
test('the heaviest pot of slice 0 still draws quickly', () => {
  const d = defaultDesign();
  Object.assign(d.form, { height: 1000, profile: { interp: 'linear', tension: 0.5, cornerMm: 0, knots: [{ z: 0, r: 50 }, { z: 1000, r: 50 }] } });
  Object.assign(d.layers, { beadWidthMm: 0.5, layerHeightMm: 0.2 }); d.finish.wallSpacingMm = 0.45;
  const p = preview(d);
  const t = performance.now();
  const g = sideView(p);
  assert.ok(performance.now() - t < 1000);
  assert.ok(dark(g) > 0);
});
test('a drawing view shows every cell', () => {
  const recipe = library.layerPatterns.find((x) => x.id === 'lib:knit@1').recipe;
  const g = drawingView(recipe, { cell: 16, repeat: 2 });
  const grid = gridOf(recipe);
  assert.equal(g.width, Math.min(PICTURE_SIDE, grid.columns * 16 * 2));
  assert.ok(dark(g) > 0);
});
test('a drawing view puts each tone in its cell, with grid lines and a repeated tile', () => {
  const recipe = recipeOf({ columns: 3, rows: 2, cells: Int8Array.from([1, 0, -1, -1, 1, 0]) });
  const g = drawingView(recipe, { cell: 8, repeat: 2 });
  assert.equal(g.width, 48);
  assert.equal(g.height, 32);
  const at = (c, r) => g.data[(r * 8 + 4) * g.width + c * 8 + 4];
  const tones = [40, 200, 120, 120, 40, 200];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    assert.equal(at(c, r), tones[r * 3 + c]);
    assert.equal(at(c + 3, r), at(c, r));
    assert.equal(at(c, r + 2), at(c, r));
  }
  assert.equal(g.data[4 * g.width + 8], 255);
  assert.equal(g.data[8 * g.width + 4], 255);
});
test('a very wide tile still shows its drawing', () => {
  const cols = 300;
  const cells = new Int8Array(cols * 2).map((_, i) => (i % 2 ? 1 : -1));
  const g = drawingView(recipeOf({ columns: cols, rows: 2, cells }), { cell: 16, repeat: 2 });
  assert.equal(g.width, PICTURE_SIDE);
  assert.ok(dark(g) > 0);
  assert.ok(g.data.some((v) => v === 120));
});
test('an empty or flat pot still gets a valid picture', () => {
  const ok = (g, side = PICTURE_SIDE) => {
    assert.equal(g.width, side);
    assert.ok(Number.isInteger(g.height) && g.height >= 120 && g.height <= side);
    assert.equal(g.data.length, g.width * g.height);
  };
  const empty = { positions: new Float32Array(0), kinds: new Uint8Array(0), bounds: { min: [0, 0, 0], max: [0, 0, 0] }, beadWidthMm: 3, layerHeightMm: 1.5 };
  ok(sideView(empty));
  ok(sideView({ ...empty, bounds: { min: [Infinity, NaN, -Infinity], max: [-Infinity, NaN, NaN] }, beadWidthMm: NaN, layerHeightMm: NaN }));
  ok(sideView({ ...empty, bounds: undefined }));
  const one = { ...empty, positions: new Float32Array([-20, 0, 1.5, 20, 0, 1.5, 0, 20, 1.5]), kinds: new Uint8Array([1, 1, 1]), bounds: { min: [-20, 0, 1.5], max: [20, 20, 1.5] } };
  ok(sideView(one));
  assert.ok(dark(sideView(one)) > 0);
  ok(sideView(one, { side: 200 }), 200);
  const flat = preview(normaliseDesign({ ...presets[0], form: { ...presets[0].form, height: 10, profile: { interp: 'linear', tension: 0.5, cornerMm: 0, knots: [{ z: 0, r: 100 }, { z: 10, r: 100 }] } } }));
  ok(sideView(flat));
});
