// CAD export (issue #7): plain file formats written here, with no library.
//
//   writeDxf(tp)   the nozzle path as one continuous 3D polyline in a DXF
//                  (R12, ASCII) on the layer TOOLPATH: every point in print
//                  order, from the first bead to the last. Millimetres, the
//                  pot's axis on the origin, z up from the bed. Rhino,
//                  Grasshopper and most CAD programs open it. (A .3dm file
//                  would need rhino3dm.js, several MB of WebAssembly.)
//   buildSolid()   a closed triangle mesh of the finished pot: the outer and
//                  inner skin of the wall, the rim, and the base with its
//                  hole. writeStl() writes it as binary STL. It is a picture
//                  of the pot for CAD and renders, not a print path: a slicer
//                  would lay its own beads in it (issue #24).
//
// The solid is built on the same centreline as the toolpath
// (createWallModel().centrePoint), sampled once per layer height. In plan
// each skin is where the bead ends, half a bead to each side of that line:
// every point moves out (or in) along its own ray from the axis to where the
// ray leaves the bead round the nearby centreline. The points keep their
// angles, so a skin can't fold over itself, even on a crisp Pattern whose
// corners are tighter than half a bead. In the Pattern's range the rings put
// a point on every node, so the drawing's points are in the solid as drawn.
// Layer lines, the seam ramp and the bead's height (D113) are not modelled:
// the skins are smooth, their rings at the layer tops.

import { TAU, dcos, dsin, datan2 } from './math.js';
import { besideAbove, createWallModel, innerWallDepths, layerTop, pointsAround, topHasInnerLoop } from './toolpath.js';

// ---------- DXF ----------

export const DXF_LAYER = 'TOOLPATH';
// Vertices per string chunk, so a long path isn't built as one huge string.
const DXF_CHUNK = 2000;

const num = (v) => {
  const s = v.toFixed(3);
  return s === '-0.000' ? '0.000' : s;
};

/**
 * The toolpath as DXF text: one open 3D POLYLINE through every point of the
 * path in print order. The path is already one continuous line (core/
 * toolpath.js), so the walls, the base, the connectors between two walls and
 * the short no-clay steps at the seam all follow on without a break. The
 * skirt and the prime are printer moves before the pot and are left out.
 * @param {{ path: Float64Array, pointCount: number }} tp from buildToolpath
 * @param {{ name?: string }} [options]
 * @returns {string[]} chunks to join or put in a Blob
 */
export function writeDxf(tp, { name = 'Vasecreator' } = {}) {
  const chunks = [];
  const pair = (code, value) => `${code}\n${value}\n`;
  chunks.push(
    pair(999, `${String(name).replace(/[\r\n]+/g, ' ')}, toolpath from Vasecreator, millimetres`)
    + pair(0, 'SECTION') + pair(2, 'HEADER')
    + pair(9, '$ACADVER') + pair(1, 'AC1009')
    + pair(9, '$INSUNITS') + pair(70, 4)
    + pair(9, '$MEASUREMENT') + pair(70, 1)
    + pair(0, 'ENDSEC')
    + pair(0, 'SECTION') + pair(2, 'TABLES')
    + pair(0, 'TABLE') + pair(2, 'LTYPE') + pair(70, 1)
    + pair(0, 'LTYPE') + pair(2, 'CONTINUOUS') + pair(70, 0) + pair(3, 'Solid line') + pair(72, 65) + pair(73, 0) + pair(40, '0.0')
    + pair(0, 'ENDTAB')
    + pair(0, 'TABLE') + pair(2, 'LAYER') + pair(70, 1)
    + pair(0, 'LAYER') + pair(2, DXF_LAYER) + pair(70, 0) + pair(62, 7) + pair(6, 'CONTINUOUS')
    + pair(0, 'ENDTAB')
    + pair(0, 'ENDSEC')
    + pair(0, 'SECTION') + pair(2, 'ENTITIES')
    // 70 = 8: a 3D polyline, open (the path ends at the top, not where it began).
    + pair(0, 'POLYLINE') + pair(8, DXF_LAYER) + pair(66, 1)
    + pair(10, '0.0') + pair(20, '0.0') + pair(30, '0.0') + pair(70, 8),
  );

  const { path } = tp;
  const n = tp.pointCount ?? path.length / 3;
  for (let start = 0; start < n; start += DXF_CHUNK) {
    let text = '';
    for (let i = start; i < Math.min(n, start + DXF_CHUNK); i++) {
      text += pair(0, 'VERTEX') + pair(8, DXF_LAYER)
        + pair(10, num(path[3 * i])) + pair(20, num(path[3 * i + 1])) + pair(30, num(path[3 * i + 2])) + pair(70, 32);
    }
    chunks.push(text);
  }
  chunks.push(pair(0, 'SEQEND') + pair(8, DXF_LAYER) + pair(0, 'ENDSEC') + pair(0, 'EOF'));
  return chunks;
}

// ---------- Solid ----------

/** Triangles the solid may have, about 30 MB of STL; past it, fewer points per ring. */
export const MAX_SOLID_TRIANGLES = 600_000;
const MIN_RING = 64;
const MAX_RING = 1024;

// How far along the ring a skin point looks for beads its ray runs through,
// either way, in half beads.
const SKIN_REACH = 6;

// Where a ray from (ox, oy) along the unit direction (dx, dy) runs inside the
// bead of half-width r laid along the segment a–b (a band with round ends):
// span[0] … span[1], or false when the ray misses it.
const span = new Float64Array(2);
function beadSpan(ox, oy, dx, dy, ax, ay, bx, by, r) {
  let lo = Infinity;
  let hi = -Infinity;
  // The round ends.
  for (let e = 0; e < 2; e++) {
    const px = ox - (e ? bx : ax);
    const py = oy - (e ? by : ay);
    const b = dx * px + dy * py;
    const disc = b * b - (px * px + py * py - r * r);
    if (disc < 0) continue;
    const q = Math.sqrt(disc);
    if (-b - q < lo) lo = -b - q;
    if (-b + q > hi) hi = -b + q;
  }
  // The band: along the segment from 0 to its length, across it within r.
  const len = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
  if (len > 1e-12) {
    const tx = (bx - ax) / len;
    const ty = (by - ay) / len;
    slab[0] = -Infinity;
    slab[1] = Infinity;
    clip((ox - ax) * tx + (oy - ay) * ty, dx * tx + dy * ty, 0, len);
    clip((ox - ax) * ty - (oy - ay) * tx, dx * ty - dy * tx, -r, r);
    if (slab[0] <= slab[1]) {
      if (slab[0] < lo) lo = slab[0];
      if (slab[1] > hi) hi = slab[1];
    }
  }
  if (lo > hi || hi < 0) return false;
  span[0] = lo;
  span[1] = hi;
  return true;
}

// Narrows slab to where p0 + s·dp lies between min and max.
const slab = new Float64Array(2);
function clip(p0, dp, min, max) {
  if (Math.abs(dp) < 1e-15) {
    if (p0 < min || p0 > max) slab[0] = Infinity;
    return;
  }
  let a = (min - p0) / dp;
  let b = (max - p0) / dp;
  if (a > b) { const t = a; a = b; b = t; }
  if (a > slab[0]) slab[0] = a;
  if (b < slab[1]) slab[1] = b;
}

// One skin of the wall in plan: each point of a closed centreline ring (x, y
// pairs, counter-clockwise round the axis) moved along its own ray from the
// axis, out (side 1) or in (side -1), to where the ray leaves the bead of
// half-width r laid along the nearby centreline. That is the bead's edge: half
// a bead off a smooth curve, the tip of the miter in a tight corner, the round
// end at a sharp point. The points keep their angles, so the skin can't fold
// over itself where a corner is tighter than half a bead (issue #24).
function skinRing(ring, r, side, out) {
  const n = ring.length / 2;
  const spans = new Float64Array(2 * n);
  const reach = SKIN_REACH * r;
  for (let j = 0; j < n; j++) {
    const ox = ring[2 * j];
    const oy = ring[2 * j + 1];
    const radius = Math.sqrt(ox * ox + oy * oy);
    const dx = (side * ox) / radius;
    const dy = (side * oy) / radius;
    // The beads either way along the ring, as far as the reach.
    let count = 0;
    for (let way = -1; way <= 1; way += 2) {
      let walked = 0;
      for (let k = 0; k < n / 2 && walked < reach; k++) {
        const a = (((j + (way < 0 ? -1 - k : k)) % n) + n) % n;
        const b = (a + 1) % n;
        const ax = ring[2 * a], ay = ring[2 * a + 1], bx = ring[2 * b], by = ring[2 * b + 1];
        walked += Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
        if (beadSpan(ox, oy, dx, dy, ax, ay, bx, by, r)) {
          spans[2 * count] = span[0];
          spans[2 * count + 1] = span[1];
          count += 1;
        }
      }
    }
    // Out from the point through every bead that overlaps the way so far.
    let end = r;
    for (let grown = true; grown;) {
      grown = false;
      for (let q = 0; q < count; q++) {
        if (spans[2 * q] <= end + 1e-9 && spans[2 * q + 1] > end) {
          end = spans[2 * q + 1];
          grown = true;
        }
      }
    }
    // An inner skin stays off the axis, so it is still a ring round it.
    if (side < 0 && end > radius - r / 2) end = radius - r / 2;
    out[2 * j] = ox + dx * end;
    out[2 * j + 1] = oy + dy * end;
  }
  return out;
}

/**
 * A closed, outward-facing triangle mesh of the finished pot.
 * @param {object} design a normalised design
 * @param {{ patterns: object[] }} library
 * @param {{ images?: Map<string, object>, maxTriangles?: number }} [options]
 * @returns {{ positions: Float64Array, triangles: Uint32Array, vertexCount: number, triangleCount: number,
 *   ringPoints: number, layers: number }}
 */
export function buildSolid(design, library, { images, maxTriangles = MAX_SOLID_TRIANGLES } = {}) {
  const m = createWallModel(design, library, { images });
  const { h, w, layerCount: L, baseLayers: nb, rMin } = m;
  const walls = design.finish.walls === 2 ? 2 : 1;
  const spacing = design.finish.wallSpacingMm;
  const smoothInner = design.finish.innerWall !== 'followPattern';
  // A smooth inner wall's push on each layer, as the toolpath places it (D123).
  const innerDepths = walls === 2 && smoothInner ? innerWallDepths(m) : null;
  const holeR = nb > 0 ? Math.max(0, (design.base.hole?.diameter ?? 0) / 2) : 0;
  const k0 = nb > 0 ? nb : 0; // the first inner ring: the floor's top, or the bottom of a sleeve

  // One ring count for every height, so the skins are plain quad strips:
  // the most the toolpath uses on any layer, within the triangle budget.
  let N = MIN_RING;
  for (let i = 0; i < L; i++) N = Math.max(N, pointsAround(m, i * h, (i + 1) * h, MAX_RING).n);
  const rows = (L + 1) + (L + 1 - k0);
  const most = Math.max(MIN_RING, Math.floor(maxTriangles / (2 * rows + 6)));
  N = Math.min(N, most);
  // In the Pattern's range the toolpath's points sit at u = j / patternPoints
  // on every layer: the nodes, and Soften's points between them. A whole
  // multiple of that (or of the nodes, under a tight budget) puts a ring
  // point on each, so a crisp drawing keeps its points (issue #24).
  const unit = m.pattern ? [m.patternPoints, m.pattern.nodes].find((u) => u > 0 && u <= most) : 0;
  if (unit) N = Math.max(unit * Math.ceil(MIN_RING / unit), Math.min(unit * Math.ceil(N / unit), unit * Math.floor(most / unit)));
  const holeN = holeR > 0 ? Math.max(32, Math.min(256, Math.ceil((TAU * holeR) / (w / 2)))) : 0;

  const vertexCount = rows * N + (holeR > 0 ? 2 * holeN : nb > 0 ? 2 : 0);
  const positions = new Float64Array(vertexCount * 3);
  let vi = 0;
  const addVertex = (x, y, z) => {
    positions[3 * vi] = x;
    positions[3 * vi + 1] = y;
    positions[3 * vi + 2] = z;
    return vi++;
  };

  const centreRing = new Float64Array(2 * N);
  const skin = new Float64Array(2 * N);
  const innerCentre = new Float64Array(2 * N);
  const outerStart = [];
  const innerStart = [];
  const floor = Math.max(rMin - spacing, w / 2);
  // The top layer lays no inner loop of its own when the layer under it ends
  // at the rim (D113): the inner wall's top is that layer's loop, so the top
  // ring follows it too (the audit of 2026-12-04: following the Pattern, the
  // top ring read the top's row alone, 3 mm off on the Classic vase with
  // Knit up to the rim). Smooth, innerWallDepths gives the top that depth.
  const topLoopBelow = L > 1 && !topHasInnerLoop(m);
  for (let k = 0; k <= L; k++) {
    const z = k * h;
    // A slanted Pattern turns each layer's points round (#19): ring k, the
    // top of layer k − 1, turns with that layer so its points stay on the nodes.
    const layer = Math.max(k - 1, 0);
    const t = m.pattern ? m.pattern.turn(layer) : 0;
    for (let j = 0; j < N; j++) {
      const c = m.centrePoint(j / N + t, z);
      centreRing[2 * j] = c.x;
      centreRing[2 * j + 1] = c.y;
    }
    outerStart.push(vi);
    skinRing(centreRing, w / 2, 1, skin);
    for (let j = 0; j < N; j++) addVertex(skin[2 * j], skin[2 * j + 1], z);
    if (k < k0) continue;
    // The inner skin: half a bead inside the innermost wall. With two walls
    // that is the inner wall, placed as in buildToolpath's innerLoop: at the
    // height its loop runs, the layer's top or under the rim above it
    // (D113), while the ring stays at the layer's top.
    if (walls === 2) {
      const loop = !innerDepths && topLoopBelow && layer === L - 1 ? layer - 1 : layer;
      const zIn = k > 0 ? layerTop(m, loop) : z;
      const above = !innerDepths && besideAbove(m, loop);
      for (let j = 0; j < N; j++) {
        // Where the layer above comes down beside the inner loop, follow keeps behind both rows.
        const upper = above ? m.centrePoint(j / N + t, zIn, loop + 1).D : Infinity;
        const c = m.centrePoint(j / N + t, zIn, loop);
        // Moved in along the same direction from the axis: smooth stands
        // where innerWallDepths puts the toolpath's inner wall on this
        // ring's layer, follow keeps the pattern (D27).
        let radius = c.radius - c.D + (innerDepths ? innerDepths[layer] : Math.min(c.D, upper)) - spacing;
        if (radius < floor) radius = floor;
        const s = radius / c.radius;
        innerCentre[2 * j] = c.x * s;
        innerCentre[2 * j + 1] = c.y * s;
      }
      skinRing(innerCentre, w / 2, -1, skin);
    } else {
      skinRing(centreRing, w / 2, -1, skin);
    }
    innerStart.push(vi);
    for (let j = 0; j < N; j++) addVertex(skin[2 * j], skin[2 * j + 1], z);
  }

  const tris = [];
  const tri = (a, b, c) => { tris.push(a, b, c); };
  const next = (j) => (j + 1) % N;

  // Outer skin faces out, inner skin faces the axis.
  for (let k = 0; k < L; k++) {
    const a = outerStart[k];
    const b = outerStart[k + 1];
    for (let j = 0; j < N; j++) {
      tri(a + j, a + next(j), b + next(j));
      tri(a + j, b + next(j), b + j);
    }
  }
  for (let k = 0; k < L - k0; k++) {
    const a = innerStart[k];
    const b = innerStart[k + 1];
    for (let j = 0; j < N; j++) {
      tri(a + j, b + next(j), a + next(j));
      tri(a + j, b + j, b + next(j));
    }
  }
  // An annulus between an outer ring and an inner ring with the same points:
  // up = true faces +z (the rim), else -z (the bottom of a sleeve).
  const strip = (outer, inner, up) => {
    for (let j = 0; j < N; j++) {
      if (up) {
        tri(outer + j, outer + next(j), inner + next(j));
        tri(outer + j, inner + next(j), inner + j);
      } else {
        tri(outer + j, inner + next(j), outer + next(j));
        tri(outer + j, inner + j, inner + next(j));
      }
    }
  };
  strip(outerStart[L], innerStart[L - k0], true);

  if (nb === 0) {
    strip(outerStart[0], innerStart[0], false);
  } else if (holeR > 0) {
    // The hole: a cylinder through the base, and the bottom and the floor
    // stitched to it by angle (zipRings).
    const bottom = vi;
    for (let j = 0; j < holeN; j++) addVertex(holeR * dcos((TAU * j) / holeN), holeR * dsin((TAU * j) / holeN), 0);
    const top = vi;
    for (let j = 0; j < holeN; j++) addVertex(holeR * dcos((TAU * j) / holeN), holeR * dsin((TAU * j) / holeN), nb * h);
    for (let j = 0; j < holeN; j++) {
      const jn = (j + 1) % holeN;
      tri(bottom + j, top + jn, bottom + jn);
      tri(bottom + j, top + j, top + jn);
    }
    zipRings(positions, outerStart[0], N, bottom, holeN, false, tri);
    zipRings(positions, innerStart[0], N, top, holeN, true, tri);
  } else {
    const c0 = addVertex(0, 0, 0);
    const c1 = addVertex(0, 0, nb * h);
    const a = outerStart[0];
    const b = innerStart[0];
    for (let j = 0; j < N; j++) {
      tri(c0, a + next(j), a + j);
      tri(c1, b + j, b + next(j));
    }
  }

  const triangles = Uint32Array.from(tris);
  return { positions, triangles, vertexCount: vi, triangleCount: triangles.length / 3, ringPoints: N, layers: L };
}

// Triangulates the annulus between an outer ring (nA points from a) and an
// inner ring (nB points from b), both counter-clockwise around the axis, by
// walking them together in angle. up faces +z, else -z.
function zipRings(pos, a, nA, b, nB, up, tri) {
  const angle = (v) => datan2(pos[3 * v + 1], pos[3 * v]);
  const start = angle(a);
  const rel = (v) => {
    let t = angle(v) - start;
    while (t < 0) t += TAU;
    while (t >= TAU) t -= TAU;
    return t;
  };
  // The inner ring starts at its point with the smallest angle past the outer start.
  let b0 = 0;
  for (let j = 1; j < nB; j++) if (rel(b + j) < rel(b + b0)) b0 = j;
  const A = (i) => a + (i % nA);
  const B = (j) => b + ((b0 + j) % nB);
  const tA = (i) => (i >= nA ? TAU + rel(A(i)) : rel(A(i)));
  const tB = (j) => (j >= nB ? TAU + rel(B(j)) : rel(B(j)));
  let i = 0;
  let j = 0;
  while (i < nA || j < nB) {
    const advanceA = j >= nB || (i < nA && tA(i + 1) <= tB(j + 1));
    if (advanceA) {
      if (up) tri(A(i), A(i + 1), B(j)); else tri(A(i), B(j), A(i + 1));
      i += 1;
    } else {
      if (up) tri(A(i), B(j + 1), B(j)); else tri(A(i), B(j), B(j + 1));
      j += 1;
    }
  }
}

/**
 * What the STL says it is, in its header: the shape of the finished pot, for
 * CAD and renders. A slicer would make its own path in it, a different print
 * from the app's G-code (issue #24).
 */
export const STL_HEADER = 'Vasecreator solid in mm, for CAD and renders, not a print path';

/**
 * Binary STL of a mesh from buildSolid. Units are millimetres (STL has none;
 * mm is the usual reading). The header says what the file is (STL_HEADER),
 * then the design's name, as far as 80 bytes go.
 * @param {{ positions: Float64Array, triangles: Uint32Array }} mesh
 * @param {{ name?: string }} [options]
 * @returns {ArrayBuffer}
 */
export function writeStl(mesh, { name = 'Vasecreator' } = {}) {
  const { positions: p, triangles: t } = mesh;
  const count = t.length / 3;
  const buffer = new ArrayBuffer(84 + 50 * count);
  const view = new DataView(buffer);
  // The header must not start with "solid", or some readers take it for ASCII STL.
  const header = `${STL_HEADER}: ${String(name)}`.replace(/[^\x20-\x7e]/g, '?').slice(0, 80);
  for (let i = 0; i < header.length; i++) view.setUint8(i, header.charCodeAt(i));
  view.setUint32(80, count, true);
  let o = 84;
  for (let f = 0; f < count; f++) {
    const a = 3 * t[3 * f];
    const b = 3 * t[3 * f + 1];
    const c = 3 * t[3 * f + 2];
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (len > 0) { nx /= len; ny /= len; nz /= len; }
    view.setFloat32(o, nx, true); view.setFloat32(o + 4, ny, true); view.setFloat32(o + 8, nz, true);
    view.setFloat32(o + 12, p[a], true); view.setFloat32(o + 16, p[a + 1], true); view.setFloat32(o + 20, p[a + 2], true);
    view.setFloat32(o + 24, p[b], true); view.setFloat32(o + 28, p[b + 1], true); view.setFloat32(o + 32, p[b + 2], true);
    view.setFloat32(o + 36, p[c], true); view.setFloat32(o + 40, p[c + 1], true); view.setFloat32(o + 44, p[c + 2], true);
    view.setUint16(o + 48, 0, true);
    o += 50;
  }
  return buffer;
}
