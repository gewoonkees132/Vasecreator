// A pot's own numbers for an AI (#8, #9): what its limits come to for this
// bead and layer height, and the grid a drawing lies on. The guide lists the
// limits of every field (core/guide.js); these are the ones that depend on
// the pot, so an AI can draw to size and stay inside them before it sends.

import { leanLimitDeg, leanLimitMm, minRadius } from './design.js';
import { DEPTH_BEADS, SPACING_BEADS, patternReadout } from './layer-pattern.js';
import { createProfile } from './profile.js';
import { createPlan } from './plan.js';
import { wholePairs } from './base-infill.js';
import { createWallModel } from './toolpath.js';
import { lessDeepAt, lessDeepText } from './checks.js';
import { isOwnMap } from './morph.js';
import { MAX_BITMAP_CELLS } from './patterns.js';

const r2 = (n) => Math.round(n * 100) / 100;
const r1 = (n) => Math.round(n * 10) / 10;

/**
 * @param {object} design normalised
 * @param {object} library with layerPatterns
 * @param {{ pattern?: { lessDeep?: string } | null }} [preview] computePreview's result for this design, when the caller has one: its lessDeep is taken as it is
 * @returns {{
 *   beadWidthMm: number, layerHeightMm: number, layers: number, baseLayers: number, wallLayers: number,
 *   limits: { leanMm: number, leanDeg: number, radiusMinMm: number, patternDepthMaxMm: number, spacingMm: { min: number, max: number } },
 *   grid: { pointsRound: number, layers: number, cellMm: { round: number, high: number }, text: string },
 *   pattern?: { pointsRound: number, layers: number, fromLayer: number, toLayer: number, fromMm: number, toMm: number, cellMm: { round: number, roundNarrowest: number, roundWidest: number, high: number },
 *     tilesRound: number, tileColumns: number, tileRows: number, tilesUp: number, text: string, lessDeep: string },
 *   morphMap: { roundMm: number, roundNarrowestMm: number, roundWidestMm: number, highMm: number, maxLevels: number, text: string,
 *     map?: string, columns?: number, rows?: number, cellMm?: { round: number, roundNarrowest: number, roundWidest: number, high: number } },
 * }}
 *   grid is the wall at one bead width apart, where a new Pattern starts;
 *   pattern is the Pattern's own grid, when it has a drawing that prints;
 *   morphMap is what a Morph map of your own is stretched over (D116), and
 *   with one in use, its columns and rows and what one level comes to
 */
export function potNumbers(design, library, preview) {
  const w = design.layers.beadWidthMm;
  const h = design.layers.layerHeightMm;
  const layers = Math.max(1, Math.round(design.form.height / h));
  const baseLayers = wholePairs(design.base.layers, layers);
  const wallLayers = layers - baseLayers;

  // The average wall layer's length round the pot, as the Pattern's spacing
  // is measured (#14): the profile at the layer's top, round the footprint.
  const profile = createProfile(design.form.profile);
  const unit = createPlan(design.form.plan).unitPerimeter;
  let sum = 0;
  for (let i = baseLayers; i < layers; i++) sum += profile.at((i + 1) * h) * unit;
  const perimeter = wallLayers > 0 ? sum / wallLayers : profile.at(design.form.height / 2) * unit;
  const pointsRound = Math.max(1, Math.round(perimeter / w));

  const out = {
    beadWidthMm: w,
    layerHeightMm: h,
    layers,
    baseLayers,
    wallLayers,
    limits: {
      leanMm: r2(leanLimitMm(design)),
      leanDeg: r1(leanLimitDeg(design)),
      radiusMinMm: r2(minRadius(design)),
      // A whole hundredth of a mm, never past the most, as drawingDefaults rounds it.
      patternDepthMaxMm: Math.floor(DEPTH_BEADS.max * w * 100) / 100,
      spacingMm: { min: r2(SPACING_BEADS.min * w), max: r2(SPACING_BEADS.max * w) },
    },
    grid: {
      pointsRound,
      layers: wallLayers,
      cellMm: { round: r2(perimeter / pointsRound), high: h },
      text: `The whole wall at one point per bead width: ${pointsRound} points round × ${wallLayers} wall layers; one cell is ${r2(perimeter / pointsRound)} mm round × ${r2(h)} mm high`,
    },
  };

  const p = patternReadout(design, library);
  if (p && p.layers > 0) {
    const { fromLayer, toLayer } = design.pattern;
    out.pattern = {
      pointsRound: p.nodes,
      layers: p.layers,
      // Its range in wall layers (#20), and in mm from where From's layer
      // starts to where To's ends, as the app shows it (D125).
      fromLayer,
      toLayer,
      fromMm: r2((baseLayers + fromLayer - 1) * h),
      toMm: r2((baseLayers + toLayer) * h),
      cellMm: { round: r2(p.spacingMm), roundNarrowest: r2(p.spacingMinMm), roundWidest: r2(p.spacingMaxMm), high: h },
      tilesRound: p.repeats,
      tileColumns: p.columns,
      tileRows: p.rows,
      tilesUp: r2(p.layers / p.rows),
      // Where it lies and how it repeats (W46); the last time up is cut short only when it is.
      text: `Wall layers ${fromLayer} to ${toLayer}: ${p.nodes} points round × ${p.layers} layers; one cell is ${r2(p.spacingMm)} mm round on the average layer (${r2(p.spacingMinMm)} to ${r2(p.spacingMaxMm)} mm) × ${r2(h)} mm high; `
        + `the tile (${p.columns} × ${p.rows} cells) goes ${p.repeats} times round and ${r2(p.layers / p.rows)} times up, from its bottom row on layer ${fromLayer}${p.layers % p.rows ? `, the last time cut short at layer ${toLayer}` : ''}`,
      // Where the wall is too slim for the depth asked and the Pattern holds
      // back by itself (D114), as the panel says it: "Less deep at 120–160 mm,
      // where the wall is too slim for this depth", or '' where it keeps its depth all the way.
      // From the preview when the caller has one (the room does), so the wall
      // model is not built twice for one answer (the audit of 2026-12-04).
      lessDeep: typeof preview?.pattern?.lessDeep === 'string' ? preview.pattern.lessDeep : lessDeepText(lessDeepAt(createWallModel(design, library))),
    };
  }
  out.morphMap = morphMapNumbers(design, profile, unit, layers);
  return out;
}

// A Morph map of your own goes once round every layer and from the foot to
// the rim (D116), so one column is a layer's round divided by the columns and
// one row the height divided by the rows: the round on the average layer, and
// on the narrowest and the widest, as the Pattern's cell gives them.
function morphMapNumbers(design, profile, unit, layers) {
  const h = design.layers.layerHeightMm;
  const H = design.form.height;
  let sum = 0;
  let least = Infinity;
  let most = 0;
  for (let i = 0; i < layers; i++) {
    const round = profile.at(Math.min(H, (i + 1) * h)) * unit;
    sum += round;
    least = Math.min(least, round);
    most = Math.max(most, round);
  }
  const round = sum / layers;
  const out = {
    roundMm: r2(round),
    roundNarrowestMm: r2(least),
    roundWidestMm: r2(most),
    highMm: r2(H),
    maxLevels: MAX_BITMAP_CELLS,
    text: `A map of your own goes once round, ${r2(round)} mm on the average layer (${r2(least)} to ${r2(most)} mm), and ${r2(H)} mm up from the foot to the rim; at most ${MAX_BITMAP_CELLS} levels a side`,
  };
  const map = design.form.morph?.map;
  const rows = isOwnMap(map) ? design.assets?.[map]?.rows : null;
  if (!rows) return out;
  const W = rows[0].length;
  const R = rows.length;
  out.map = map;
  out.columns = W;
  out.rows = R;
  out.cellMm = { round: r2(round / W), roundNarrowest: r2(least / W), roundWidest: r2(most / W), high: r2(H / R) };
  out.text = `${W} × ${R} levels, once round and from the foot to the rim; one level is ${r2(round / W)} mm round on the average layer (${r2(least / W)} to ${r2(most / W)} mm) × ${r2(H / R)} mm high`;
  return out;
}
