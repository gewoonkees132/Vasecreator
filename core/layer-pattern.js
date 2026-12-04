// The Pattern (D35–D43): a bead-scale bitmap matched to the layers, set in
// design.pattern and drawn from a `bitmap` recipe (core/patterns.js).
//
// One row of the tile is one printed layer, always: row k prints on the k-th
// wall layer from the Pattern's From (mod rows), so the tile starts at From,
// as drawn, and repeats upwards (row 0 is the bottom row). One cell is one
// node, a single toolpath point. Every layer in the range has the same
// N = repeats × columns nodes at u_j = j / N (u from 0, the outline's own
// start, so the columns line up from layer to layer and follow the twist);
// node j uses column j mod columns. Crisp (Soften 0), the nodes are the
// layer's only points (D58): they stand one above the other and the Pattern
// runs straight between them, so in·out·in·out is a zigzag (D37). With Soften
// on, every gap gets the same `extra` points, about half a bead apart, on a
// smooth curve through the softened nodes (D59). It is added radially, after
// the profile and the Morph.
//
// A layer starts where the one below ended, on that layer's row, and changes
// to its own row over the seam ramp (D60): `at` takes the share of the row
// below, so the path never steps sideways at the seam.
//
// Displacement at a node = depth × softened cell × fade:
//   Soften (σ 0–1 cell, wrapping both ways) blurs the drawing first;
//   Fade multiplies by a strength over From–To (D42).
// Neither changes the drawing itself, which stays in / flat / out.
//
// Sits (D78) says where the plain wall above and below the Pattern lies
// against it. Centred: on the drawing's flat cells, so the Pattern goes in
// and out of the wall. Inset: on its outermost cells, so the Pattern is cut
// into the wall. Offset: on its innermost cells, so the Pattern stands out
// of it. The Pattern is what moves, by the same share of the depth on every
// node (and with the Fade); the pot's shape and base stay where they are.
//
// Density (D40) is the node spacing around, set as a spacing in mm (measured
// on the average layer of the range, #14; the repeats are whole, so the
// spacing shown is recomputed from them) or as points per layer (a whole
// number of tiles). The one set last is kept when the pot changes size.
//
// Slant (#19; D70 had whole cells) turns the k-th layer from From by
// slant × k degrees round the pot's axis: the nodes of each layer sit that
// much further round than the one below, so they lean instead of standing one
// above the other, and vertical stripes become straight sloping lines. A turn
// is a share of the outline (degrees / 360 of a lap), which on a round pot is
// the angle itself. With the Facets morph and *Different on each facet*
// (D71), each face takes its own slant between Slant and To, fixed by the
// Facets layout: there the nodes stay put and a node reads the column its
// face's turn brings over it, in whole cells (a node finds its face at the
// layer's middle height).

import { bitmapValues } from './patterns.js';
import { BLEND_SHAPES, blendShape } from './surface.js';
import { blurGrid } from './raster.js';
import { createProfile } from './profile.js';
import { createPlan } from './plan.js';
import { wholePairs } from './base-infill.js';
import { FACETS_MAP, facetShare } from './morph.js';

/** The Fade's shapes (D42, D54). */
export const FADE_SHAPES = BLEND_SHAPES;
export const DENSITY_FACES = ['spacing', 'points'];

/** pattern.sits (D78): where the Pattern lies against the plain wall around it. */
export const PATTERN_SITS = Object.freeze(['centre', 'inset', 'offset']);
/** Where a Pattern sits when nothing says: cut into the wall (#15). */
export const DEFAULT_SITS = 'inset';
/**
 * Node spacing around, in bead widths (D40), measured on the average layer
 * of the Pattern's range: half a bead at least, and a bead to start (#14;
 * D64 had a quarter bead at least and 2 mm to start, finer than a bead prints).
 */
export const SPACING_BEADS = Object.freeze({ min: 0.5, max: 3, default: 1 });
/** The standard node spacing for a bead width, in mm: one bead width. */
export function defaultSpacingMm(beadWidthMm) {
  return SPACING_BEADS.default * beadWidthMm;
}
/**
 * Depth as a share of a bead width: the most, and the standard every drawing
 * starts with, both two thirds of a bead (D61; D38 had half a bead at most).
 */
export const DEPTH_BEADS = Object.freeze({ max: 2 / 3, default: 2 / 3 });
export const DEFAULT_POINTS = 96;
/** The most nodes a layer may have: the toolpath's MAX_POINTS_PER_LAYER (a test keeps them equal). */
export const MAX_NODES = 1600;
/** A Pattern without slant (D70, #19). */
export const NO_SLANT = Object.freeze({ degrees: 0, perFacet: false, toDegrees: 0 });
/** The most a layer turns past the one below, either way (#19). */
export const MAX_SLANT_DEG = 8;

/**
 * The degrees a layer that give the same lean, on the Pattern's average
 * layer, as a slant saved in cells a layer before #19: a cell is 360° / N of
 * a lap. N is exact when the drawing is in the design or the library given;
 * otherwise it is what the density asks for (spacing on the average layer, or
 * points). Held to ±8° and to hundredths.
 * @param {object} design normalised, with a Pattern (any slant)
 * @param {number} cells
 * @param {object} [library]
 */
export function slantDegreesOfCells(design, cells, library = {}) {
  if (!cells) return 0;
  let nodes = 0;
  try { nodes = patternReadout(design, library)?.nodes ?? 0; } catch { nodes = 0; }
  if (!nodes) {
    const p = design.pattern;
    if (p.density.by === 'points') nodes = p.density.points;
    else {
      const { first, last } = wallRange(design);
      const profile = createProfile(design.form.profile);
      const unit = createPlan(design.form.plan).unitPerimeter;
      let sum = 0;
      for (let i = first; i <= last; i++) sum += profile.at((i + 1) * design.layers.layerHeightMm) * unit;
      nodes = Math.round(sum / Math.max(last - first + 1, 1) / p.density.spacingMm);
    }
  }
  const deg = (cells * 360) / Math.max(nodes, 1);
  return Math.round(Math.min(Math.max(deg, -MAX_SLANT_DEG), MAX_SLANT_DEG) * 100) / 100;
}

// The Pattern's layers, first to last, as layer indices from the bottom.
function wallRange(design) {
  const { layers, base } = layerCounts(design);
  const p = design.pattern;
  const first = base + p.fromLayer - 1;
  return { first, last: Math.max(first, Math.min(layers - 1, base + p.toLayer - 1)) };
}

/**
 * Whether a Pattern's slant changes from face to face (D71): asked for, and
 * the design's Morph is Facets.
 * @param {object} design normalised
 */
export function slantPerFacet(design) {
  return !!design.pattern?.slant?.perFacet && design.form.morph?.map === FACETS_MAP;
}

/**
 * The pot's layers: all of them, the base's, and the wall's above it (#20:
 * the Pattern's range counts wall layers from 1).
 * @param {{ form: { height: number }, layers: { layerHeightMm: number }, base: { layers: number } }} d
 * @returns {{ layers: number, base: number, wall: number }}
 */
export function layerCounts(d) {
  const layers = Math.max(1, Math.round(d.form.height / d.layers.layerHeightMm));
  const base = wholePairs(d.base.layers, layers);
  return { layers, base, wall: layers - base };
}

/**
 * The wall layers a range in mm prints on, by the rule before version 7: a
 * layer is in it when its middle, (i + ½)·h, lies between From and To
 * (with From at most a layer under To and To at most the height), and never
 * a base layer. How a saved design keeps its Pattern on the same layers.
 * @param {object} d with the height, the layer height and the base
 * @param {number} fromMm
 * @param {number} toMm
 * @returns {{ fromLayer: number, toLayer: number }}
 */
export function layersOfRange(d, fromMm, toMm) {
  const h = d.layers.layerHeightMm;
  const { layers, base, wall } = layerCounts(d);
  let to = Math.min(Math.max(toMm, 0), d.form.height);
  let from = Math.max(fromMm, 0);
  if (from > to) [from, to] = [to, from];
  from = Math.min(from, Math.max(to - h, 0));
  const first = Math.max(base, Math.ceil(from / h - 0.5 - 1e-9));
  const last = Math.min(layers - 1, Math.floor(to / h - 0.5 + 1e-9));
  const fromLayer = Math.min(Math.max(first - base + 1, 1), Math.max(wall, 1));
  return { fromLayer, toLayer: Math.max(last - base + 1, fromLayer) };
}

/**
 * Where a new Pattern runs (§3.4): from 8 mm to 10 mm below the rim, as the
 * wall layers those heights print on (#20).
 * @param {object} design normalised
 * @returns {{ fromLayer: number, toLayer: number }}
 */
export function defaultPatternRange(design) {
  const H = design.form.height;
  const h = design.layers.layerHeightMm;
  const toMm = Math.max(H - 10, h);
  return layersOfRange(design, Math.min(8, Math.max(toMm - h, 0)), toMm);
}

/**
 * The drawing a Pattern names: a 'user:…' recipe in design.assets or a
 * 'lib:…' entry of library.layerPatterns. Only bitmaps draw a Pattern.
 * @returns {object | null} the bitmap recipe, or null when it can't be found
 */
export function findDrawing(design, library) {
  const id = design.pattern?.drawing;
  if (typeof id !== 'string') return null;
  let recipe = null;
  if (id.startsWith('user:')) {
    const asset = design.assets?.[id];
    if (asset?.kind === 'recipe') recipe = asset.recipe;
  } else {
    recipe = library?.layerPatterns?.find?.((p) => p.id === id)?.recipe ?? null;
  }
  return recipe?.kind === 'bitmap' ? recipe : null;
}

/**
 * Strength of the Pattern at t (0 at From, 1 at To) and u (D42, §3.5).
 * Diagonal is a band without pattern that winds once round the pot over
 * From–To: 1 − a·sin²(π(t + u)).
 * @param {{ shape: string, amount: number }} fade
 */
export function fadeAt(fade, t, u) {
  if (fade.shape === 'even') return 1;
  return 1 - fade.amount * blendShape(fade.shape, t, u);
}

/**
 * Nodes around for a Pattern (D40): N = repeats × columns.
 * @param {{ by: string, spacingMm: number, points: number }} density
 * @param {number} columns
 * @param {number} perimeterMm the average layer's perimeter in the range (#14)
 * @param {number} maxNodes the most nodes a layer may have
 * @returns {{ repeats: number, nodes: number, clamped: boolean }}
 */
export function nodesAround(density, columns, perimeterMm, maxNodes) {
  // The whole number of tiles whose spacing on the average layer is nearest
  // the one asked for (a hair under a half rounds up, so 4 tiles stay 4).
  let repeats = density.by === 'points'
    ? Math.round(density.points / columns)
    : Math.round(perimeterMm / (columns * density.spacingMm) + 1e-9);
  repeats = Math.max(1, repeats);
  const most = Math.max(1, Math.floor(maxNodes / columns));
  const clamped = repeats > most;
  if (clamped) repeats = most;
  return { repeats, nodes: repeats * columns, clamped };
}

/**
 * Points between two nodes (D58, D59): none when crisp, so a layer has its
 * nodes alone; with Soften on, enough to space the points about half a bead
 * apart on the widest layer, the same in every gap and on every layer.
 * @param {number} softenCells
 * @param {number} nodes
 * @param {number} perimeterMaxMm the widest layer's perimeter in the range
 * @param {number} beadWidthMm
 * @param {number} maxNodes the most points a layer may have
 */
export function extraPoints(softenCells, nodes, perimeterMaxMm, beadWidthMm, maxNodes) {
  if (!(softenCells > 0)) return 0;
  const want = Math.ceil(perimeterMaxMm / nodes / (beadWidthMm / 2) - 1e-9) - 1;
  return Math.max(0, Math.min(want, Math.floor(maxNodes / nodes) - 1));
}

/**
 * Which layers the Pattern prints on and how many nodes each gets (D40, D41):
 * wall layers fromLayer to toLayer, counted from 1 above the base (#20), and
 * N = repeats × columns from the density, measured on their average (#14).
 * @param {object} design normalised, with a Pattern
 * @param {object | null} recipe its drawing
 * @param {{ profile: { at(z: number): number }, unitPerimeter: number, layerCount: number,
 *           baseLayers: number, maxNodes: number }} wall
 */
function patternLayout(design, recipe, { profile, unitPerimeter, layerCount, baseLayers, maxNodes }) {
  const p = design.pattern;
  const h = design.layers.layerHeightMm;
  const w = design.layers.beadWidthMm;
  // The range counts wall layers from 1 (#20): wall layer 1 is layer baseLayers.
  let first = baseLayers + p.fromLayer - 1;
  const last = Math.min(layerCount - 1, baseLayers + p.toLayer - 1);
  if (first > last) first = last + 1;
  const columns = recipe ? recipe.columns : 1;
  const rows = recipe ? recipe.rows : 1;
  let perimeterMin = Infinity;
  let perimeterMax = 0;
  let perimeterSum = 0;
  for (let i = first; i <= last; i++) {
    const perimeter = profile.at((i + 1) * h) * unitPerimeter;
    if (perimeter < perimeterMin) perimeterMin = perimeter;
    if (perimeter > perimeterMax) perimeterMax = perimeter;
    perimeterSum += perimeter;
  }
  let perimeterMean = perimeterSum / (last - first + 1);
  if (first > last) perimeterMin = perimeterMax = perimeterMean = profile.at(design.form.height / 2) * unitPerimeter;
  const { repeats, nodes, clamped } = nodesAround(p.density, columns, perimeterMean, maxNodes);
  const extra = extraPoints(p.softenCells, nodes, perimeterMax, w, maxNodes);
  return {
    first, last, columns, rows, repeats, nodes, clamped, extra, pointsPerLayer: nodes * (extra + 1),
    perimeterMm: perimeterMean, perimeterMinMm: perimeterMin,
    spacingMm: perimeterMean / nodes, spacingMinMm: perimeterMin / nodes, spacingMaxMm: perimeterMax / nodes,
  };
}

/**
 * The Pattern's density readout without building the toolpath (D40, §3.2),
 * the same numbers PreviewResult.pattern reports: for the controls, which
 * also need them in Shape (where the preview leaves the Pattern out) and
 * before a preview has come back.
 * @param {object} design normalised
 * @param {object} library
 * @returns {null | { columns: number, rows: number, repeats: number, nodes: number, clamped: boolean,
 *   spacingMm: number, spacingMinMm: number, spacingMaxMm: number, perimeterMm: number, perimeterMinMm: number, layers: number }}
 *   null without a Pattern or when its drawing can't be found; layers is how many it prints on;
 *   spacingMm and perimeterMm are the average layer's, the others the narrowest and the widest
 */
export function patternReadout(design, library) {
  if (!design.pattern) return null;
  const recipe = findDrawing(design, library);
  if (!recipe) return null;
  const h = design.layers.layerHeightMm;
  const layerCount = Math.max(1, Math.round(design.form.height / h));
  const l = patternLayout(design, recipe, {
    profile: createProfile(design.form.profile),
    unitPerimeter: createPlan(design.form.plan).unitPerimeter,
    layerCount,
    baseLayers: wholePairs(design.base.layers, layerCount),
    maxNodes: MAX_NODES,
  });
  return {
    columns: l.columns, rows: l.rows, repeats: l.repeats, nodes: l.nodes, clamped: l.clamped,
    spacingMm: l.spacingMm, spacingMinMm: l.spacingMinMm, spacingMaxMm: l.spacingMaxMm,
    perimeterMm: l.perimeterMm, perimeterMinMm: l.perimeterMinMm,
    layers: Math.max(0, l.last - l.first + 1),
    // The nodes plus Soften's points between them, a layer and over all its layers.
    extra: l.extra, pointsPerLayer: l.pointsPerLayer, points: l.pointsPerLayer * Math.max(0, l.last - l.first + 1),
  };
}

/**
 * Everything the toolpath needs to add the Pattern, precomputed once.
 * @param {object} design normalised
 * @param {object} library
 * @param {{ profile: { at(z: number): number }, unitPerimeter: number, layerCount: number,
 *           baseLayers: number, maxNodes: number, facetAt?: (z: number, u: number) => number }} wall
 *   facetAt: the Facets morph's face at (z, u), for a slant per facet (D71)
 * @returns {null | {
 *   drawing: string, missing: boolean, active: boolean, recipe: object | null,
 *   columns: number, rows: number, repeats: number, nodes: number, clamped: boolean,
 *   first: number, last: number, depthMm: number, spacingMinMm: number, spacingMaxMm: number,
 *   extra: number, pointsPerLayer: number,
 *   inRange(layer: number): boolean, rowOf(layer: number): number, at(layer: number, u: number, below?: number): number,
 *   seamColumn(rampCells: number): number, seamShift(layer: number): number,
 *   deepestAt(layer: number, u: number): number, held(layer: number): number, setHold(shares: ArrayLike<number>): void,
 * }} null when the design has no Pattern; seamShift is how many cells the seam column moves on a layer (D72);
 *   deepestAt is the most negative push any row could have at (layer, u), the column's lowest cell, so
 *   the hold-back holds every row at one height alike; held is a layer's share of its depth, 0–1, which
 *   the toolpath's hold-back sets once with setHold (D114)
 */
export function createLayerPattern(design, library, wall) {
  const p = design.pattern;
  if (!p) return null;
  const recipe = findDrawing(design, library);
  // The Pattern starts and stops sharply at its first and last layer.
  const { first, last, columns, rows, repeats, nodes: N, clamped, extra, pointsPerLayer, spacingMm, spacingMinMm, spacingMaxMm } = patternLayout(design, recipe, wall);
  const smooth = p.softenCells > 0;
  const active = !!recipe && p.depthMm > 0 && first <= last;

  const grid = recipe
    ? blurGrid(Float32Array.from(bitmapValues(recipe)), columns, rows, p.softenCells, p.softenCells, true)
    : new Float32Array(1);
  // Sits (D78): the drawing's outermost cell on the plain wall (inset), or
  // its innermost (offset), after Soften.
  let lowest = Infinity;
  let highest = -Infinity;
  for (let c = 0; c < grid.length; c++) {
    if (grid[c] < lowest) lowest = grid[c];
    if (grid[c] > highest) highest = grid[c];
  }
  const sit = !recipe || p.sits === 'centre' || !p.sits ? 0 : p.sits === 'inset' ? -highest : -lowest;
  // Each column's lowest cell over the rows, after Soften: the deepest the
  // drawing goes at that column on any row, which the hold-back reads (D114).
  const columnLeast = new Float32Array(columns);
  for (let c = 0; c < columns; c++) {
    let least = Infinity;
    for (let r = 0; r < rows; r++) least = Math.min(least, grid[r * columns + c]);
    columnLeast[c] = recipe ? least : 0;
  }
  const span = Math.max(last - first, 1);
  const inRange = (i) => active && i >= first && i <= last;
  const rowOf = (i) => (inRange(i) ? (i - first) % rows : -1);

  // Slant (#19, D71): an even slant turns layer i's nodes round by turn(i),
  // a share of a lap; per facet, each face's turn in whole cells.
  const slant = p.slant ?? NO_SLANT;
  const perFacet = slantPerFacet(design) && typeof wall.facetAt === 'function';
  const seed = design.form.morph?.facets?.seed ?? 0;
  const faceDegrees = (face) => (face < 0 ? slant.degrees : slant.degrees + (slant.toDegrees - slant.degrees) * facetShare(face, seed));
  const turn = (i) => (!perFacet && inRange(i) ? (slant.degrees * (i - first)) / 360 : 0);
  const slanted = perFacet && (slant.degrees !== 0 || slant.toDegrees !== 0);
  const h = design.layers.layerHeightMm;
  const mod = (a, b) => ((a % b) + b) % b;

  // The hold-back (D114): one share a layer, 0–1, of the depth every node
  // of the layer keeps, set by the wall model (core/toolpath.js) where the
  // wall is too slim for the drawing's full depth; 1 elsewhere.
  const hold = new Float64Array(Math.max(wall.layerCount, 1)).fill(1);

  // Node displacements per layer. Wall points alternate between their own
  // layer and the one below (the checks), so two layers are kept.
  const cache = [{ layer: -1, values: new Float64Array(N) }, { layer: -1, values: new Float64Array(N) }];
  let flip = 0;
  function nodesOf(i) {
    if (cache[0].layer === i) return cache[0].values;
    if (cache[1].layer === i) return cache[1].values;
    const entry = cache[flip];
    flip ^= 1;
    entry.layer = i;
    fillNodes(i, entry.values, grid, rowOf(i) * columns);
    if (hold[i] !== 1) for (let j = 0; j < N; j++) entry.values[j] *= hold[i];
    return entry.values;
  }
  // Layer i's deepest cell at each node over every row, unheld (D114); the
  // hold-back reads a layer and the one below by turns.
  const deepest = [{ layer: -1, values: new Float64Array(N) }, { layer: -1, values: new Float64Array(N) }];
  let deepFlip = 0;
  function deepestOf(i) {
    if (deepest[0].layer === i) return deepest[0].values;
    if (deepest[1].layer === i) return deepest[1].values;
    const entry = deepest[deepFlip];
    deepFlip ^= 1;
    entry.layer = i;
    fillNodes(i, entry.values, columnLeast, 0);
    return entry.values;
  }
  // The node values of layer i, unheld, from `cells` (the drawing's row at
  // `offset`, or the column's lowest cells at 0).
  function fillNodes(i, v, cells, offset) {
    const t = (i - first) / span;
    const uniform = p.fade.shape !== 'diagonal';
    const strength = uniform ? fadeAt(p.fade, t, 0) : 1;
    const k = i - first;
    const zMid = (i + 0.5) * h;
    const faceOf = slanted ? faceRow : null;
    const lap = turn(i);
    for (let j = 0; j < N; j++) {
      const f = uniform ? strength : fadeAt(p.fade, t, j / N + lap);
      let column = j % columns;
      if (faceOf) {
        faceOf[j] = wall.facetAt(zMid, j / N);
        column = mod(j - Math.round((faceDegrees(faceOf[j]) * N * k) / 360), columns);
      }
      v[j] = p.depthMm * (cells[offset + column] + sit) * f;
    }
    // Where two facets meet, their drawings, moved by different amounts, can
    // leave a lone cell standing out of or sunk into both neighbours: a spike
    // a cell wide that the drawing never had. It takes its neighbours' mean.
    if (faceOf) {
      for (let j = 0; j < N; j++) {
        const a = j === 0 ? N - 1 : j - 1;
        const b = j + 1 === N ? 0 : j + 1;
        if (faceOf[a] === faceOf[j] && faceOf[b] === faceOf[j]) continue;
        if ((v[j] - v[a]) * (v[j] - v[b]) > 1e-9) v[j] = 0.5 * (v[a] + v[b]);
      }
    }
  }
  const faceRow = new Int32Array(N);

  // Layer i's own row at u: on a node its value; between nodes a straight
  // line when crisp, and with Soften a smooth curve through the nodes
  // (Catmull-Rom, wrapping round the pot).
  function own(i, u) {
    if (!inRange(i)) return 0;
    return between(nodesOf(i), i, u);
  }
  function between(v, i, u) {
    const w = u - turn(i);
    const x = (w - Math.floor(w)) * N;
    let j = Math.floor(x);
    let f = x - j;
    // A point on a node takes the node's own value, not a hair of the next.
    if (f > 1 - 1e-7) { j += 1; f = 0; } else if (f < 1e-7) f = 0;
    if (j >= N) j -= N;
    if (f === 0) return v[j];
    const next = j + 1 === N ? 0 : j + 1;
    const a = v[j];
    const b = v[next];
    if (!smooth) return a + f * (b - a);
    const before = v[j === 0 ? N - 1 : j - 1];
    const after = v[next + 1 === N ? 0 : next + 1];
    return a + 0.5 * f * (b - before + f * (2 * before - 5 * a + 4 * b - after + f * (3 * (a - b) + after - before)));
  }

  /**
   * The Pattern's radial push in mm on wall layer i at outline position u.
   * `below` (0–1) is the share still on the row of the layer below: a layer
   * starts on that row and changes to its own over the seam ramp (D60). It
   * also carries the last row onto the layer above the range, and a plain
   * wall into the first.
   */
  function at(i, u, below = 0) {
    if (below <= 0) return own(i, u);
    if (below >= 1) return own(i - 1, u);
    return (1 - below) * own(i, u) + below * own(i - 1, u);
  }

  /**
   * The quietest column of the drawing for a hidden seam (D66): a layer
   * starts on the row below and changes to its own over `rampCells` cells
   * from the seam column c (D60, D67), so cell c + k shows a share
   * 1 − k / rampCells of the row below. The column whose rows change least
   * there, over every row against the one below it (the tile repeats
   * upwards), wins; then the deepest (a groove), then the lowest c.
   * @param {number} rampCells
   * @returns {number} a column, 0 … columns − 1
   */
  function seamColumn(rampCells) {
    if (!recipe) return 0;
    const n = Math.max(1, Math.min(Math.round(rampCells), columns));
    let best = 0;
    let bestScore = Infinity;
    let bestDepth = Infinity;
    for (let c = 0; c < columns; c++) {
      let score = 0;
      let depth = 0;
      for (let r = 0; r < rows; r++) {
        const row = r * columns;
        const below = (r === 0 ? rows - 1 : r - 1) * columns;
        for (let k = 0; k < n; k++) {
          const col = (c + k) % columns;
          score += (1 - k / n) * Math.abs(grid[row + col] - grid[below + col]);
        }
        depth += grid[row + c];
      }
      if (score < bestScore - 1e-6 || (score < bestScore + 1e-6 && depth < bestDepth - 1e-6)) {
        best = c;
        bestScore = score;
        bestDepth = depth;
      }
    }
    return best;
  }

  return {
    drawing: p.drawing, missing: !recipe, active, recipe,
    columns, rows, repeats, nodes: N, clamped, first, last, depthMm: p.depthMm,
    extra, pointsPerLayer, spacingMm, spacingMinMm, spacingMaxMm,
    inRange, rowOf, at, seamColumn,
    /**
     * The deepest the drawing goes at u on layer i, over every row, at the
     * layer's fade and without the hold-back: what the hold-back reads, so
     * every row at a height keeps the same share and the drawing keeps its
     * proportions (D114). 0 off the range.
     */
    deepestAt: (i, u) => (inRange(i) ? between(deepestOf(i), i, u) : 0),
    /** The share of its depth layer i keeps (D114): 1 unless held back. */
    held: (i) => (inRange(i) ? hold[i] : 1),
    /** Sets the share each layer keeps (D114), one per layer. */
    setHold(shares) {
      hold.set(shares);
      cache[0].layer = -1;
      cache[1].layer = -1;
    },
    // How far layer i's nodes are turned round, a share of a lap (#19): node j is at j / N + turn(i).
    turn,
    // The cells one layer turns past the one below, either way (0 per facet).
    turnCells: perFacet || !active ? 0 : (Math.abs(slant.degrees) * N) / 360,
    // The seam column turns with an even slant, in cells (#19); per facet it holds (D72).
    seamShift: (i) => turn(i) * N,
  };
}

/**
 * The depth and density every drawing starts with, in mm for this design's
 * bead: two thirds of a bead deep (D61) and nodes a bead width apart (#14).
 * @param {object} design normalised
 * @returns {{ depthMm: number, density: { by: 'spacing', spacingMm: number, points: number } }}
 */
export function drawingDefaults(design) {
  const w = design.layers.beadWidthMm;
  return {
    // A whole hundredth of a mm, never past the most.
    depthMm: Math.min(Math.round(DEPTH_BEADS.default * w * 100) / 100, Math.floor(DEPTH_BEADS.max * w * 100) / 100),
    density: { by: 'spacing', spacingMm: Math.round(defaultSpacingMm(w) * 100) / 100, points: DEFAULT_POINTS },
  };
}

/**
 * The Pattern settings a new Pattern starts with: the drawing's defaults
 * (drawingDefaults), crisp, no fade, over defaultPatternRange, cut into the wall (#15).
 * @param {object} design normalised
 * @param {string} drawing
 */
export function newPattern(design, drawing) {
  return {
    drawing,
    ...drawingDefaults(design),
    ...defaultPatternRange(design),
    fade: { shape: 'even', amount: 1 },
    softenCells: 0,
    slant: { ...NO_SLANT },
    sits: DEFAULT_SITS,
  };
}

