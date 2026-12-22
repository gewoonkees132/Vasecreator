// A Morph of your own (D116, issue #21): a bitmap of levels 0–9 in the
// design's assets, written as rows, top row first, that reshapes the whole
// pot before the Pattern. The expected pushes here are worked out by hand,
// or read with `expectedPush` below, which follows D116's words and not the
// code: the average of the levels lies on the outline, the level furthest
// from it moves Strength × Blend and the others in proportion; a level holds
// at its cell's middle and the push runs straight between middles; round the
// pot it wraps (the last column meets the first), up it stops at the top and
// bottom rows' middles. Column 0 starts at angle 0, row 0 is the rim.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normaliseDesign } from '../core/design.js';
import { correctionText, normaliseDesignReport } from '../core/corrections.js';
import { applyPatch } from '../core/patch.js';
import { computePreview } from '../core/engine.js';
import { buildToolpath, createWallModel } from '../core/toolpath.js';
import { linkJson } from '../core/link.js';
import { packDesign, unpackDesign } from '../store/link.js';
import { designFileText, takeFileImages } from '../ui/design-file.js';
import { applyFields, cleanFields, fieldsBetween } from '../core/wire.js';
import { changedParts, describeChange } from '../core/changes.js';
import { partOf } from '../core/fields.js';
import { cylinder, library, presets } from './support/fixtures.js';

const TAU = 2 * Math.PI;

function expectedPush(rows, strength, blend, u, v) {
  const R = rows.length;
  const W = rows[0].length;
  const digits = rows.map((row) => [...row].map(Number));
  const all = digits.flat();
  const average = all.reduce((a, b) => a + b, 0) / all.length;
  const spread = Math.max(...all.map((x) => Math.abs(x - average)));
  if (spread === 0) return 0;
  const value = (r, c) => (digits[r][((c % W) + W) % W] - average) / spread;
  const x = (u - Math.floor(u)) * W - 0.5;
  const c = Math.floor(x);
  const tx = x - c;
  const y = Math.min(Math.max((1 - Math.min(Math.max(v, 0), 1)) * R - 0.5, 0), R - 1);
  const r0 = Math.floor(y);
  const r1 = Math.min(r0 + 1, R - 1);
  const ty = y - r0;
  const top = value(r0, c) * (1 - tx) + value(r0, c + 1) * tx;
  const bottom = value(r1, c) * (1 - tx) + value(r1, c + 1) * tx;
  return strength * blend * (top * (1 - ty) + bottom * ty);
}

/** A height fraction mirrored at the foot (0) and the rim (1), as Softness reads the map past them. */
function mirrored(v) {
  const p = v - 2 * Math.floor(v / 2);
  return p > 1 ? 2 - p : p;
}

/** A design with a map of your own: `rows` top row first, the Morph's numbers in `morph`. */
function withMap(d, rows, morph = {}, id = 'map:mine') {
  d.assets = { ...(d.assets ?? {}), [id]: { kind: 'levels', name: 'Mine', rows } };
  d.form.morph = { map: id, softnessMm: 0, strengthMm: 10, repeats: 1, blend: 1, ...morph };
  return d;
}

// A band of 9s over a band of 0s, 16 levels round and 8 up: the brief's example.
const BAND = ['5555555555555555', '9999999999999999', '9999999999999999', '5555555555555555',
  '5555555555555555', '0000000000000000', '0000000000000000', '5555555555555555'];

const radiusOf = (path, k) => Math.hypot(path[3 * k], path[3 * k + 1]);
const turnOf = (path, k) => {
  const a = Math.atan2(path[3 * k + 1], path[3 * k]) / TAU;
  return a - Math.floor(a);
};

test('a map of your own pushes both ways round its own average, the furthest level by Strength (D116)', () => {
  // Two rows: 9 at the rim, 0 at the foot; their average 4.5 lies on the outline.
  const d = normaliseDesign(withMap(cylinder({ height: 120, radius: 40, baseLayers: 0 }), ['9999', '0000']));
  assert.equal(d.form.morph.map, 'map:mine');
  assert.deepEqual(d.assets['map:mine'], { kind: 'levels', name: 'Mine', rows: ['9999', '0000'] }, 'kept as written, top row first');
  const m = createWallModel(d, library);
  // The levels are kept as 32-bit floats, as an image map's values are: a millionth of a mm.
  const close = (a, b) => Math.abs(a - b) < 1e-6;
  // Worked by hand: the top row's middle is 3/4 up, the bottom row's 1/4; above and below them the push holds.
  for (const [z, push] of [[120, 10], [110, 10], [90, 10], [75, 5], [60, 0], [45, -5], [30, -10], [10, -10], [0, -10]]) {
    for (const u of [0, 0.3, 0.77]) assert.ok(close(m.morphAt(z, u), push), `z ${z}, u ${u}: ${m.morphAt(z, u)} ≠ ${push}`);
  }
  // One row round: 9 then three 0s. The average is 2.25 and the 9 lies furthest from it, 6.75 away:
  // the 9 pushes out by Strength (10 mm), each 0 in by 2.25 / 6.75 of it.
  const round = normaliseDesign(withMap(cylinder({ height: 120, radius: 40, baseLayers: 0 }), ['9000'], { blend: 0.5 }));
  const r = createWallModel(round, library);
  // Blend 0.5 halves it. Column 0 is u 0 to 0.25, so its middle is u 0.125, at 45°.
  for (const [u, push] of [[0.125, 5], [0.375, -5 / 3], [0.625, -5 / 3], [0.875, -5 / 3], [0.25, 5 / 3], [0, 5 / 3], [0.0625, 10 / 3]]) {
    assert.ok(close(r.morphAt(60, u), push), `u ${u}: ${r.morphAt(60, u)} ≠ ${push}`);
  }
  // A map of your own goes once round: repeats is 1 whatever was asked.
  assert.equal(normaliseDesign(withMap(defaultDesign(), ['90'], { repeats: 4 })).form.morph.repeats, 1);
});

test('every point of the print lies where D116 puts the map, whatever the seam (D116)', () => {
  const rows = ['90000009', '00990000', '00000550'];
  for (const seam of [{ position: 'fixed', angleDeg: 0 }, { position: 'fixed', angleDeg: 137 }, { position: 'hidden', angleDeg: 0 }]) {
    const d = withMap(cylinder({ height: 45, radius: 40, baseLayers: 0 }), rows, { strengthMm: 6 });
    d.layers.seam = { rampPoints: 4, ...seam };
    const tp = buildToolpath(normaliseDesign(d), library);
    let worst = 0;
    let moved = 0;
    for (let k = 0; k < tp.pointCount; k++) {
      if (tp.kinds[k] !== 1) continue;
      const want = 40 + expectedPush(rows, 6, 1, turnOf(tp.path, k), tp.path[3 * k + 2] / 45);
      worst = Math.max(worst, Math.abs(radiusOf(tp.path, k) - want));
      moved = Math.max(moved, Math.abs(radiusOf(tp.path, k) - 40));
    }
    assert.ok(moved > 5, `${JSON.stringify(seam)}: the map moves the wall (${moved} mm at most)`);
    assert.ok(worst < 1e-6, `${JSON.stringify(seam)}: ${worst} mm off where D116 puts it`);
  }
  // With a twist the map turns with the pot: it rides on the outline, as the built-in maps do.
  const twisted = withMap(cylinder({ height: 45, radius: 40, baseLayers: 0 }), rows, { strengthMm: 6 });
  twisted.form.twist = { degrees: 90 };
  const m = createWallModel(normaliseDesign(twisted), library);
  const p = m.centrePoint(0.0625, 45);
  assert.ok(Math.abs(Math.hypot(p.x, p.y) - (40 + expectedPush(rows, 6, 1, 0.0625, 1))) < 1e-9);
  assert.ok(Math.abs(Math.atan2(p.y, p.x) - (0.0625 * TAU + TAU / 4)) < 1e-9, 'turned a quarter at the rim');
});

test('a map of one level is kept and leaves the pot as it was (D116)', () => {
  const plain = normaliseDesign(presets[0]);
  const none = computePreview(plain, { library });
  const noneTp = buildToolpath(plain, library);
  for (const digit of ['0', '5', '9']) {
    const rows = Array.from({ length: 8 }, () => digit.repeat(16));
    const d = normaliseDesign(withMap(structuredClone(presets[0]), rows, { strengthMm: 20, softnessMm: 24 }));
    assert.equal(d.form.morph?.map, 'map:mine', `all ${digit}s: the Morph is kept`);
    assert.deepEqual(d.assets['map:mine'].rows, rows);
    assert.deepEqual(computePreview(d, { library }).positions, none.positions, `all ${digit}s`);
    assert.deepEqual(buildToolpath(d, library).path, noneTp.path, `all ${digit}s`);
  }
  // One level off anywhere, and it does push.
  const rows = Array.from({ length: 8 }, () => '5'.repeat(16));
  rows[3] = `6${'5'.repeat(15)}`;
  const bump = normaliseDesign(withMap(structuredClone(presets[0]), rows, { strengthMm: 20 }));
  assert.notDeepEqual(computePreview(bump, { library }).positions, none.positions);
});

test('a map of your own meets itself round the pot with no step (D116)', () => {
  // The first column is 0 and the last 9: round the pot the 9s meet the 0s at angle 0, the seam
  // here, as they meet in the middle at 180°. Both edges should look alike.
  const rows = ['00009999'];
  for (const softnessMm of [0, 24]) {
    const d = normaliseDesign(withMap(cylinder({ height: 60, radius: 40, baseLayers: 0 }), rows, { strengthMm: 6, softnessMm }));
    assert.equal(d.layers.seam.position, 'fixed');
    assert.equal(d.layers.seam.angleDeg, 0);
    const m = createWallModel(d, library);
    // The push where the last column ends equals the push where the first one starts.
    for (const z of [5, 30, 59]) assert.ok(Math.abs(m.morphAt(z, 1 - 1e-12) - m.morphAt(z, 0)) < 1e-9, `z ${z}`);
    // In the middle of the run of 9s it pushes out, in the middle of the 0s in.
    assert.ok(m.morphAt(30, 0.75) > 5 && m.morphAt(30, 0.25) < -5, `${m.morphAt(30, 0.75)}, ${m.morphAt(30, 0.25)}`);
    const tp = buildToolpath(d, library);
    // On the wall's body: the steps in radius from one point to the next, by where they lie round the pot.
    const from = tp.layerStarts[10];
    const to = tp.layerStarts[30];
    let atSeam = 0;
    let atMiddle = 0;
    let crossings = 0;
    for (let k = from; k < to; k++) {
      const step = Math.abs(radiusOf(tp.path, k + 1) - radiusOf(tp.path, k));
      const a = turnOf(tp.path, k);
      const b = turnOf(tp.path, k + 1);
      const mid = Math.abs(b - a) > 0.5 ? 0 : (a + b) / 2;
      if (Math.abs(b - a) > 0.5) crossings++;
      if (mid < 1 / 8 || mid > 7 / 8) atSeam = Math.max(atSeam, step);
      else if (Math.abs(mid - 0.5) < 1 / 8) atMiddle = Math.max(atMiddle, step);
    }
    assert.ok(crossings >= 19, `the path crosses angle 0 once a layer (${crossings})`);
    assert.ok(atMiddle > 0.1, `softness ${softnessMm}: the 0s meet the 9s in the middle (${atMiddle} mm a step)`);
    assert.ok(atSeam <= atMiddle * 1.05 + 1e-9, `softness ${softnessMm}: ${atSeam} mm a step at the seam against ${atMiddle} in the middle`);
  }
});

// Review round 1: Softness did nothing on a small map up to 30 mm and then jumped, because the blur
// ran on the map's own few cells, σ held to quarter cells. D116: Softness is its blur, in mm.
test('Softness blurs a map of your own a little at a little, and more as it grows (D116)', () => {
  // The guide's example, four lobes round the middle, on the Classic vase.
  const rows = ['55555555', '90909090', '90909090', '55555555'];
  const at = (softnessMm) => createWallModel(normaliseDesign(withMap(structuredClone(presets[0]), rows, { strengthMm: 4, softnessMm })), library);
  const sharp = at(0);
  let last = 0;
  for (const softnessMm of [1, 5, 10, 20, 30]) {
    const m = at(softnessMm);
    let most = 0;
    for (let z = 0; z <= 170; z += 2) {
      for (let k = 0; k < 256; k++) most = Math.max(most, Math.abs(m.morphAt(z, k / 256) - sharp.morphAt(z, k / 256)));
    }
    assert.ok(most > last + 0.02, `softness ${softnessMm} mm: the wall moves ${most} mm from its sharp form (${last} before)`);
    last = most;
  }
});

/**
 * The sharp push (expectedPush) of a map on a cylinder `radius` round and `height` high, averaged with
 * Gaussian weights of σ round the pot (it wraps) and up it (mirrored at the foot and the rim, review
 * round 2), summed in steps of σ / 8 out to 5σ: worked apart from the code.
 */
function gaussianPush(rows, strength, sigma, radius, height) {
  const round = 2 * Math.PI * radius;
  return (u, z) => {
    let sum = 0;
    let total = 0;
    for (let i = -40; i <= 40; i++) {
      for (let j = -40; j <= 40; j++) {
        const dx = (i * sigma) / 8;
        const dz = (j * sigma) / 8;
        const w = Math.exp(-(dx * dx + dz * dz) / (2 * sigma * sigma));
        sum += w * expectedPush(rows, strength, 1, u + dx / round, mirrored((z + dz) / height));
        total += w;
      }
    }
    return sum / total;
  };
}

test('Softness is a Gaussian blur of the map in mm, round the widest layer and up the height (D116)', () => {
  // A cylinder 40 mm in radius, 120 mm high: its round is 2π × 40 = 251.33 mm.
  const rows = ['09900000', '00099000', '90000099'];
  const softnessMm = 16;
  const m = createWallModel(normaliseDesign(withMap(cylinder({ height: 120, radius: 40, baseLayers: 0 }), rows, { strengthMm: 6, softnessMm })), library);
  const blurred = gaussianPush(rows, 6, softnessMm / 2, 40, 120);
  for (const [u, z] of [[0.1, 60], [0.3, 20], [0.55, 100], [0.9, 5], [0.02, 118], [0.99, 40]]) {
    const want = blurred(u, z);
    assert.ok(Math.abs(m.morphAt(z, u) - want) < 0.01, `u ${u}, z ${z}: ${m.morphAt(z, u)} against ${want}`);
  }
});

// Review round 2: on a map of 64 cells the table had 3 points a cell, read straight between them, which
// spread a small blur up to 0.83 mm of 10 wider than a Gaussian's. Its step is now a quarter of σ, down
// to 1024 points a side, so 0s and 9s side by side, 64 round (3.93 mm each) and 64 up (1.875 mm each),
// stay within 0.05 mm of 10 from Softness 2 mm; at 1 and 0.5 mm the 1024 points hold the step to 0.26 mm
// round, about σ, and they come within 0.08 and 0.15 mm.
test('Softness is a Gaussian blur on a map of 64 cells too (D116)', () => {
  const allowed = { 0.5: 0.15, 1: 0.08, 2: 0.05, 4: 0.05 };
  const maps = [['09'.repeat(32)], Array.from({ length: 64 }, (_, i) => String((i % 2) * 9))];
  for (const rows of maps) {
    // Each map changes one way only, so the Gaussian is a sum along that way, here in steps of σ / 32.
    const sharp = rows.length === 1 ? (u, z, d) => expectedPush(rows, 10, 1, u + d / (2 * Math.PI * 40), 0.5)
      : (u, z, d) => expectedPush(rows, 10, 1, 0, mirrored((z + d) / 120));
    for (const softnessMm of [0.5, 1, 2, 4]) {
      const sigma = softnessMm / 2;
      const m = createWallModel(normaliseDesign(withMap(cylinder({ height: 120, radius: 40, baseLayers: 0 }), rows, { strengthMm: 10, softnessMm })), library);
      let worst = 0;
      for (let k = 0; k < 24; k++) {
        // Points at cell middles, at their edges and between, round the pot and up it.
        const u = (k * 0.6180339887) % 1;
        const z = 10 + ((k * 37.3) % 100);
        let sum = 0;
        let total = 0;
        for (let i = -192; i <= 192; i++) {
          const w = Math.exp(-(i * i) / (2 * 32 * 32));
          sum += w * sharp(u, z, (i * sigma) / 32);
          total += w;
        }
        worst = Math.max(worst, Math.abs(m.morphAt(z, u) - sum / total));
      }
      assert.ok(worst < allowed[softnessMm], `${rows.length} × ${rows[0].length}, softness ${softnessMm} mm: ${worst} mm from the Gaussian`);
    }
  }
});

// Review round 2: past the rim and the foot the map was held, so a large Softness pulled its average off
// the outline (-4.66 mm at Softness 300 with rows 0, 5, ..., 5, 0). It is mirrored there now, which keeps
// the average where D116 puts it.
test('the average push of a map of your own stays on the outline at any Softness (D116)', () => {
  const maps = [['0', '5', '5', '5', '5', '5', '5', '0'], Array.from({ length: 64 }, (_, i) => String(i % 10))];
  for (const rows of maps) {
    for (const softnessMm of [0, 24, 100, 300]) {
      const m = createWallModel(normaliseDesign(withMap(structuredClone(presets[0]), rows, { strengthMm: 8, softnessMm })), library);
      // The average over the wall's height and round, by the midpoint rule.
      let sum = 0;
      for (let a = 0; a < 340; a++) for (let k = 0; k < 64; k++) sum += m.morphAt((170 * (a + 0.5)) / 340, (k + 0.5) / 64);
      const mean = sum / (340 * 64);
      assert.ok(Math.abs(mean) < 0.01, `${rows.length} rows, softness ${softnessMm} mm: the average push is ${mean} mm`);
    }
  }
});

// The audit of 2026-12-04: a Softness an AI sends as a tiny number (1e-323 mm) passed the clamp
// to 0–300, and its σ divided by the pot's width came to exactly 0, so the blur read 0 / 0: the
// toolpath had points that were not numbers and the G-code could not be made. A Softness that
// blurs by less than a nanometre reads the map as it is, round the pot and up it.
test('a Softness too small to blur reads a map of your own as it is, with every point a number (D116)', () => {
  const rows = ['09', '90'];
  const sharp = createWallModel(normaliseDesign(withMap(structuredClone(presets[0]), rows, { strengthMm: 6 })), library);
  for (const softnessMm of [1e-323, 1e-321, 1e-310, 1e-12]) {
    const d = normaliseDesign(withMap(structuredClone(presets[0]), rows, { strengthMm: 6, softnessMm }));
    const m = createWallModel(d, library);
    for (let z = 0; z <= 170; z += 10) {
      for (let k = 0; k < 32; k++) assert.equal(m.morphAt(z, k / 32), sharp.morphAt(z, k / 32), `softness ${softnessMm} mm, z ${z}, u ${k / 32}`);
    }
    const { path } = buildToolpath(d, library);
    assert.ok(path.every(Number.isFinite), `softness ${softnessMm} mm: a point of the toolpath is not a number`);
  }
  // Up a pot 3 m high only the blur up it came to 0, and the map there read flat.
  const tall = (softnessMm) => createWallModel(normaliseDesign(withMap(cylinder({ height: 3000, radius: 20, baseLayers: 0 }), ['9999', '0000'], { softnessMm })), library);
  const tallSharp = tall(0);
  const tallTiny = tall(1e-321);
  for (const z of [750, 1500, 2250]) assert.equal(tallTiny.morphAt(z, 0.3), tallSharp.morphAt(z, 0.3), `z ${z}`);
  assert.ok(Math.abs(tallSharp.morphAt(750, 0.3) + 10) < 1e-9 && Math.abs(tallSharp.morphAt(2250, 0.3) - 10) < 1e-9);
});

test('a map of your own keeps its form when the layer height changes, and is kept as written (D116)', () => {
  const at5 = normaliseDesign(withMap(structuredClone(presets[0]), BAND, { strengthMm: 8, softnessMm: 24 }, 'map:band'));
  assert.equal(at5.layers.layerHeightMm, 5);
  const { design: at25, corrections } = applyPatch(at5, { layers: { layerHeightMm: 2.5 } });
  assert.deepEqual(corrections, []);
  assert.deepEqual(at25.assets['map:band'], at5.assets['map:band'], 'the stored map is unchanged');
  assert.deepEqual(at25.assets['map:band'].rows, BAND);
  assert.equal(at25.form.morph.map, 'map:band');
  const m5 = createWallModel(at5, library);
  const plain = createWallModel(normaliseDesign(presets[0]), library);
  // The band pushes out at the middle of its first row of 9s, 1.5 rows under the rim. Worked by hand:
  // the average is 38 / 8 = 4.75 and the 0s lie furthest from it, so a 9 is (9 - 4.75) / 4.75 = 0.8947
  // and a 5 is 0.0526. Softness 24 mm is a Gaussian blur of sigma 12 mm, 12 × 8 / 170 = 0.5647 rows,
  // of the straight runs between the rows' middles (review round 1). With a = sigma × phi(0) = 0.2253,
  // b = 0.00867 and c = 0.00003 (a ramp's blur 1 and 2 rows before it starts), the row of 9s keeps
  // 1 - 2a + 2b = 0.5668 of itself, takes a - 2b + c = 0.2080 from the 9s under it, a - b = 0.2166
  // from the 5s over it and their mirror image past the rim, and b - 2c = 0.0086 from the 5s two under it:
  // 0.8947 × (0.5668 + 0.2080) + 0.0526 × (0.2166 + 0.0086) = 0.7050 of 8 mm. (It was 6.437 mm when
  // the blur ran on the map's own cells, sigma held to 0.5 rows.)
  const z9 = 170 * (1 - 1.5 / 8);
  const push = m5.centrePoint(0.3, z9).radius - plain.centrePoint(0.3, z9).radius;
  assert.ok(Math.abs(push - 5.640) < 0.01, `the 9s push out ${push} mm`);
  // Every outer wall point at 2.5 mm lies on the form the 5 mm pot has at its height and angle.
  const tp = buildToolpath(at25, library);
  let worst = 0;
  let count = 0;
  for (let k = 0; k < tp.pointCount; k++) {
    if (tp.kinds[k] !== 1) continue;
    const z = tp.path[3 * k + 2];
    worst = Math.max(worst, Math.abs(radiusOf(tp.path, k) - m5.centrePoint(turnOf(tp.path, k), z).radius));
    count++;
  }
  assert.ok(count > 4000, String(count));
  assert.ok(worst < 1e-6, `${worst} mm`);
});

test('a refused map says why, and the Morph with it (D116)', () => {
  const reason = (key, entry) => normaliseDesignReport({ assets: { [key]: entry } }).corrections.find((c) => c.path === `assets.${key}`)?.reason;
  const map = (rows) => ({ kind: 'levels', name: 'M', rows });
  assert.equal(reason('map:a', map(['0123', '012'])), 'row 1 has 4 levels, row 2 has 3: every row needs the same number');
  assert.equal(reason('map:a', map(['0123', '0123', '012', '0123'])), 'row 3 has 3 levels, the others have 4');
  assert.equal(reason('map:a', map(['0123', '01x3'])), 'only digits 0 to 9 are levels: row 2 has "x"');
  assert.equal(reason('map:a', map(['01-3'])), 'only digits 0 to 9 are levels: row 1 has "-"');
  assert.equal(reason('map:a', map(['0'.repeat(65)])), 'at most 64 levels a side: the rows have 65 levels');
  assert.equal(reason('map:a', map(Array.from({ length: 65 }, () => '05'))), 'at most 64 levels a side: rows has 65 rows');
  assert.equal(reason('map:a', map([])), 'rows is an empty list: write one string of digits per row, top row first');
  assert.equal(reason('map:a', map('0123')), 'rows is a list of strings of digits 0 to 9, top row first');
  assert.equal(reason('map:a', map(['01', 23])), 'row 2 is not a string of digits 0 to 9');
  assert.equal(reason('map:a', map(['', ''])), 'the rows are empty strings: write one digit per level');
  assert.equal(reason('waves', map(['09'])), 'a map of your own goes under an id that starts with "map:"');
  assert.equal(reason('map:a', { kind: 'recipe', recipe: { kind: 'bitmap', rows: ['+-'] } }), 'a drawing of your own goes under an id that starts with "user:"');
  assert.equal(reason('map:a', { kind: 'bitmap', rows: ['09'] }), 'a map of your own is { "kind": "levels", "name": …, "rows": [...] }');
  // Review round 2: something not an object under a map: id is told a map's shape, not a drawing's.
  for (const entry of [null, 'x', 5, ['09']]) {
    assert.equal(reason('map:a', entry), 'an entry of assets is an object: { "kind": "levels", "name": …, "rows": [...] }', JSON.stringify(entry));
  }
  assert.equal(reason('user:a', null), 'an entry of assets is an object: { "kind": "recipe", "name": …, "recipe": … }');
  const nothing = applyPatch(normaliseDesign(presets[0]), { assets: { 'map:x': null }, form: { morph: { map: 'map:x' } } });
  assert.deepEqual(nothing.corrections.map((c) => [c.path, c.reason]).sort(), [
    ['assets.map:x', 'an entry of assets is an object: { "kind": "levels", "name": …, "rows": [...] }'],
    ['form.morph', 'its map was refused, so the Morph went with it; the correction for Drawings, maps and images says why'],
  ]);
  // 64 × 64 is the most, and is kept.
  const big = Array.from({ length: 64 }, (_, r) => Array.from({ length: 64 }, (_, c) => String((r + c) % 10)).join(''));
  assert.deepEqual(normaliseDesignReport({ assets: { 'map:big': map(big) }, form: { morph: { map: 'map:big' } } }).corrections, []);
  // A Morph whose map is refused goes too, and points to the map's own correction (review round 1).
  const both = normaliseDesignReport({ assets: { 'map:a': map(['09', '9']) }, form: { morph: { map: 'map:a', strengthMm: 5 } } });
  assert.equal(both.design.form.morph, null);
  assert.deepEqual(both.corrections.map(correctionText), [
    'Asked Drawings, maps and images map:a {"kind":"levels","name":"M","rows":["09","9"]}, made nothing: row 1 has 2 levels, row 2 has 1: every row needs the same number',
    'Asked Morph {"map":"map:a","strengthMm":5}, made nothing: its map was refused, so the Morph went with it; the correction for Drawings, maps and images says why',
  ]);
  // Rows that only look like digits are refused the same way (the reviewer's: spaces, Arabic-Indic and full-width digits).
  for (const rows of [['  09'], ['0\u0663'], ['\uff109']]) {
    const report = normaliseDesignReport({ assets: { 'map:a': map(rows) }, form: { morph: { map: 'map:a' } } });
    assert.equal(report.corrections.find((c) => c.path === 'form.morph')?.reason, 'its map was refused, so the Morph went with it; the correction for Drawings, maps and images says why', rows[0]);
  }
  // So is the 33rd entry of assets: refused for the cap, and the Morph says so.
  const full = Object.fromEntries(Array.from({ length: 32 }, (_, i) => [`map:${i}`, map(['09'])]));
  const over = normaliseDesignReport({ assets: { ...full, 'map:new': map(['90']) }, form: { morph: { map: 'map:new' } } });
  assert.deepEqual(over.corrections.map((c) => [c.path, c.reason]).sort(), [
    ['assets.map:new', 'at most 32 drawings, maps and images'],
    ['form.morph', 'its map was refused, so the Morph went with it; the correction for Drawings, maps and images says why'],
  ]);
  // A Morph naming a map that was never sent says what it needs.
  assert.deepEqual(normaliseDesignReport({ form: { morph: { map: 'map:none' } } }).corrections.map((c) => [c.path, c.reason]),
    [['form.morph', 'a map of your own needs its levels in assets under the same id']]);
  // Repeats do not apply: it goes once round.
  const once = normaliseDesignReport({ assets: { 'map:a': map(['09']) }, form: { morph: { map: 'map:a', repeats: 3 } } });
  assert.deepEqual(once.corrections.map((c) => [c.path, c.reason]), [['form.morph.repeats', 'a map of your own goes once round the pot']]);
});

// W52's code fix: the Morph's correction points to the map's, which names its id, as the AI sent it.
test('a refused map\'s correction line names its id (W52)', () => {
  const sent = { kind: 'levels', name: 'Four lobes', rows: ['55555555', '9090909'] };
  const report = normaliseDesignReport({ assets: { 'map:four-lobes': sent }, form: { morph: { map: 'map:four-lobes' } } });
  assert.deepEqual(report.corrections.map(correctionText), [
    `Asked Drawings, maps and images map:four-lobes ${JSON.stringify(sent)}, made nothing: row 1 has 8 levels, row 2 has 7: every row needs the same number`,
    'Asked Morph {"map":"map:four-lobes"}, made nothing: its map was refused, so the Morph went with it; the correction for Drawings, maps and images says why',
  ]);
  // A drawing's too; the Pattern and the Morph themselves have no id to name.
  const drawing = normaliseDesignReport({ assets: { 'user:w': { kind: 'drawing' } } });
  assert.match(correctionText(drawing.corrections[0]), /^Asked Drawings, maps and images user:w \{"kind":"drawing"\}, made nothing: /);
});

// Review round 1: a refused map sent under the id of the map in use. The Morph goes with it (the
// lead's call; a refused drawing, unlike it, leaves its Pattern naming a drawing that is gone, an older
// finding still open); the AI is told so though its change did not name form.morph, and the history
// says the Morph and its map went, not that the map was edited.
test('a refused map under the Morph\'s own id removes the Morph, says so, and is not an edit (D116)', () => {
  const d = normaliseDesign(withMap(structuredClone(presets[0]), BAND, { strengthMm: 8 }, 'map:band'));
  const bad = { kind: 'levels', name: 'Band', rows: ['0123', '012'] };
  const out = applyPatch(d, { assets: { 'map:band': bad } });
  assert.equal(out.design.form.morph, null);
  assert.equal(out.design.assets['map:band'], undefined);
  assert.deepEqual(out.corrections.map((c) => [c.path, c.reason]).sort(), [
    ['assets.map:band', 'row 1 has 4 levels, row 2 has 3: every row needs the same number'],
    ['form.morph', 'its map was refused, so the Morph went with it; the correction for Drawings, maps and images says why'],
  ]);
  // Review round 2: the map that went is told too.
  assert.deepEqual(describeChange(d, out.design), [{ part: 'shape', lines: ['Morph removed', 'Morph map removed'] }]);
  // A good map under the same id is an edit, and the Morph stays.
  const good = applyPatch(d, { assets: { 'map:band': { ...bad, rows: [...BAND].reverse() } } });
  assert.deepEqual(good.corrections, []);
  assert.deepEqual(describeChange(d, good.design), [{ part: 'shape', lines: ['Morph map edited'] }]);
  // A change that leaves the Morph be tells nothing of it.
  assert.deepEqual(applyPatch(d, { form: { height: 180 } }).corrections, []);
});

// Review round 2: a map kept beside the Morph, sent again and refused, went with applied [] and no line
// in the history. It says "Morph map removed" now, and the Morph, on its own map, stays.
test('a refused map that was kept beside the Morph is told as removed (D116)', () => {
  const d = normaliseDesign(withMap(structuredClone(presets[0]), BAND, { strengthMm: 8 }, 'map:band'));
  d.assets['map:other'] = { kind: 'levels', name: 'Other', rows: ['09'] };
  const out = applyPatch(d, { assets: { 'map:other': { kind: 'levels', name: 'Other', rows: ['0123', '012'] } } });
  assert.deepEqual(out.corrections.map((c) => [c.path, c.reason]), [['assets.map:other', 'row 1 has 4 levels, row 2 has 3: every row needs the same number']]);
  assert.equal(out.design.assets['map:other'], undefined);
  assert.deepEqual(out.design.form.morph, d.form.morph);
  assert.deepEqual(describeChange(d, out.design), [{ part: 'shape', lines: ['Morph map removed'] }]);
  // One line for any number of maps gone, as for any number edited.
  const both = structuredClone(d);
  delete both.assets['map:other'];
  delete both.assets['map:band'];
  both.form.morph = null;
  assert.deepEqual(describeChange(d, both), [{ part: 'shape', lines: ['Morph removed', 'Morph map removed'] }]);
  // A refused map that was never kept goes without a line, as before.
  assert.deepEqual(describeChange(d, applyPatch(d, { assets: { 'map:new': { kind: 'levels', name: 'New', rows: ['0123', '012'] } } }).design), []);
});

test('a strong step in a map of your own is a warning, not a crash (D116)', () => {
  // 0 straight above 9: the wall steps in by twice the strength over one row.
  const d = normaliseDesign(withMap(structuredClone(presets[0]), ['00000000', '99999999', '00000000', '99999999'], { strengthMm: 16 }));
  const ids = computePreview(d, { library }).warnings.map((w) => w.id);
  assert.ok(ids.includes('overhang'), ids.join(', '));
  // 0 beside 9 round the pot, as deep as the wall allows and more: narrow, and still a pot.
  const side = normaliseDesign(withMap(structuredClone(presets[0]), ['09090909090909090909090909090909'], { strengthMm: 60 }));
  const preview = computePreview(side, { library });
  assert.ok(preview.positions.length > 0);
  assert.ok(preview.warnings.some((w) => w.id === 'narrow'), preview.warnings.map((w) => w.id).join(', '));
});

test('a map of your own goes through a design link and a design file whole (D116)', async () => {
  const d = normaliseDesign(withMap(structuredClone(presets[0]), BAND, { strengthMm: 8 }, 'map:band'));
  // A link carries it.
  const back = normaliseDesign(await unpackDesign(await packDesign(d)));
  assert.deepEqual(back.assets, d.assets);
  assert.deepEqual(back.form.morph, d.form.morph);
  assert.equal(JSON.parse(linkJson(d)).assets['map:band'].rows[1], '9999999999999999');
  // A design file carries it.
  const json = JSON.parse(await designFileText(d));
  const opened = normaliseDesign(await takeFileImages(json));
  assert.deepEqual(opened.assets, d.assets);
  assert.deepEqual(opened.form.morph, d.form.morph);
  assert.deepEqual(computePreview(opened, { library }).positions, computePreview(d, { library }).positions);
});

test('a person\'s browser sends a map of your own to the room as a field of Shape, and takes one back (D116)', () => {
  const before = normaliseDesign(presets[0]);
  const after = normaliseDesign(withMap(structuredClone(presets[0]), BAND, { strengthMm: 8 }, 'map:band'));
  const fields = fieldsBetween(before, after);
  assert.deepEqual(fields.map((f) => f.path).sort(), ['assets.map:band', 'form.morph']);
  // The socket reads them as they are (server/sockets.js), unlike an image's pixels, which stay home.
  assert.deepEqual(cleanFields(JSON.parse(JSON.stringify(fields))), fields);
  const back = applyFields(before, fields);
  assert.deepEqual(back.assets, after.assets);
  assert.deepEqual(back.form.morph, after.form.morph);
  // It is part of Shape, so undoing Shape takes it back with the Morph.
  assert.equal(partOf('assets.map:band'), 'shape');
  assert.deepEqual(changedParts(before, after), ['shape']);
  assert.deepEqual(describeChange(before, after), [{ part: 'shape', lines: ['Morph: Mine'] }]);
  // Its levels changed under the Morph in use: one line, as a drawing's edit has.
  const edited = structuredClone(after);
  edited.assets['map:band'].rows = [...BAND].reverse();
  assert.deepEqual(describeChange(after, edited), [{ part: 'shape', lines: ['Morph map edited'] }]);
});

// The audit of 2026-12-04: a map that only came into the design, not picked, read "Morph map edited",
// with no Morph on the pot at all, and so did a second map sent beside the one picked.
test('a map of your own that comes in beside the Morph reads "Morph map added", not edited (D116)', () => {
  const plain = normaliseDesign({ ...structuredClone(presets[0]), form: { ...structuredClone(presets[0]).form, morph: null } });
  const spare = structuredClone(plain);
  spare.assets = { ...(spare.assets ?? {}), 'map:spare': { kind: 'levels', name: 'Spare', rows: ['09'] } };
  assert.deepEqual(describeChange(plain, normaliseDesign(spare)), [{ part: 'shape', lines: ['Morph map added'] }]);
  // One picked and one beside it: the Morph says its map, the other is added.
  const both = normaliseDesign(withMap(structuredClone(spare), BAND, { strengthMm: 8 }, 'map:band'));
  const before = normaliseDesign(structuredClone(plain));
  assert.deepEqual(describeChange(before, both), [{ part: 'shape', lines: ['Morph: Mine', 'Morph map added'] }]);
  // Its levels changed afterwards, not in use: edited, as before.
  const edited = structuredClone(both);
  edited.assets['map:spare'].rows = ['90'];
  assert.deepEqual(describeChange(both, edited), [{ part: 'shape', lines: ['Morph map edited'] }]);
});

// The audit of 2026-12-04 found two parts of D116 no test held: the points a layer gets for a map of
// your own (featuresAround), and the blur table's cache key up the pot (sigmaUp). Either could be
// broken with every test passing. Each test below fails with its part broken.
test('a layer has eight points for each bump of a map of your own round the pot (D116)', () => {
  // 64 columns of 0s and 9s side by side: 32 bumps round, so at least 256 points a layer.
  const rows = ['09'.repeat(32)];
  const d = normaliseDesign(withMap(structuredClone(presets[0]), rows, { strengthMm: 4 }));
  const tp = buildToolpath(d, library);
  const i = 20;
  assert.ok(tp.layerStarts[i + 1] - tp.layerStarts[i] >= 8 * 32, `layer ${i} has ${tp.layerStarts[i + 1] - tp.layerStarts[i]} points`);
});

test('Softness blurs up the pot by the pot\'s own height, also right after a pot as wide but another height (D116)', () => {
  // A cylinder 40 mm in radius, 120 then 240 mm high: round the pot the blur is the same, up it half as much.
  const rows = ['09900000', '00099000', '90000099'];
  const softnessMm = 16;
  const at = (height) => createWallModel(normaliseDesign(withMap(cylinder({ height, radius: 40, baseLayers: 0 }), rows, { strengthMm: 6, softnessMm })), library);
  at(120);
  const tall = at(240);
  const blurred = gaussianPush(rows, 6, softnessMm / 2, 40, 240);
  for (const [u, z] of [[0.1, 120], [0.3, 40], [0.55, 200], [0.9, 10], [0.99, 80]]) {
    const want = blurred(u, z);
    assert.ok(Math.abs(tall.morphAt(z, u) - want) < 0.01, `u ${u}, z ${z}: ${tall.morphAt(z, u)} against ${want}`);
  }
});
