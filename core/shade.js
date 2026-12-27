// A small software rasteriser for the pot's beads (issue #23): the server
// draws the pot itself, with no WebGL and no browser. Each bead segment of
// the toolpath preview is a tube with the bead's own cross-section (bead
// width across, layer height up), drawn as triangles into a depth buffer and
// lit by one light. Pure arithmetic and core/math.js, so every engine gives
// the same bytes.
//
// The projection is orthographic, so a millimetre is the same number of
// pixels anywhere in the picture and a ruler can be read against the pot.

import { KIND } from './toolpath.js';
import { TAU, dcos, dsin, radians } from './math.js';

/** A bead is drawn a little taller than its layer so stacked layers never show a crack (as render/beads.js does). */
const HEIGHT_OVERLAP = 1.06;
/** Two segments meeting sharper than this do not share a corner: the bead turns back on itself. */
const HAIRPIN = -0.5;
/** Two beads meeting at more than about 20° are lit each on its own, so the turn shows (cos 20°). */
const CREASE = 0.94;

// The corners of a bead's cross-section, round from its outer side, and
// how far out each lies. Eight, on the ellipse, read as round at a thousand
// pixels. A bead a few pixels across is a box: four corners at 45°, pushed
// out to the bead's full width and height so stacked layers still meet, and
// with its outer face square to the wall, so it can be lit flat.
const ROOT2 = Math.sqrt(2);
const RINGS = new Map([[8, 0, 1], [4, 1, ROOT2]].map(([count, half, reach]) => {
  const angle = (k) => (TAU * (k + half / 2)) / count;
  return [count, {
    cos: Float64Array.from({ length: count }, (_, k) => dcos(angle(k))),
    sin: Float64Array.from({ length: count }, (_, k) => dsin(angle(k))),
    reach,
  }];
}));

/** Whether the move ending at a point of this kind lays clay. */
export const isBead = (k) => k >= KIND.outer && k <= KIND.connector;

/**
 * A camera looking at the pot's axis from `azimuthDeg` round (0 is +x, −90
 * is the front, −y) and `elevationDeg` up. right and up span the picture;
 * forward points into it, so a larger depth lies further away.
 * @returns {{ right: number[], up: number[], forward: number[], elevationDeg: number }}
 */
export function cameraOf(azimuthDeg, elevationDeg) {
  const a = radians(azimuthDeg), e = radians(elevationDeg);
  const ca = dcos(a), sa = dsin(a), ce = dcos(e), se = dsin(e);
  const forward = [-ce * ca, -ce * sa, -se];
  const right = [-sa, ca, 0];
  // up = right × forward
  const up = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  return { right, up, forward, elevationDeg };
}

/**
 * Where the pot's beads land on the picture's axes, in mm: the least and
 * most of x (along right) and y (along up), the outside of the clay
 * included (half a bead width out from the nozzle path, the layer height down
 * from the top of the bead).
 * @returns {{ minX: number, maxX: number, minY: number, maxY: number, count: number }}
 */
export function extentOf(preview, cam) {
  const pos = preview.positions, kinds = preview.kinds;
  const n = Math.min(kinds.length, Math.floor(pos.length / 3));
  const half = preview.beadWidthMm / 2, h = preview.layerHeightMm;
  const { right, up } = cam;
  // How far half a bead reaches along up when it lies flat: seen from above, all of it.
  const flat = half * Math.sqrt(up[0] * up[0] + up[1] * up[1]);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, count = 0;
  for (let i = 0; i < n; i++) {
    if (!isBead(kinds[i]) && !(i + 1 < n && isBead(kinds[i + 1]))) continue;
    const x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2];
    const sx = x * right[0] + y * right[1] + z * right[2];
    const sy = x * up[0] + y * up[1] + z * up[2];
    const low = sy - h * up[2];
    if (sx < minX) minX = sx;
    if (sx > maxX) maxX = sx;
    if (Math.min(sy, low) < minY) minY = Math.min(sy, low);
    if (Math.max(sy, low) > maxY) maxY = Math.max(sy, low);
    count++;
  }
  if (count === 0) return { minX: 0, maxX: 0, minY: 0, maxY: 0, count };
  return { minX: minX - half, maxX: maxX + half, minY: minY - flat, maxY: maxY + flat, count };
}

/**
 * Draws every bead of the preview into img and depth.
 * @param {import('./pixels.js').Rgb} img
 * @param {Float32Array} depth one per pixel, Infinity where nothing is drawn yet
 * @param {object} preview a PreviewResult
 * @param {{ cam: object, scale: number, ox: number, oy: number, light: number[],
 *   ambient: number, diffuse: number, colourOf: (i: number) => readonly number[],
 *   shadeOf?: (i: number) => number, keep?: Uint8Array | null, stack?: number, ring?: 4 | 8, detail?: number }} opts
 *   scale px a mm; (ox, oy) the pixel of the axis at z 0; light the direction
 *   towards the light; colourOf(i) the colour of the bead ending at point i;
 *   shadeOf(i), when given, scales the light at point i.
 *   keep, when given, says per point: 1 drawn, 2 passed over (the bead runs
 *   on to the next point drawn), 0 passed over and the bead broken there.
 *   stack: each layer drawn stands for this many (those passed over below it).
 *   detail: how much of the bead's up-and-down curve the light shows, 1 all
 *   of it; layers a pixel or two high are lit nearly flat, as one wall, or
 *   they would shimmer in stripes.
 */
export function drawBeads(img, depth, preview, opts) {
  const { cam, scale, ox, oy, light, ambient, diffuse, colourOf, shadeOf = null, keep = null, stack = 1, ring = 8, detail = 1 } = opts;
  const pos = preview.positions, kinds = preview.kinds;
  const n = Math.min(kinds.length, Math.floor(pos.length / 3));
  const W = img.width, H = img.height, data = img.data;
  const [rx, ry, rz] = cam.right, [ux, uy, uz] = cam.up, [fx, fy, fz] = cam.forward;
  const [lx, ly, lz] = light;
  const h = preview.layerHeightMm;
  const halfW = preview.beadWidthMm / 2;
  // A layer drawn for others below it reaches down over them.
  const drawnHalfH = (h * stack * HEIGHT_OVERLAP) / 2;
  const { cos: RING_COS, sin: RING_SIN, reach } = RINGS.get(ring) ?? RINGS.get(8);
  const RING = RING_COS.length;

  // Two rings: the one at the last point drawn and the one at this point.
  // Each corner holds x, y, depth, the light on the bead arriving and on the
  // bead leaving, and how much it faces the camera.
  const STRIDE = 6;
  let ringA = new Float64Array(RING * STRIDE), ringB = new Float64Array(RING * STRIDE);
  let haveA = false;
  let last = -1;
  let shade = 1;

  // The light round a bead running along t, into slot `slot` of ringB's corners.
  function lightRing(tx, ty, tz, slot) {
    let sx = ty, sy = -tx;
    const ls = Math.sqrt(sx * sx + sy * sy);
    if (ls > 1e-9) { sx /= ls; sy /= ls; } else { sx = 1; sy = 0; }
    const vx = sy * tz, vy = -sx * tz, vz = sx * ty - sy * tx;
    for (let k = 0; k < RING; k++) {
      const c = RING_COS[k], s = RING_SIN[k];
      // The normal of an ellipse: across / its half width, up / its half height.
      let nx = (sx * c) / halfW + (vx * s * detail) / drawnHalfH;
      let ny = (sy * c) / halfW + (vy * s * detail) / drawnHalfH;
      let nz = (vz * s * detail) / drawnHalfH;
      const ln = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx /= ln; ny /= ln; nz /= ln;
      const lit = nx * lx + ny * ly + nz * lz;
      ringB[STRIDE * k + slot] = (ambient + diffuse * (lit > 0 ? lit : 0)) * shade;
      if (slot === 3) ringB[STRIDE * k + 5] = -(nx * fx + ny * fy + nz * fz);
    }
  }

  for (let i = 0; i < n; i++) {
    const mark = keep === null ? 1 : keep[i];
    if (mark === 0) { haveA = false; last = -1; continue; }
    if (mark === 2) continue;
    // The next point drawn after this one, for the bead's direction.
    let next = i + 1;
    if (keep !== null) while (next < n && keep[next] === 2) next++;
    const inBead = last >= 0 && isBead(kinds[i]);
    const outBead = next < n && (keep === null || keep[next] === 1) && isBead(kinds[next]);
    if (!inBead && !outBead) { haveA = false; last = i; continue; }
    const x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2];
    let ax = 0, ay = 0, az = 0, la = 0;
    if (inBead) {
      ax = x - pos[3 * last]; ay = y - pos[3 * last + 1]; az = z - pos[3 * last + 2];
      la = Math.sqrt(ax * ax + ay * ay + az * az);
      if (la > 1e-9) { ax /= la; ay /= la; az /= la; }
    }
    let bx = 0, by = 0, bz = 0, lb = 0;
    if (outBead) {
      bx = pos[3 * next] - x; by = pos[3 * next + 1] - y; bz = pos[3 * next + 2] - z;
      lb = Math.sqrt(bx * bx + by * by + bz * bz);
      if (lb > 1e-9) { bx /= lb; by /= lb; bz /= lb; }
    }
    if (la <= 1e-9) { ax = bx; ay = by; az = bz; la = lb; }
    if (lb <= 1e-9) { bx = ax; by = ay; bz = az; lb = la; }
    if (la <= 1e-9) { ax = bx = 1; ay = by = az = bz = 0; }
    // The ring stands on the mean of the two directions, cut on the slant so
    // the bead keeps its width through the turn; a bead that turns back on
    // itself has no corner to share and keeps the arriving direction.
    const turn = ax * bx + ay * by + az * bz;
    let tx = ax, ty = ay, tz = az, mitre = 1;
    if (turn > HAIRPIN) {
      tx = ax + bx; ty = ay + by; tz = az + bz;
      const lt = Math.sqrt(tx * tx + ty * ty + tz * tz);
      tx /= lt; ty /= lt; tz /= lt;
      mitre = 1 / Math.max(0.5, tx * ax + ty * ay + tz * az);
    }
    // The bead's side lies flat (square to the path and to up); its up is square to both.
    let sx = ty, sy = -tx;
    const ls = Math.sqrt(sx * sx + sy * sy);
    if (ls > 1e-9) { sx /= ls; sy /= ls; } else { sx = 1; sy = 0; }
    const vx = sy * tz, vy = -sx * tz, vz = sx * ty - sy * tx;
    // z is the top of the bead; one that stands for layers below it reaches
    // down over them, never below the bed.
    const tall = Math.min(h * stack, Math.max(z, h));
    const centreZ = z - tall / 2;
    const halfH = (tall * HEIGHT_OVERLAP) / 2;
    for (let k = 0; k < RING; k++) {
      const c = RING_COS[k] * reach, s = RING_SIN[k] * reach;
      const px = x + sx * halfW * mitre * c + vx * halfH * s;
      const py = y + sy * halfW * mitre * c + vy * halfH * s;
      const pz = centreZ + vz * halfH * s;
      const at = STRIDE * k;
      ringB[at] = ox + (px * rx + py * ry + pz * rz) * scale;
      ringB[at + 1] = oy - (px * ux + py * uy + pz * uz) * scale;
      ringB[at + 2] = px * fx + py * fy + pz * fz;
    }
    // A gentle bend is lit as one smooth bead; at a sharper one (a Pattern's
    // node) each bead keeps its own light, so the in and out read as facets.
    shade = shadeOf === null ? 1 : shadeOf(i);
    if (turn > CREASE) {
      lightRing(tx, ty, tz, 3);
      for (let k = 0; k < RING; k++) ringB[STRIDE * k + 4] = ringB[STRIDE * k + 3];
    } else {
      lightRing(bx, by, bz, 4);
      lightRing(ax, ay, az, 3);
    }
    if (inBead && haveA) {
      const colour = colourOf(i);
      for (let k = 0; k < RING; k++) {
        const a0 = STRIDE * k, a1 = STRIDE * ((k + 1) % RING);
        // A quad that faces away on the whole lies behind the bead's own front (a bead's section is convex).
        if (ringA[a0 + 5] + ringA[a1 + 5] + ringB[a0 + 5] + ringB[a1 + 5] < -0.1) continue;
        triangle(ringA, a0, a0 + 4, ringB, a0, a0 + 3, ringB, a1, a1 + 3, colour);
        triangle(ringA, a0, a0 + 4, ringB, a1, a1 + 3, ringA, a1, a1 + 4, colour);
      }
    }
    const t = ringA; ringA = ringB; ringB = t;
    haveA = true;
    last = i;
  }

  // One triangle, its corners at p[a], q[b], r[c] (x, y, depth) with their
  // light at p[pa], q[qb], r[rc], lit corner to corner, behind what is already nearer.
  function triangle(p, a, pa, q, b, qb, r, c, rc, colour) {
    let x0 = p[a], y0 = p[a + 1];
    let x1 = q[b], y1 = q[b + 1];
    let x2 = r[c], y2 = r[c + 1];
    let d0 = p[a + 2], d1 = q[b + 2], d2 = r[c + 2];
    let i0 = p[pa], i1 = q[qb], i2 = r[rc];
    let area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (area === 0 || area !== area) return;
    if (area < 0) {
      let t = x1; x1 = x2; x2 = t;
      t = y1; y1 = y2; y2 = t;
      t = d1; d1 = d2; d2 = t;
      t = i1; i1 = i2; i2 = t;
      area = -area;
    }
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const maxX = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const maxY = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
    if (minX > maxX || minY > maxY) return;
    const inv = 1 / area;
    const cr = colour[0], cg = colour[1], cb = colour[2];
    // The edge functions (positive inside, the corners counter-clockwise on
    // the picture) change by a fixed amount a pixel across, so each row is
    // cut to the span where all three hold before its pixels are visited.
    const a0 = y1 - y2, a1 = y2 - y0, a2 = y0 - y1;
    const xs = minX + 0.5;
    for (let py = minY; py <= maxY; py++) {
      const yc = py + 0.5;
      const s0 = (x1 - xs) * (y2 - yc) - (x2 - xs) * (y1 - yc);
      const s1 = (x2 - xs) * (y0 - yc) - (x0 - xs) * (y2 - yc);
      const s2 = area - s0 - s1;
      let lo = minX, hi = maxX;
      if (a0 > 0) lo = Math.max(lo, minX + Math.ceil(-s0 / a0)); else if (a0 < 0) hi = Math.min(hi, minX + Math.floor(s0 / -a0)); else if (s0 < 0) continue;
      if (a1 > 0) lo = Math.max(lo, minX + Math.ceil(-s1 / a1)); else if (a1 < 0) hi = Math.min(hi, minX + Math.floor(s1 / -a1)); else if (s1 < 0) continue;
      if (a2 > 0) lo = Math.max(lo, minX + Math.ceil(-s2 / a2)); else if (a2 < 0) hi = Math.min(hi, minX + Math.floor(s2 / -a2)); else if (s2 < 0) continue;
      for (let px = lo; px <= hi; px++) {
        const k = px - minX;
        const w0 = s0 + a0 * k;
        if (w0 < 0) continue;
        const w1 = s1 + a1 * k;
        if (w1 < 0) continue;
        const w2 = area - w0 - w1;
        if (w2 < 0) continue;
        const d = (w0 * d0 + w1 * d1 + w2 * d2) * inv;
        const at = py * W + px;
        if (d >= depth[at]) continue;
        depth[at] = d;
        const lit = (w0 * i0 + w1 * i1 + w2 * i2) * inv;
        const o = 3 * at;
        const r = cr * lit, g = cg * lit, bl = cb * lit;
        data[o] = r > 255 ? 255 : r;
        data[o + 1] = g > 255 ? 255 : g;
        data[o + 2] = bl > 255 ? 255 : bl;
      }
    }
  }
}
