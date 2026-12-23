// Geometry morph (design §9.6, D23): a soft map that reshapes the whole form
// before patterns are applied.
//
// A map is evaluated at (x, v): x = repeats · u around the pot (u on the
// outline, as for patterns, so it follows the twist) and v = z / H over the
// full height, 0 at the base and 1 at the rim, without repeating. It gives
// −1…1, and the radial push is strengthMm × blend × value, added to the
// profile radius before the footprint, the pattern and the minimum-radius
// clamp (core/toolpath.js). Every map is periodic in x with period 1, so
// whole repeats meet with no seam. Image maps are blurred by softnessMm (as
// σ = softness / 2, converted to texels per axis) and sampled bilinearly,
// wrapping around and clamped in v. Maths from core/math.js only.
//
// Facets (D69) are the exception: flat faces calculated from the profile
// itself (createFacets), so they stay flat when the shape changes. Their
// push is in mm and doesn't use the strength; the swatch shows them on a
// plain cylinder (SHAPES).
//
// A map of your own (D116, issue #21) is a bitmap of levels, one digit 0–9
// a cell, in design.assets under a 'map:' id, written as rows, top row
// first. It is stretched once over the whole pot: its columns round from
// angle 0 (u = 0, so the seam never moves it, and it turns with the
// twist), its rows from the rim down to the foot. Its own average lies on
// the outline and the level furthest from it pushes by the strength, so it
// is −1…1 as the built-in maps are and a map of one level is no Morph.
// Softness is a Gaussian blur of it in mm (σ = softness / 2), mirrored at
// the rim and the foot, worked in closed form on a fine table
// (softenedLevels), so it acts from the first half millimetre on a map of
// any size.

import { PI, TAU, dcos, derf, dexp, dsin, smoothstep } from './math.js';
import { bumpsAlong, gridFeatures, gridSampler, preparedRaster } from './raster.js';
import { createProfile } from './profile.js';
import { createPlan } from './plan.js';
import { MAX_BITMAP_CELLS } from './patterns.js';

export const FACETS_MAP = 'lib:facets@1';

export const MORPH_MAPS = Object.freeze([
  Object.freeze({ id: 'lib:lobes@1', name: 'Lobes' }),
  Object.freeze({ id: 'lib:lean@1', name: 'Lean' }),
  Object.freeze({ id: 'lib:waist@1', name: 'Waist' }),
  Object.freeze({ id: 'lib:swirl@1', name: 'Swirl' }),
  Object.freeze({ id: 'lib:blobs@1', name: 'Blobs' }),
  Object.freeze({ id: FACETS_MAP, name: 'Facets' }),
]);

/** Defaults for a new morph (design §13). */
export const MORPH_DEFAULTS = Object.freeze({ map: 'lib:lobes@1', softnessMm: 24, strengthMm: 16, repeats: 4, blend: 0.8 });

/**
 * The Facets layout a new Facets morph starts with (D69): 4 staggered rows,
 * half irregular, a 20 mm round band at the rim. Facets around is the
 * morph's repeats (at least FACETS_MIN_AROUND), the edges' rounding its softness.
 */
export const FACETS_DEFAULTS = Object.freeze({ rows: 4, stagger: true, irregularity: 0.5, seed: 1, rimMm: 20 });
/** What picking Facets sets besides the layout: 6 around, edges rounded 2 mm, all of it. */
export const FACETS_START = Object.freeze({ repeats: 6, softnessMm: 2, blend: 1 });
export const FACETS_MIN_AROUND = 3;

/**
 * Picking a map from None starts from the defaults (design §13), but with a
 * 6 mm push instead of 16: at 16 mm most maps tip the presets past 45° or into
 * the fine-pattern warning; at 6 mm only the steep-necked Classic vase (Lean,
 * Swirl, Blobs) and the Square planter (Blobs) still lean past 45°.
 */
export const MORPH_START_STRENGTH_MM = 6;

/**
 * The morph the app starts when a map is picked. Facets start from their own
 * layout (D69), not the last map's numbers; another map keeps the numbers of
 * `was` (without its facets), unless `was` was Facets.
 * @param {string} map
 * @param {object | null} was the morph being replaced
 * @returns {object}
 */
export function newMorph(map, was) {
  const { map: _map, ...defaults } = MORPH_DEFAULTS;
  const start = { ...defaults, strengthMm: MORPH_START_STRENGTH_MM };
  if (map === FACETS_MAP) return { ...start, ...FACETS_START, map, facets: { ...FACETS_DEFAULTS } };
  const { facets: _facets, ...rest } = was || {};
  const kept = was?.map === FACETS_MAP ? {} : rest;
  // A map of your own goes once round (D116); a built-in map after one starts from its own repeats.
  if (isOwnMap(map)) return { ...start, ...kept, map, repeats: 1 };
  if (isOwnMap(was?.map)) kept.repeats = start.repeats;
  return { ...start, ...kept, map };
}

// ---------------------------------------------------------------------------
// A map of your own (D116)

/** The id of a map of your own starts with this; its asset is { kind: 'levels', name, rows }. */
export const OWN_MAP_PREFIX = 'map:';
/** The most levels a map of your own has across or up (D116): as many as a drawing's cells. */
export const MAX_MAP_CELLS = MAX_BITMAP_CELLS;

/** Whether an id names a map of your own (it may still be missing from the design's assets). */
export function isOwnMap(id) {
  return typeof id === 'string' && id.length > OWN_MAP_PREFIX.length && id.startsWith(OWN_MAP_PREFIX);
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Why a map's rows can't be read, in words an AI can act on (as recipeFault
 * says it for a drawing), or null. `rows` is a list of strings of digits
 * 0–9, top row first; row numbers count from the top, as written.
 * @param {unknown} rows
 * @returns {string | null}
 */
export function levelsFault(rows) {
  if (!Array.isArray(rows)) return 'rows is a list of strings of digits 0 to 9, top row first';
  if (rows.length === 0) return 'rows is an empty list: write one string of digits per row, top row first';
  if (rows.length > MAX_MAP_CELLS) return `at most ${MAX_MAP_CELLS} levels a side: rows has ${rows.length} rows`;
  for (let i = 0; i < rows.length; i++) {
    if (typeof rows[i] !== 'string') return `row ${i + 1} is not a string of digits 0 to 9`;
  }
  // The length most rows share is the map's; the first row off it is named.
  const counts = new Map();
  for (const row of rows) counts.set(row.length, (counts.get(row.length) ?? 0) + 1);
  let width = rows[0].length;
  for (const [length, n] of counts) if (n > counts.get(width)) width = length;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].length !== width) {
      return rows.length === 2
        ? `row 1 has ${plural(rows[0].length, 'level')}, row 2 has ${rows[1].length}: every row needs the same number`
        : `row ${i + 1} has ${plural(rows[i].length, 'level')}, the others have ${width}`;
    }
  }
  if (width === 0) return 'the rows are empty strings: write one digit per level';
  if (width > MAX_MAP_CELLS) return `at most ${MAX_MAP_CELLS} levels a side: the rows have ${width} levels`;
  for (let i = 0; i < rows.length; i++) {
    const bad = rows[i].match(/[^0-9]/);
    if (bad) return `only digits 0 to 9 are levels: row ${i + 1} has ${JSON.stringify(bad[0])}`;
  }
  return null;
}

/**
 * A map's levels as values round their own average (D116): each level less
 * the average of all, over the largest distance from it, so the furthest
 * level is ±1 and a map of one level is 0 everywhere. Row 0 is the top row.
 * @param {string[]} rows readable (levelsFault is null)
 * @returns {{ columns: number, rows: number, values: Float32Array, spread: number }} spread 0 for one level
 */
export function levelValues(rows) {
  const R = rows.length;
  const W = rows[0].length;
  const values = new Float32Array(W * R);
  let sum = 0;
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < W; c++) {
      const level = rows[r].charCodeAt(c) - 48;
      values[r * W + c] = level;
      sum += level;
    }
  }
  const average = sum / (W * R);
  let spread = 0;
  for (let i = 0; i < values.length; i++) spread = Math.max(spread, Math.abs(values[i] - average));
  for (let i = 0; i < values.length; i++) values[i] = spread > 0 ? (values[i] - average) / spread : 0;
  return { columns: W, rows: R, values, spread };
}

// The pot's widest round at r = 1 times its widest radius, sampled at fixed
// heights: what a map's softness in mm is read against round the pot, as an
// image map's is against the widest layer, but the same at every layer
// height (the toolpath's widest is read at the layer tops).
function widestRoundMm(design) {
  const profile = createProfile(design.form.profile);
  const H = design.form.height;
  let widest = 0;
  for (const k of design.form.profile.knots) widest = Math.max(widest, profile.at(k.z));
  for (let i = 0; i <= 256; i++) widest = Math.max(widest, profile.at((H * i) / 256));
  return widest * createPlan(design.form.plan).unitPerimeter;
}

// Softness of a map of your own (D116, review rounds 1 and 2). The sharp
// map is its levels held at their cells' middles with straight runs
// between: a sum of tents, one a cell, that wrap round the pot and are
// mirrored at the rim and the foot (so the blur keeps the map's average on
// the outline; held there instead, a large softness pulled it off, by
// 4.66 mm at Softness 300 on a map of 0s at the ends). A Gaussian blur of
// a tent is known in closed form, so the blurred map is worked exactly at
// the points of a fine table and read bilinearly between them. Each cell
// has an odd number of points, so its middle is one of them, and as the
// softness goes to 0 the table goes to the sharp map with no step.
// (Blurring the map's own few cells, as an image's pixels are, did nothing
// to a small map until σ reached a quarter cell, then jumped.) The table's
// step is σ / 4 or finer, within 1024 points a side. Measured in review
// round 3 (the reviewer's accuracy.mjs, 2,003 × 41 points a case against a
// Gaussian of the mirrored map), any map reads within about 0.18 mm of 10,
// 1.8 % of strength × blend. It is worst where the 1024 points hold the
// step, at about a cell / 15 on a map of 64: at Softness 0.5 to 2 on the
// Classic vase, up to about 10 on a pot 3 m wide. (3 points a cell, before
// review round 2, read up to 0.83 mm off.)

/** About the fewest points a side of the softened table has. */
const SOFT_TABLE_SIDE = 256;
/** About the most: a table of 1024 × 1024 is 4 MB. */
const SOFT_TABLE_MOST = 1024;
/**
 * Table points to σ, within SOFT_TABLE_MOST. Read bilinearly between them,
 * one change of slope Δ at a cell's middle reads about 0.05 × Δ × step² / σ
 * off the Gaussian: 0.003 × Δ × σ at this step, more where the cap holds it.
 */
const POINTS_PER_SIGMA = 4;
// Past 8.5 σ the Gaussian's tail is under 1e-16, so a ramp there is its own blur.
const TAIL = 8.5;
/**
 * A σ under a nanometre blurs nothing that prints, so the map is read sharp:
 * far below the 0.5 mm step of the Softness control, and above the σ that
 * the division by the pot's width or height turns into 0.
 */
const SHARP_BELOW_MM = 1e-6;
const INV_SQRT2 = 0.7071067811865476;
const INV_SQRT_TAU = 0.3989422804014327;

// The ramp max(s, 0) blurred by a Gaussian of σ: s Φ(s/σ) + σ φ(s/σ).
function blurredRamp(s, sigma) {
  const x = s / sigma;
  if (x > TAIL) return s;
  if (x < -TAIL) return 0;
  return 0.5 * s * (1 + derf(x * INV_SQRT2)) + sigma * INV_SQRT_TAU * dexp(-0.5 * x * x);
}

// A tent 1 at 0 and 0 from ±h, blurred by σ, at s: the ramps' second difference over h.
function blurredTent(s, h, sigma) {
  return (blurredRamp(s + h, sigma) - 2 * blurredRamp(s, sigma) + blurredRamp(s - h, sigma)) / h;
}

// Points a cell, odd so that a cell's middle is a point: about
// SOFT_TABLE_SIDE a side, or more, for a step of σ / POINTS_PER_SIGMA,
// within SOFT_TABLE_MOST.
function pointsPerCell(cells, sigmaCells) {
  const odd = (n) => (n % 2 ? n : n - 1);
  const least = odd(Math.max(1, Math.floor(SOFT_TABLE_SIDE / cells)));
  const most = Math.max(least, odd(Math.floor(SOFT_TABLE_MOST / cells)));
  const want = Math.ceil(POINTS_PER_SIGMA / sigmaCells);
  return want <= least ? least : Math.min(most, want % 2 ? want : want + 1);
}

// A tent blurred and repeated every `period` points: at d points from its middle.
function periodicTent(period, h, sigma) {
  const tent = new Float64Array(period);
  // A blur as wide as the period leaves the tent's average, h / period: the
  // next term of its Fourier series is under e^(−2π²), 3e-9 of it.
  if (sigma >= period) return tent.fill(h / period);
  const reach = h + TAIL * sigma;
  for (let d = 0; d < period; d++) {
    let sum = 0;
    for (let k = Math.ceil((d - reach) / period); k <= Math.floor((d + reach) / period); k++) sum += blurredTent(d - k * period, h, sigma);
    tent[d] = sum;
  }
  return tent;
}

const nonzero = (w) => w > 1e-15 || w < -1e-15;

// A periodic tent as weights for the points `start`, `start` + 1, … on from
// a middle (start ≤ 0), to add up without wrapping and fold once after.
function tentKernel(tent) {
  const N = tent.length;
  let reach = 0;
  for (let d = 1; d < N; d++) if (nonzero(tent[d])) reach = Math.max(reach, Math.min(d, N - d));
  if (2 * reach + 1 >= N) return { weights: tent, start: 0 };
  const weights = new Float64Array(2 * reach + 1);
  for (let t = 0; t <= 2 * reach; t++) weights[t] = tent[(t - reach + N) % N];
  return { weights, start: -reach };
}

const softened = new Map();

/**
 * A map's values blurred by σ round the pot and up it (as fractions of the
 * round and of the height), on a table of columns·sx × rows·sy points, row
 * 0 at the rim, where point c·sx + (sx − 1)/2 is column c's middle and the
 * same up. Cached, as a drag reuses it.
 * @returns {{ values: Float32Array, width: number, height: number }}
 */
function softenedLevels(rows, grid, sigmaRound, sigmaUp) {
  const key = `${sigmaRound}|${sigmaUp}|${rows.join('/')}`;
  const hit = softened.get(key);
  if (hit) return hit;
  const W = grid.columns;
  const R = grid.rows;
  const v = grid.values;
  // A map one cell wide (or high) is the same all round (or all the way up).
  const sx = W === 1 ? 1 : pointsPerCell(W, sigmaRound * W);
  const sy = R === 1 ? 1 : pointsPerCell(R, sigmaUp * R);
  const NX = W * sx;
  const NY = R * sy;
  // Round the pot, in table points: a column's tent blurred, d points on
  // from its middle, with the turns either side that reach it.
  const { weights: kernel, start } = tentKernel(periodicTent(NX, sx, sigmaRound * NX));
  const L = kernel.length;
  // Up the pot the rows are mirrored at the rim and the foot (row −1 is row
  // 0 again, row R is row R − 1, and so on), so a blur of any size keeps
  // the map's average on the outline, as round the pot the wrap does. On
  // the sharp map this is the same as holding the top and bottom rows to
  // the rim and the foot. In table points the rim is at −0.5, so a middle
  // m has its mirror image at −1 − m, and the whole repeats every 2·NY.
  // One row mirrored is the same level everywhere. Each table row keeps the
  // map rows that reach it, and their weights.
  const period = 2 * NY;
  const tentUp = periodicTent(period, sy, sigmaUp * NY);
  const tentAt = (d) => tentUp[((d % period) + period) % period];
  const upFrom = new Int32Array(NY + 1);
  const upRows = [];
  const upWeights = [];
  for (let j = 0; j < NY; j++) {
    for (let r = 0; r < R; r++) {
      const middle = r * sy + (sy - 1) / 2;
      const w = R === 1 ? 1 : tentAt(j - middle) + tentAt(j + 1 + middle);
      if (nonzero(w)) {
        upRows.push(r);
        upWeights.push(w);
      }
    }
    upFrom[j + 1] = upRows.length;
  }
  // Round the pot: levels at the columns' middles, blurred into `line`.
  const unwrapped = new Float64Array(NX + L);
  const blurRound = (levels, at, line) => {
    unwrapped.fill(0);
    for (let c = 0; c < W; c++) {
      const level = levels[at + c];
      if (level === 0) continue;
      const base = c * sx + (sx - 1) / 2;
      for (let t = 0; t < L; t++) unwrapped[base + t] += level * kernel[t];
    }
    line.fill(0);
    for (let k = 0; k < NX + L; k++) {
      const i = k + start;
      line[i < 0 ? i + NX : i >= NX ? i - NX : i] += unwrapped[k];
    }
  };
  // The blur is separable: round the map's own rows and then up the table,
  // or up the map's own columns and then round the table, whichever is less.
  const values = new Float32Array(NX * NY);
  const line = new Float64Array(NX);
  const upCount = upRows.length;
  if (R * (W * L + NX) + upCount * NX <= upCount * W + NY * (W * L + NX)) {
    const round = new Float64Array(R * NX);
    for (let r = 0; r < R; r++) blurRound(v, r * W, round.subarray(r * NX, (r + 1) * NX));
    for (let j = 0; j < NY; j++) {
      line.fill(0);
      for (let k = upFrom[j]; k < upFrom[j + 1]; k++) {
        const w = upWeights[k];
        const from = upRows[k] * NX;
        for (let i = 0; i < NX; i++) line[i] += w * round[from + i];
      }
      values.set(line, j * NX);
    }
  } else {
    const column = new Float64Array(W);
    for (let j = 0; j < NY; j++) {
      column.fill(0);
      for (let k = upFrom[j]; k < upFrom[j + 1]; k++) {
        const w = upWeights[k];
        const from = upRows[k] * W;
        for (let c = 0; c < W; c++) column[c] += w * v[from + c];
      }
      blurRound(column, 0, line);
      values.set(line, j * NX);
    }
  }
  const entry = { values, width: NX, height: NY };
  // The last eight kept, as a drag back and forth comes by them again, within
  // 16 MB: a table of a small blur can be 4 MB, one of a wide blur 150 kB.
  softened.set(key, entry);
  let bytes = 0;
  for (const kept of softened.values()) bytes += kept.values.byteLength;
  while (softened.size > 8 || (softened.size > 1 && bytes > 16 * 1024 * 1024)) {
    const [oldest, kept] = softened.entries().next().value;
    softened.delete(oldest);
    bytes -= kept.values.byteLength;
  }
  return entry;
}

// Integer hash to [0, 1): a fixed pseudo-random layout, never Math.random.
function hash01(n) {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * A fixed share 0…1 for a face of the Facets layout and its Shuffle seed:
 * where the face's slant lies between Slant and To (D71).
 */
export function facetShare(face, seed) {
  return hash01(face * 131 + Math.round(seed) * 7919 + 17);
}

// Blobs: five soft bumps per repeat, in and out, at fixed places.
const BLOBS = [];
for (let k = 0; k < 5; k++) {
  BLOBS.push({
    x: (k + 0.6 * hash01(4 * k + 1)) / 5,
    v: 0.15 + 0.7 * hash01(4 * k + 2),
    rx: 0.16 + 0.08 * hash01(4 * k + 3),
    rv: 0.14 + 0.08 * hash01(4 * k + 4),
    sign: k & 1 ? -1 : 1,
  });
}

function blobs(x, v) {
  let s = 0;
  for (let k = 0; k < BLOBS.length; k++) {
    const b = BLOBS[k];
    let dx = x - b.x;
    dx -= Math.round(dx);
    const qx = dx / b.rx;
    const qv = (v - b.v) / b.rv;
    const q = qx * qx + qv * qv;
    if (q < 1) {
      const t = 1 - q;
      s += b.sign * t * t;
    }
  }
  return s > 1 ? 1 : s < -1 ? -1 : s;
}

/**
 * Flat faces round a form (D69). Each face is a plane tangent to the form at
 * a point (its centre) in `rows` rows of `around`, moved in by cos(π/around)
 * so the edges between faces lie about on the form and the faces sink in.
 * The radius at (z, θ) is the nearest plane along the ray from the axis,
 * among the faces of the row z lies in and the rows next to it (so a plane
 * never cuts a neck far above its own row), with the edges rounded by a
 * smooth minimum `softnessMm` wide. The push is that radius less the form's,
 * times `blend`, fading to round over `rimMm` below the rim.
 * @param {(z: number) => number} radiusAt the form's radius, z in 0…H
 * @param {number} H
 * @param {{ around: number, rows: number, stagger: boolean, irregularity: number, seed: number,
 *   rimMm: number, softnessMm: number, blend: number }} o
 * @returns {{ at(z: number, u: number): number, facetAt(z: number, u: number): number, faces: number }}
 *   u is the share of a turn (θ = 2πu); facetAt gives the face whose plane is nearest, row · around + i
 */
export function createFacets(radiusAt, H, o) {
  const n = Math.max(FACETS_MIN_AROUND, Math.round(o.around));
  const rows = Math.max(1, Math.round(o.rows));
  const rowH = H / rows;
  const inset = dcos(PI / n);
  const seed = Math.round(o.seed) * 7919;
  const irr = o.irregularity;
  const slopeAt = (z) => {
    const dz = Math.min(1, H / 4);
    const lo = Math.max(z - dz, 0);
    const hi = Math.min(z + dz, H);
    return hi > lo ? (radiusAt(hi) - radiusAt(lo)) / (hi - lo) : 0;
  };
  // Rows only exist where the faces lean out less from row to row going up
  // (a barrel): on a straight or hollow wall every row's planes would run
  // on into the others and the rows would merge into one ring. So a row's
  // faces lean at least `drop` less than the row below, a lean whose row
  // edges sit a quarter of the faces' depth in, centred so that on a shape
  // that already bulges enough nothing changes.
  const lean = new Float64Array(rows);
  if (rows > 1) {
    let mean = 0;
    for (let j = 0; j < rows; j++) mean += radiusAt(rowH * (j + 0.5)) / rows;
    const drop = ((1 - inset) * mean) / rowH;
    let prev = Infinity;
    let added = 0;
    for (let j = 0; j < rows; j++) {
      const own = slopeAt(rowH * (j + 0.5));
      lean[j] = Math.min(own, prev - drop);
      prev = lean[j];
      lean[j] -= own;
      added += lean[j] / rows;
    }
    for (let j = 0; j < rows; j++) lean[j] -= added;
  }
  const faces = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < n; i++) {
      const k = seed + j * 1009 + i * 31;
      const zc = Math.min(Math.max(rowH * (j + 0.5) + irr * 0.3 * rowH * (2 * hash01(k + 1) - 1), 0), H);
      const th = (TAU * (i + (o.stagger && j % 2 === 1 ? 0.5 : 0) + irr * 0.35 * (2 * hash01(k + 2) - 1))) / n;
      faces.push({ row: j, zc, r: inset * radiusAt(zc), slope: inset * (slopeAt(zc) + lean[j]), c: dcos(th), s: dsin(th) });
    }
  }
  const soft = Math.max(o.softnessMm, 0);
  const rim = Math.max(o.rimMm, 0);
  const blend = o.blend;

  // The nearest plane along the ray (and the next nearest, for the rounding).
  let best = 0;
  let second = 0;
  let bestFace = -1;
  function nearest(z, u) {
    const zz = z < 0 ? 0 : z > H ? H : z;
    const row = Math.min(rows - 1, Math.max(0, Math.floor(zz / rowH)));
    const a = TAU * (u - Math.floor(u));
    const ca = dcos(a);
    const sa = dsin(a);
    best = Infinity;
    second = Infinity;
    bestFace = -1;
    for (let j = Math.max(0, row - 1); j <= Math.min(rows - 1, row + 1); j++) {
      for (let i = 0; i < n; i++) {
        const f = faces[j * n + i];
        const cos = ca * f.c + sa * f.s;
        if (cos < 0.05) continue;
        const rho = (f.r + f.slope * (zz - f.zc)) / cos;
        if (rho < best) { second = best; best = rho; bestFace = j * n + i; } else if (rho < second) second = rho;
      }
    }
    return zz;
  }

  return {
    faces: faces.length,
    at(z, u) {
      const zz = nearest(z, u);
      if (bestFace < 0) return 0;
      let rho = best;
      if (soft > 0 && second - best < soft) {
        const t = (soft - (second - best)) / soft;
        rho -= (t * t * soft) / 4;
      }
      let push = blend * (rho - radiusAt(zz));
      if (rim > 0 && zz > H - rim) push *= smoothstep(H, H - rim, zz);
      return push;
    },
    facetAt(z, u) {
      nearest(z, u);
      return bestFace;
    },
  };
}

// The Facets swatch: one face per repeat on a plain cylinder of radius 1,
// three staggered rows, regular; −1 at a face's centre, 1 on its edges.
const SWATCH_AROUND = 6;
const SWATCH_INSET = 1 - dcos(PI / SWATCH_AROUND);
const swatchFacets = createFacets(() => 1, 4.5, {
  around: SWATCH_AROUND, rows: 3, stagger: true, irregularity: 0, seed: 0, rimMm: 0, softnessMm: 0, blend: 1,
});
function facetsSwatch(x, v) {
  const value = 1 + (2 * swatchFacets.at(v * 4.5, x / SWATCH_AROUND)) / SWATCH_INSET;
  return value > 1 ? 1 : value < -1 ? -1 : value;
}

const SHAPES = {
  'lib:lobes@1': (x) => dcos(TAU * x),
  'lib:lean@1': (x, v) => dcos(TAU * x) * v,
  'lib:waist@1': (x, v) => {
    const s = dsin(PI * v);
    return -s * s;
  },
  'lib:swirl@1': (x, v) => dcos(TAU * (x + 0.5 * v)),
  'lib:blobs@1': blobs,
  [FACETS_MAP]: facetsSwatch,
};

// Bumps around per repeat, for the points per layer.
const FEATURES = { 'lib:lobes@1': 1, 'lib:lean@1': 1, 'lib:waist@1': 0, 'lib:swirl@1': 1, 'lib:blobs@1': 3, [FACETS_MAP]: 1 };

/** Whether id names a built-in morph map. */
export function isMorphMap(id) {
  return Object.hasOwn(SHAPES, id);
}

/**
 * Value of a built-in map.
 * @param {string} id one of MORPH_MAPS
 * @param {number} x position around, in repeats (wraps)
 * @param {number} v height share, 0 at the base and 1 at the rim (clamped)
 * @returns {number} −1…1
 */
export function evaluateMorphMap(id, x, v) {
  const shape = SHAPES[id];
  if (!shape) throw new RangeError(`Unknown morph map: ${id}`);
  const vv = v < 0 ? 0 : v > 1 ? 1 : v;
  return shape(x - Math.floor(x), vv);
}

// The bumps round the pot at a height, of a map `columns` wide and its push `at` (in mm: one under 0.1 mm is none).
const bumpsOf = (at, columns, repeats) => (z) => repeats
  * bumpsAlong(Float64Array.from({ length: columns }, (_, c) => at(z, (c + 0.5) / (columns * repeats))), columns, 1, 0, true);

/**
 * The morph of a design, ready to evaluate, or null when it has none.
 * @param {object} design a normalised design
 * @param {{ images?: Map<string, object>, perimeterMm: number }} options perimeterMm at the widest radius
 * @returns {null | { amplitude: number, repeats: number, featuresAround: number, missingImage: boolean,
 *   at(z: number, u: number): number, facetAt?(z: number, u: number): number, bumpsAt?(z: number): number }}
 *   at() is the radial push in mm; Facets add facetAt(), the face at (z, u) (D71). A drawn map and an
 *   image, whose bumps differ from height to height, add bumpsAt(), those round the pot at z; repeats ×
 *   featuresAround is the most at any
 */
export function createMorph(design, { images, perimeterMm }) {
  const morph = design.form.morph;
  if (!morph) return null;
  const H = design.form.height;
  const repeats = morph.repeats;
  if (morph.map === FACETS_MAP) {
    if (!(morph.blend > 0)) return null;
    const profile = createProfile(design.form.profile);
    const f = { ...FACETS_DEFAULTS, ...(morph.facets || {}) };
    const facets = createFacets(profile.at, H, {
      around: repeats, rows: f.rows, stagger: f.stagger, irregularity: f.irregularity, seed: f.seed,
      rimMm: f.rimMm, softnessMm: morph.softnessMm, blend: morph.blend,
    });
    // The largest push, in or out, sampled: for the points a layer needs.
    let amplitude = 0;
    for (let a = 0; a <= 48; a++) {
      for (let b = 0; b < 192; b++) {
        const p = Math.abs(facets.at((H * a) / 48, b / 192));
        if (p > amplitude) amplitude = p;
      }
    }
    if (!(amplitude > 0)) return null;
    return {
      amplitude, repeats: Math.max(FACETS_MIN_AROUND, repeats), featuresAround: 1, missingImage: false,
      at: facets.at, facetAt: facets.facetAt,
    };
  }
  const amplitude = morph.strengthMm * morph.blend;
  if (!(amplitude > 0)) return null;
  if (isMorphMap(morph.map)) {
    const shape = SHAPES[morph.map];
    return {
      amplitude, repeats, featuresAround: FEATURES[morph.map], missingImage: false,
      at(z, u) {
        const x = repeats * u;
        const v = z / H;
        return amplitude * shape(x - Math.floor(x), v < 0 ? 0 : v > 1 ? 1 : v);
      },
    };
  }
  const asset = design.assets?.[morph.map];
  if (isOwnMap(morph.map)) {
    // normaliseDesign drops a Morph whose map is not in assets; a design not normalised prints plain.
    if (asset?.kind !== 'levels' || levelsFault(asset.rows)) return null;
    const grid = levelValues(asset.rows);
    // One level everywhere pushes nowhere: the pot as it was (D116).
    if (!(grid.spread > 0)) return null;
    // Softness is a Gaussian blur of σ = softness / 2 mm, round the widest layer and up the height;
    // at 0 the map is read as it is. So is it under SHARP_BELOW_MM: a tiny Softness from an AI
    // (1e-323) gave a σ in cells of exactly 0, and the blur read 0 / 0 (the audit of 2026-12-04).
    const sigmaMm = morph.softnessMm / 2;
    const { values, width, height } = sigmaMm >= SHARP_BELOW_MM
      ? softenedLevels(asset.rows, grid, sigmaMm / Math.max(widestRoundMm(design), 1e-6), sigmaMm / H)
      : { values: grid.values, width: grid.columns, height: grid.rows };
    const sample = gridSampler(values, width, height, false);
    // Once round from u = 0, up from the foot (v 0) to the rim (v 1, the top row).
    const at = (z, u) => amplitude * sample(u, z / H);
    return {
      amplitude, repeats: 1, featuresAround: Math.max(1, gridFeatures(values, width, height).around), missingImage: false,
      at, bumpsAt: bumpsOf(at, width, 1),
    };
  }
  const hash = asset?.kind === 'image' ? asset.hash : String(morph.map).slice(4);
  const raster = String(morph.map).startsWith('img:') ? images?.get?.(hash) : undefined;
  if (!raster) return { amplitude: 0, repeats, featuresAround: 0, missingImage: String(morph.map).startsWith('img:'), at: () => 0 };
  const sigmaMm = morph.softnessMm / 2;
  const tileWidthMm = Math.max(perimeterMm / repeats, 1e-6);
  const image = preparedRaster(raster, (sigmaMm * raster.width) / tileWidthMm, (sigmaMm * raster.height) / H, false);
  const at = (z, u) => amplitude * image.sample(repeats * u, z / H);
  return {
    amplitude, repeats, featuresAround: Math.max(1, image.features.around), missingImage: false,
    at, bumpsAt: bumpsOf(at, raster.width, repeats),
  };
}
