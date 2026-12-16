// Shared test fixtures: the libraries and a few reference designs.

import { readFileSync } from 'node:fs';
import { defaultDesign, layersOfRange, normaliseDesign } from '../../core/design.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

/** The engine's library, as main.js builds it: the Detailed morph's swatches and the starter Patterns. */
export const library = { layerPatterns: read('../../library/layer-patterns.json').patterns };
export const presets = read('../../library/presets.json').presets;

/** A plain cylinder: no pattern, a short base, nothing to warn about. */
export function cylinder({ height = 30, radius = 30, baseLayers = 2, walls = 1, ...rest } = {}) {
  const d = defaultDesign();
  d.meta.name = 'Plain cylinder';
  d.form.height = height;
  d.form.profile = { interp: 'linear', tension: 0.5, cornerMm: 0, knots: [{ z: 0, r: radius }, { z: height, r: radius }] };
  // The tests' own layer: 3 mm wide, 1.5 mm high, whatever the standard is (D62).
  d.layers.beadWidthMm = 3;
  d.layers.layerHeightMm = 1.5;
  d.finish.wallSpacingMm = 2.7;
  d.layers.seam.position = 'fixed';
  d.base.layers = baseLayers;
  d.finish.walls = walls;
  return Object.assign(d, rest);
}

/** A copy of the design with the seam style Spiral ends (D129): the climbing ends of D113. */
export function spiralEnds(d) {
  const e = structuredClone(d);
  e.layers.seam.style = 'spiralEnds';
  return e;
}

/** Straight-sided design from (z, r) pairs with a linear profile. */
export function linearDesign(knots, patch = {}) {
  const d = cylinder({ height: knots.at(-1)[0] });
  d.form.profile.knots = knots.map(([z, r]) => ({ z, r }));
  return Object.assign(d, patch);
}

/** Distance between points i and j of an x,y,z array. */
export function distance(path, i, j) {
  const dx = path[3 * i] - path[3 * j];
  const dy = path[3 * i + 1] - path[3 * j + 1];
  const dz = path[3 * i + 2] - path[3 * j + 2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** The bitmap recipes the Pattern tests draw with (row 0 at the bottom). */
export const TILES = Object.freeze({
  zigzag: { kind: 'bitmap', columns: 2, rows: 1, cells: '+-' },
  rows: { kind: 'bitmap', columns: 1, rows: 2, cells: '+-' },
  stack: { kind: 'bitmap', columns: 1, rows: 3, cells: '+0-' },
  knit: { kind: 'bitmap', columns: 4, rows: 2, cells: '+0-0-0+0' },
});

/**
 * A design with a Pattern drawn from `recipe` (carried in its assets): a
 * quarter bead deep, nodes 3 mm apart, from 6 to 24 mm, crisp, no fade, centred.
 */
export function withPattern(d, recipe = TILES.zigzag, patch = {}) {
  d.assets = { ...(d.assets ?? {}), 'user:tile': { kind: 'recipe', name: 'Tile', recipe } };
  // The tests name the range in mm, as it was before version 7; it is put
  // on the wall layers those heights print on (#20), unless they name layers.
  const { fromMm = 6, toMm = 24, ...rest } = patch;
  const range = layersOfRange(normaliseDesign({ ...d, pattern: null }), fromMm, toMm);
  d.pattern = {
    drawing: 'user:tile', depthMm: 0.75, density: { by: 'spacing', spacingMm: 3, points: 96 },
    // Centred, as these tests measure it; a Pattern that names no sits is Inset (#15).
    ...range, fade: { shape: 'even', amount: 1 }, softenCells: 0, sits: 'centre', ...rest,
  };
  return d;
}
