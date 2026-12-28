import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computePreview, computePrint, emitGcode } from '../core/engine.js';
import { defaultDesign } from '../core/design.js';
import { cylinder, library, presets, spiralEnds } from './support/fixtures.js';

test('computePreview returns the PreviewResult contract', () => {
  const r = computePreview(defaultDesign(), { library });
  assert.ok(r.positions instanceof Float32Array);
  assert.ok(r.kinds instanceof Uint8Array);
  assert.ok(r.issues instanceof Uint8Array);
  assert.ok(r.profileLine instanceof Float32Array);
  assert.ok(r.seamLine instanceof Float32Array);
  assert.equal(r.positions.length, 3 * r.pointCount);
  assert.equal(r.kinds.length, r.pointCount);
  assert.equal(r.issues.length, r.pointCount);
  // Each bead's height: with Planar, the standard (D129), a full layer but
  // over the first wall layer's ramp, where it grows from nothing. With
  // Spiral ends (D113) a full layer on the body, less on the growing and the
  // thinning bead, and on the laps that catch up with the ramp and under the
  // rim as high as the gap under them, about 1 + 1/6 layers (CLIMB_LAYERS is
  // six; 5.84 mm here).
  assert.ok(r.heights instanceof Float32Array);
  assert.equal(r.heights.length, r.pointCount);
  assert.ok(r.heights.every((v, p) => (r.kinds[p] === 0 ? v === 0 : v > 0 && v <= 5 + 1e-5)));
  assert.ok(r.heights.some((v) => v > 0 && v < 2.5), 'the first wall layer\'s ramp is thinner than a layer');
  const spiral = computePreview(spiralEnds(defaultDesign()), { library });
  assert.ok(spiral.heights.every((v, p) => (spiral.kinds[p] === 0 ? v === 0 : v > 0 && v <= 6 + 1e-5)));
  assert.ok(spiral.heights.some((v) => v > 0 && v < 2.5), 'the growing and the thinning bead are thinner than a layer');
  assert.ok(spiral.heights.some((v) => v > 5.75), 'the catch-up laps lay more than a layer');
  // The standard layer (D62): 170 mm in 34 layers of 5 mm, and no base (#13).
  assert.equal(r.seamLine.length, 3 * 34);
  // Each layer's first point, and the point count after the last.
  assert.ok(r.layerStarts instanceof Uint32Array);
  assert.equal(r.layerStarts.length, 34 + 1);
  assert.equal(r.layerStarts[0], 0);
  assert.equal(r.layerStarts[34], r.pointCount);
  assert.equal(r.beadWidthMm, 8);
  assert.equal(r.layerHeightMm, 5);
  assert.ok(Array.isArray(r.warnings));
  assert.equal(r.size.heightMm, 170);
  assert.ok(Math.abs(r.size.widthMm - (r.bounds.max[0] - r.bounds.min[0] + 8)) < 1e-9);
  assert.ok(r.size.widthMm > 2 * 62 && r.size.widthMm < 2 * 66 + 8);
  assert.ok(r.kinds.every((k) => k <= 3), 'one wall in the design view');
  // Every array has its own buffer, so all can be transferred.
  const arrays = [r.positions, r.kinds, r.issues, r.heights, r.layerStarts, r.profileLine, r.seamLine];
  const buffers = arrays.map((a) => a.buffer);
  assert.equal(new Set(buffers).size, 7);
  assert.ok(buffers.every((b, i) => b.byteLength === arrays[i].byteLength));
});

test('computePrint adds the final walls and the checks', () => {
  const d = defaultDesign();
  d.finish.walls = 2;
  const r = computePrint(d, { library });
  assert.ok(r.kinds.includes(2) && r.kinds.includes(4));
  assert.ok(Array.isArray(r.checks) && r.checks.length > 0);
  assert.equal(r.canExport, true);
  assert.ok(r.pointCount > computePreview(d, { library }).pointCount * 1.8);
});

test('an unknown pattern prints plain and says so', () => {
  const d = defaultDesign();
  d.pattern = { drawing: 'lib:gone@1' };
  const r = computePreview(d, { library });
  assert.ok(r.warnings.some((w) => w.id === 'missingPattern'));
});

test('the live preview is fast', () => {
  const design = presets[0];
  for (let i = 0; i < 5; i++) computePreview(design, { library });
  const times = [];
  let points = 0;
  for (let i = 0; i < 10; i++) {
    const start = performance.now();
    const r = computePreview(design, { library });
    times.push(performance.now() - start);
    points = r.pointCount;
  }
  times.sort((a, b) => a - b);
  const median = times[5];
  const t0 = performance.now();
  const text = emitGcode(design, null, undefined, { library }).join('');
  const gcodeMs = performance.now() - t0;
  console.log(`# preview ${median.toFixed(1)} ms for ${points} points; G-code ${gcodeMs.toFixed(0)} ms, ${(text.length / 1e6).toFixed(2)} MB`);
  assert.ok(median < 250, `preview took ${median} ms`);
});

test('a burst of different designs all compute', () => {
  for (const d of [...presets, cylinder({ baseLayers: 0 }), cylinder({ walls: 2 })]) {
    const r = computePreview(d, { library });
    assert.ok(r.pointCount > 0);
  }
});
