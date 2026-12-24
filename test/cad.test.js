// CAD export (issue #7): the toolpath as one continuous DXF polyline, a closed solid as STL.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseDesign } from '../core/design.js';
import { KIND, buildToolpath, createWallModel } from '../core/toolpath.js';
import { newPattern } from '../core/layer-pattern.js';
import { writeDxf, buildSolid, writeStl, STL_HEADER } from '../core/cad.js';
import { exportCad } from '../core/engine.js';
import { CAD_HINT } from '../ui/print.js';
import { library, presets, cylinder, linearDesign, spiralEnds, withPattern, TILES } from './support/fixtures.js';

// ---------- DXF ----------

function parseDxf(text) {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  assert.equal(lines.length % 2, 0, 'group codes and values come in pairs');
  const pairs = [];
  for (let i = 0; i < lines.length; i += 2) {
    assert.match(lines[i], /^\d+$/, `line ${i + 1} is a group code`);
    pairs.push([Number(lines[i]), lines[i + 1]]);
  }
  return pairs;
}

// Polylines and their vertices as { layer, points: [[x, y, z]] }.
function polylines(pairs) {
  const out = [];
  let current = null;
  for (let i = 0; i < pairs.length; i++) {
    const [code, value] = pairs[i];
    if (code !== 0) continue;
    if (value === 'POLYLINE') current = { layer: pairs[i + 1][1], points: [] };
    else if (value === 'VERTEX') {
      const get = (c) => Number(pairs.slice(i + 1, i + 12).find(([k]) => k === c)[1]);
      current.points.push([get(10), get(20), get(30)]);
    } else if (value === 'SEQEND') { out.push(current); current = null; }
  }
  return out;
}

test('DXF: a well-formed R12 file with one open 3D polyline on TOOLPATH', () => {
  const d = normaliseDesign(presets[0]);
  d.finish.walls = 2;
  const text = writeDxf(buildToolpath(d, library, { walls: 2 }), { name: 'Classic vase' }).join('');
  const pairs = parseDxf(text);
  const values = pairs.filter(([c]) => c === 0).map(([, v]) => v);
  assert.equal(values[0], 'SECTION');
  assert.equal(values.at(-1), 'EOF');
  assert.equal(values.filter((v) => v === 'SECTION').length, values.filter((v) => v === 'ENDSEC').length);
  assert.equal(values.filter((v) => v === 'LAYER').length, 1);
  assert.equal(values.filter((v) => v === 'POLYLINE').length, 1, 'one continuous line');
  assert.equal(values.filter((v) => v === 'SEQEND').length, 1);
  const at = pairs.findIndex(([c, v]) => c === 0 && v === 'POLYLINE');
  const flags = pairs.slice(at + 1).find(([c]) => c === 70)[1];
  assert.equal(Number(flags), 8, '3D, open');
  assert.equal(polylines(pairs)[0].layer, 'TOOLPATH');
});

for (const [label, walls] of [['one wall', 1], ['two walls', 2]]) {
  test(`DXF: ${label}, every point of the path in print order, with no gap`, () => {
    const d = normaliseDesign(presets[1]);
    const tp = buildToolpath(d, library, { walls });
    const [line] = polylines(parseDxf(writeDxf(tp).join('')));
    assert.equal(line.points.length, tp.pointCount);
    for (let i = 0; i < tp.pointCount; i++) {
      for (let k = 0; k < 3; k++) {
        assert.ok(Math.abs(line.points[i][k] - tp.path[3 * i + k]) <= 0.0005 + 1e-9, `point ${i}`);
      }
    }
    // It starts on the bed and ends at the top layer.
    assert.ok(line.points[0][2] <= d.layers.layerHeightMm + 1e-9);
    assert.ok(Math.abs(line.points.at(-1)[2] - tp.layerZ.at(-1)) <= 0.0005);
  });
}

// ---------- Solid ----------

// Closed and consistently oriented: every directed edge appears once, and so
// does its reverse.
function assertClosed(mesh, label) {
  const edges = new Map();
  const t = mesh.triangles;
  for (let f = 0; f < t.length; f += 3) {
    for (let e = 0; e < 3; e++) {
      const a = t[f + e];
      const b = t[f + ((e + 1) % 3)];
      assert.notEqual(a, b, `${label}: degenerate triangle ${f / 3}`);
      const key = `${a},${b}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  for (const [key, count] of edges) {
    assert.equal(count, 1, `${label}: edge ${key} used ${count} times`);
    const [a, b] = key.split(',');
    assert.equal(edges.get(`${b},${a}`), 1, `${label}: edge ${key} has no partner`);
  }
}

function volume(mesh) {
  const p = mesh.positions;
  const t = mesh.triangles;
  let v = 0;
  for (let f = 0; f < t.length; f += 3) {
    const a = 3 * t[f], b = 3 * t[f + 1], c = 3 * t[f + 2];
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1])
      - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c])
      + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

const cases = [
  ...presets.map((p) => [p.meta?.name, normaliseDesign(p)]),
  ['two smooth walls', (() => { const d = normaliseDesign(presets[0]); d.finish.walls = 2; return d; })()],
  ['two walls that follow', (() => { const d = normaliseDesign(presets[2]); d.finish.walls = 2; d.finish.innerWall = 'followPattern'; return d; })()],
  ['a sleeve (no base)', normaliseDesign(cylinder({ baseLayers: 0 }))],
  ['a base with a hole', (() => { const d = normaliseDesign(cylinder({ baseLayers: 4 })); d.base.hole = { diameter: 20 }; return d; })()],
  ['a Pattern, two walls', (() => { const d = normaliseDesign(withPattern(structuredClone(presets[0]), TILES.knit, { fromMm: 10, toMm: 150 })); d.finish.walls = 2; return d; })()],
];

for (const [label, design] of cases) {
  test(`solid: ${label} is closed, faces outward and has a sensible volume`, () => {
    const mesh = buildSolid(design, library);
    assert.equal(mesh.positions.length, 3 * mesh.vertexCount);
    assertClosed(mesh, label);
    const v = volume(mesh);
    assert.ok(v > 0, `${label}: volume ${v} (negative means it faces inward)`);
  });
}

test('solid: an inner wall that follows the pattern follows it in the solid too', () => {
  // Smooth sits behind the deepest groove of each layer; following moves the
  // inner skin out with every raised part, so the wall holds less.
  const two = (innerWall) => {
    // The presets are plain shapes (D63), so the planter gets a Pattern.
    const d = normaliseDesign(withPattern(structuredClone(presets[2]), TILES.knit, { depthMm: 4, fromMm: 15, toMm: 90 }));
    d.finish.walls = 2;
    d.finish.innerWall = innerWall;
    return normaliseDesign(d);
  };
  assert.equal(two('followPattern').finish.innerWall, 'followPattern', 'a value normaliseDesign keeps');
  const smooth = volume(buildSolid(two('smooth'), library));
  const follow = volume(buildSolid(two('followPattern'), library));
  assert.ok(follow < smooth * 0.995, `following ${follow.toFixed(0)} mm³, smooth ${smooth.toFixed(0)} mm³`);
});

test('solid: a plain cylinder has the volume of its wall and base', () => {
  const R = 30, H = 30, nb = 2;
  const d = normaliseDesign(cylinder({ height: H, radius: R, baseLayers: nb }));
  const { beadWidthMm: w, layerHeightMm: h } = d.layers;
  const top = Math.round(H / h) * h;
  const outer = Math.PI * (R + w / 2) ** 2;
  const inner = Math.PI * (R - w / 2) ** 2;
  const want = outer * top - inner * (top - nb * h);
  const got = volume(buildSolid(d, library));
  assert.ok(Math.abs(got - want) / want < 0.005, `volume ${got.toFixed(0)} for ${want.toFixed(0)} mm³`);
  const mesh = buildSolid(d, library);
  let zMax = 0;
  for (let i = 2; i < mesh.positions.length; i += 3) zMax = Math.max(zMax, mesh.positions[i]);
  assert.ok(Math.abs(zMax - top) < 1e-9, 'the rim is the top of the last layer');

  const holed = normaliseDesign(cylinder({ height: H, radius: R, baseLayers: nb }));
  holed.base.hole = { diameter: 20 };
  const hole = Math.PI * 10 ** 2 * nb * h;
  const gotHoled = volume(buildSolid(holed, library));
  assert.ok(Math.abs(gotHoled - (want - hole)) / want < 0.005, `with a hole ${gotHoled.toFixed(0)} for ${(want - hole).toFixed(0)} mm³`);
});

test('solid: the wall is one bead wide around the toolpath centreline', () => {
  const d = normaliseDesign(cylinder({ height: 30, radius: 30, baseLayers: 2 }));
  const mesh = buildSolid(d, library);
  const w = d.layers.beadWidthMm;
  let lo = Infinity, hi = 0;
  const p = mesh.positions;
  for (let i = 0; i < mesh.vertexCount; i++) {
    const r = Math.sqrt(p[3 * i] ** 2 + p[3 * i + 1] ** 2);
    if (r > 1) { lo = Math.min(lo, r); hi = Math.max(hi, r); }
  }
  assert.ok(Math.abs(hi - (30 + w / 2)) < 0.01, `outer ${hi}`);
  assert.ok(Math.abs(lo - (30 - w / 2)) < 0.01, `inner ${lo}`);
});

// ---------- The solid against the beads (issue #24) ----------

// A design with a starter Pattern put on as the app does (newPattern).
const withStarter = (preset, id) => {
  const d = normaliseDesign(structuredClone(preset));
  d.pattern = newPattern(d, id);
  return normaliseDesign(d);
};

// The skins' rings of a sleeve (no base): ring k's outer skin starts at 2kN, its inner skin at 2kN + N.
function sleeveRings(mesh) {
  const N = mesh.ringPoints;
  const rings = [];
  for (let k = 0; k <= mesh.layers; k++) {
    for (const off of [0, N]) rings.push({ k, inner: off > 0, start: 2 * k * N + off });
  }
  return rings;
}

test('solid: with every starter Pattern on every preset, no skin folds over itself', () => {
  // Each skin point keeps its angle round the axis, so going round a ring the
  // angle only grows, by less than half a turn a step, one turn in all.
  for (const preset of presets) {
    for (const { id } of library.layerPatterns) {
      const design = withStarter(preset, id);
      assert.equal(design.base.layers, 0, 'the presets are sleeves');
      const mesh = buildSolid(design, library);
      const p = mesh.positions;
      const N = mesh.ringPoints;
      for (const { k, inner, start } of sleeveRings(mesh)) {
        let turned = 0;
        for (let j = 0; j < N; j++) {
          const a = start + j;
          const b = start + ((j + 1) % N);
          const step = Math.atan2(p[3 * a] * p[3 * b + 1] - p[3 * a + 1] * p[3 * b], p[3 * a] * p[3 * b] + p[3 * a + 1] * p[3 * b + 1]);
          assert.ok(step > 0 && step < Math.PI, `${preset.meta.name}, ${id}: ring ${k} ${inner ? 'inner' : 'outer'} turns back at point ${j}`);
          turned += step;
        }
        assert.ok(Math.abs(turned - 2 * Math.PI) < 1e-9, `${preset.meta.name}, ${id}: ring ${k} goes round once`);
      }
    }
  }
});

test('solid: a crisp Pattern keeps its points, and the skins are the bead\'s edge', () => {
  // Rib 1×1 is a zigzag from point to point with corners tighter than half a bead.
  const design = withStarter(presets[0], 'lib:rib-1x1@1');
  const m = createWallModel(design, library);
  const mesh = buildSolid(design, library);
  const { beadWidthMm: w, layerHeightMm: h } = design.layers;
  const N = mesh.ringPoints;
  assert.equal(N % m.pattern.nodes, 0, `${N} ring points for ${m.pattern.nodes} nodes`);

  // Every skin point is exactly half a bead from the centreline: on the bead's
  // edge, neither inside it nor past it.
  const p = mesh.positions;
  const near = (x, y, c) => {
    let best = Infinity;
    for (let s = 0; s < N; s++) {
      const [ax, ay] = c[s];
      const [bx, by] = c[(s + 1) % N];
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
    return best;
  };
  for (const k of [2, 10, 20, 30]) {
    const c = [];
    for (let j = 0; j < N; j++) {
      const q = m.centrePoint(j / N, k * h);
      c.push([q.x, q.y]);
    }
    for (const { start } of sleeveRings(mesh).filter((r) => r.k === k)) {
      for (let j = 0; j < N; j++) {
        const v = start + j;
        assert.ok(Math.abs(near(p[3 * v], p[3 * v + 1], c) - w / 2) < 1e-9, `ring ${k}, point ${j}`);
      }
    }
  }

  // The toolpath's nodes are ring points: each outermost node of a layer has
  // the outer skin exactly half a bead further out, on its own ray.
  const tp = buildToolpath(design, library);
  const i = 20;
  const zTop = (i + 1) * h;
  const outer = 2 * (i + 1) * N;
  // The nodes on the level part of the layer (the seam ramp climbs to it).
  const nodes = [];
  for (let q = tp.layerStarts[i]; q < tp.layerStarts[i + 1]; q++) {
    if (tp.nodes[q] && Math.abs(tp.path[3 * q + 2] - zTop) < 1e-9) nodes.push(q);
  }
  assert.ok(nodes.length > m.pattern.nodes / 2);
  const rMax = Math.max(...nodes.map((q) => Math.hypot(tp.path[3 * q], tp.path[3 * q + 1])));
  let peaks = 0;
  for (const q of nodes) {
    const [x, y] = [tp.path[3 * q], tp.path[3 * q + 1]];
    const r = Math.hypot(x, y);
    // The ring point on this node's ray.
    let found = -1;
    for (let j = 0; j < N; j++) {
      const sx = p[3 * (outer + j)], sy = p[3 * (outer + j) + 1];
      if (Math.abs(x * sy - y * sx) < 1e-6 * r * r && x * sx + y * sy > 0) found = j;
    }
    assert.ok(found >= 0, `node at ${x.toFixed(2)}, ${y.toFixed(2)} is a ring point`);
    const s = Math.hypot(p[3 * (outer + found)], p[3 * (outer + found) + 1]);
    assert.ok(s - r >= w / 2 - 1e-9, 'the skin is at least half a bead out');
    if (r > rMax - 1e-9) {
      assert.ok(Math.abs(s - r - w / 2) < 1e-9, 'a peak has its round end half a bead out');
      peaks += 1;
    }
  }
  assert.ok(peaks > 0);
});

test('solid: a slanted Pattern keeps its points too, its rings turned with the layers (#19)', () => {
  for (const degrees of [6, -3]) {
    const design = withStarter(presets[0], 'lib:rib-1x1@1');
    design.pattern.slant = { degrees, perFacet: false, toDegrees: 0 };
    const mesh = buildSolid(design, library);
    assertClosed(mesh, `${degrees}°`);
    assert.ok(volume(mesh) > 0);
    const N = mesh.ringPoints;
    const p = mesh.positions;
    const tp = buildToolpath(design, library);
    const { layerHeightMm: h } = design.layers;
    const i = 20;
    const outer = 2 * (i + 1) * N;
    let checked = 0;
    for (let q = tp.layerStarts[i]; q < tp.layerStarts[i + 1]; q++) {
      if (!tp.nodes[q] || Math.abs(tp.path[3 * q + 2] - (i + 1) * h) > 1e-9) continue;
      const [x, y] = [tp.path[3 * q], tp.path[3 * q + 1]];
      const r = Math.hypot(x, y);
      let found = false;
      for (let j = 0; j < N && !found; j++) {
        const sx = p[3 * (outer + j)], sy = p[3 * (outer + j) + 1];
        found = Math.abs(x * sy - y * sx) < 1e-6 * r * r && x * sx + y * sy > 0;
      }
      assert.ok(found, `${degrees}°: the node at ${x.toFixed(2)}, ${y.toFixed(2)} is a ring point`);
      checked += 1;
    }
    assert.ok(checked > 10);
  }
});

test('solid: a sleeve is a closed tube, its bottom a flat ring the width of the wall', () => {
  // Euler characteristic V − E + F: 0 for a tube (one hole through it), 2 for a closed pot.
  const euler = (mesh) => mesh.vertexCount - (3 * mesh.triangleCount) / 2 + mesh.triangleCount;
  const sleeve = buildSolid(normaliseDesign(cylinder({ baseLayers: 0 })), library);
  assertClosed(sleeve, 'sleeve');
  assert.equal(euler(sleeve), 0, 'a tube');
  const based = buildSolid(normaliseDesign(cylinder({ baseLayers: 2 })), library);
  assert.equal(euler(based), 2, 'a pot with a floor');
  const holed = normaliseDesign(cylinder({ baseLayers: 2 }));
  holed.base.hole = { diameter: 20 };
  assert.equal(euler(buildSolid(holed, library)), 0, 'a floor with a hole is a tube again');

  // Every triangle at the sleeve's bottom lies between the skins: no floor.
  const d = normaliseDesign(cylinder({ baseLayers: 0 }));
  const { beadWidthMm: w } = d.layers;
  const p = sleeve.positions;
  const t = sleeve.triangles;
  let bottom = 0;
  for (let f = 0; f < t.length; f += 3) {
    const zs = [0, 1, 2].map((e) => p[3 * t[f + e] + 2]);
    if (zs.some((z) => z !== 0)) continue;
    bottom += 1;
    for (let e = 0; e < 3; e++) {
      const r = Math.hypot(p[3 * t[f + e]], p[3 * t[f + e] + 1]);
      // Within the bead round the ring's straight sides.
      assert.ok(r > 30 - w / 2 - 0.01 && r < 30 + w / 2 + 0.01, `bottom point at r ${r}`);
    }
  }
  assert.equal(bottom, 2 * sleeve.ringPoints, 'one flat ring of quads');
});

// At every layer top the solid's inner skin is half a bead inside the toolpath's inner wall (D123).
function innerSkinFollowsToolpath(design) {
  const tp = buildToolpath(design, library, { walls: 2 });
  const mesh = buildSolid(design, library);
  const w = design.layers.beadWidthMm;
  const N = mesh.ringPoints;
  const p = mesh.positions;
  let worst = 0;
  for (let i = 0; i < tp.layerZ.length; i++) {
    // With Planar the top layer's inner loop stops before its seam (D129):
    // it is read open, and the skin over the gap, whose nearest place is an
    // end of the loop, is not.
    const open = tp.model.planar && i === tp.layerZ.length - 1;
    const wall = [];
    // The top layer has no inner loop of its own when the layer under it ends
    // at the rim (D113): that layer's inner loop is the top of the inner wall.
    for (const layer of [i, i - 1]) {
      for (let q = tp.layerStarts[layer]; q < tp.layerStarts[layer + 1]; q++) {
        if (tp.kinds[q] === KIND.inner) wall.push([tp.path[3 * q], tp.path[3 * q + 1]]);
      }
      if (wall.length) break;
    }
    // Ring i + 1 is the top of layer i; its inner skin follows its outer skin.
    const start = 2 * (i + 1) * N + N;
    for (let j = 0; j < N; j++) {
      const x = p[3 * (start + j)];
      const y = p[3 * (start + j) + 1];
      let near = Infinity;
      let nearR = Infinity;
      let gap = false;
      for (let s = 0; s < wall.length - (open ? 1 : 0); s++) {
        const [ax, ay] = wall[s];
        const [bx, by] = wall[(s + 1) % wall.length];
        const dx = bx - ax, dy = by - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
        const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
        if (d < near) [near, nearR, gap] = [d, Math.hypot(ax + t * dx, ay + t * dy), open && ((s === 0 && t === 0) || (s === wall.length - 2 && t === 1))];
      }
      if (gap) continue;
      // Inside the inner wall, not outside it: nearer the axis than the wall's nearest point
      // (the point itself: a wall that follows the Pattern has deeper points close by).
      assert.ok(Math.hypot(x, y) < nearR, `${design.finish.innerWall}, layer ${i}: the inner skin lies outside the toolpath's inner wall`);
      worst = Math.max(worst, Math.abs(near - w / 2));
    }
    assert.ok(worst <= 0.5, `${design.finish.innerWall}, layer ${i}: the inner skin is ${worst.toFixed(2)} mm off half a bead inside the toolpath's inner wall`);
  }
}

test("solid: two smooth walls, the inner skin follows the toolpath's inner wall where a Pattern starts and ends, with either seam style", () => {
  // The toolpath and the solid take each layer's inner wall from one place
  // (D123): at every layer top the inner skin is half a bead inside it.
  const d = withStarter(presets[0], 'lib:rib-1x1@1');
  d.finish.walls = 2;
  d.finish.innerWall = 'smooth';
  innerSkinFollowsToolpath(normaliseDesign(d));
  innerSkinFollowsToolpath(normaliseDesign(spiralEnds(d)));
});

// The audit of 2026-12-04: since D113 the top layer has no inner loop of its own, and the highest
// one, the layer under it, keeps behind the deeper of its own row and the top's (besideAbove). The
// solid's top ring read the top's row alone: on the Classic vase with Knit up to the rim, 3 mm off
// the ring under it, though both stand at that one inner loop.
test("solid: two walls that follow the Pattern, with Spiral ends the top ring's inner skin is the highest inner loop's (D113)", () => {
  const d = withStarter(spiralEnds(presets[0]), 'lib:knit@1');
  d.pattern.fromLayer = 20;
  d.pattern.toLayer = 34;
  d.finish.walls = 2;
  d.finish.innerWall = 'followPattern';
  const design = normaliseDesign(d);
  assert.equal(design.pattern.toLayer, 34);
  const tp = buildToolpath(design, library, { walls: 2 });
  const L = tp.layerZ.length;
  // The top layer lays no inner loop: the layer under it ends at the rim.
  let topInner = 0;
  for (let q = tp.layerStarts[L - 1]; q < tp.pointCount; q++) if (tp.kinds[q] === KIND.inner) topInner++;
  assert.equal(topInner, 0);
  const mesh = buildSolid(design, library);
  const N = mesh.ringPoints;
  const p = mesh.positions;
  const inner = (k, j) => [p[3 * (2 * k * N + N + j)], p[3 * (2 * k * N + N + j) + 1]];
  let most = 0;
  for (let j = 0; j < N; j++) {
    const [ax, ay] = inner(L - 1, j);
    const [bx, by] = inner(L, j);
    most = Math.max(most, Math.hypot(ax - bx, ay - by));
  }
  assert.ok(most < 1e-6, `the top ring's inner skin is ${most.toFixed(3)} mm off the ring under it`);
});

test('solid: the second wall of a slim pot stays clear of the axis', () => {
  // Half as deep as it is wide, so its long sides are nearer the axis than the outer wall may come.
  // The Pattern's grooves would take the smooth inner wall past the axis there.
  const d = linearDesign([[0, 8], [30, 10]]);
  Object.assign(d.form.plan, { footprint: 'rectangle', depthRatio: 0.5 });
  d.base.layers = 0;
  d.finish.walls = 2;
  const design = normaliseDesign(withPattern(d, TILES.knit, { depthMm: 2, fromMm: 3, toMm: 21 }));
  const mesh = buildSolid(design, library);
  assertClosed(mesh, 'a slim pot');
  let nearest = Infinity;
  for (let v = 0; v < mesh.vertexCount; v++) nearest = Math.min(nearest, Math.hypot(mesh.positions[3 * v], mesh.positions[3 * v + 1]));
  // The outer wall comes no nearer than two bead widths; the second one stands its spacing inside that.
  const { beadWidthMm: w } = design.layers;
  const want = 2 * w - design.finish.wallSpacingMm - w / 2;
  assert.ok(Math.abs(nearest - want) < 0.02, `the inner skin comes to ${nearest.toFixed(2)} mm from the axis, not ${want.toFixed(2)} mm`);
});

test('solid: the triangle budget lowers the points per ring', () => {
  const d = normaliseDesign(presets[2]);
  const full = buildSolid(d, library);
  const small = buildSolid(d, library, { maxTriangles: 8_000 });
  assert.ok(small.triangleCount <= 8_000 + 2 * 256 + 2 * full.ringPoints, `${small.triangleCount} triangles`);
  assert.ok(small.ringPoints < full.ringPoints);
  assertClosed(small, 'budget');
});

test('STL: binary layout, one record per triangle, outward normals', () => {
  const d = normaliseDesign(presets[0]);
  const mesh = buildSolid(d, library);
  const buf = writeStl(mesh, { name: 'Classic vase' });
  const view = new DataView(buf);
  assert.equal(buf.byteLength, 84 + 50 * mesh.triangleCount);
  assert.equal(view.getUint32(80, true), mesh.triangleCount);
  const header = String.fromCharCode(...new Uint8Array(buf, 0, 80)).replace(/\0+$/, '');
  assert.ok(!header.startsWith('solid'), 'a binary STL must not look like ASCII');
  // It says what it is: the pot's shape in mm for CAD and renders, not the
  // path this app prints (issue #24); then the name, as far as 80 bytes go.
  assert.equal(header, `${STL_HEADER}: Classic vase`.slice(0, 80));
  assert.match(STL_HEADER, /^Vasecreator .*\bmm\b.*CAD and renders.*not a print path$/);
  assert.ok(STL_HEADER.length <= 66, 'room for at least a short name');
  // The first triangle is on the outer skin at the bottom: its normal points away from the axis.
  const nx = view.getFloat32(84, true), ny = view.getFloat32(88, true);
  const cx = view.getFloat32(96, true), cy = view.getFloat32(100, true);
  assert.ok(nx * cx + ny * cy > 0);
});

// D123: the solid keeps filling the space between two walls, and the download's hint says
// so, and that the STL is not the print (the G-code is). The solid review §8, fix 4 and 7.
test('the hint beside the Solid (.stl) download says it fills between two walls and is not the print', () => {
  const solid = CAD_HINT.slice(CAD_HINT.indexOf('Solid:'));
  assert.ok(CAD_HINT.indexOf('Solid:') > 0, 'the Toolpath comes first, then the Solid');
  assert.match(solid, /two walls.*between/);
  assert.match(solid, /not the print/);
  assert.match(solid, /G-code/);
  // W68 of the words review: "It" could be the toolpath; the solid is named, and the G-code said apart.
  assert.ok(solid.endsWith('The solid is not the print: a slicer would make its own path from it. The G-code is the print.'), solid);
});

test('exportCad: both formats come back as chunks with their type', () => {
  const d = normaliseDesign(presets[0]);
  const dxf = exportCad(d, 'dxf', { library });
  assert.equal(dxf.extension, 'dxf');
  assert.ok(dxf.chunks.join('').endsWith('0\nEOF\n'));
  const stl = exportCad(d, 'stl', { library });
  assert.equal(stl.extension, 'stl');
  assert.ok(stl.chunks[0] instanceof ArrayBuffer);
  assert.throws(() => exportCad(d, '3dm', { library }), TypeError);
});

test('exportCad: the same design gives the same bytes', () => {
  const d = normaliseDesign(presets[1]);
  const a = new Uint8Array(exportCad(d, 'stl', { library }).chunks[0]);
  const b = new Uint8Array(exportCad(d, 'stl', { library }).chunks[0]);
  assert.deepEqual(a, b);
});
