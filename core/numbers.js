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
import { lessDeepText } from './checks.js';

const r2 = (n) => Math.round(n * 100) / 100;
const r1 = (n) => Math.round(n * 10) / 10;

/**
 * @param {object} design normalised
 * @param {object} library with layerPatterns
 * @returns {{
 *   beadWidthMm: number, layerHeightMm: number, layers: number, baseLayers: number, wallLayers: number,
 *   limits: { leanMm: number, leanDeg: number, radiusMinMm: number, patternDepthMaxMm: number, spacingMm: { min: number, max: number } },
 *   grid: { pointsRound: number, layers: number, cellMm: { round: number, high: number }, text: string },
 *   pattern?: { pointsRound: number, layers: number, fromLayer: number, toLayer: number, fromMm: number, toMm: number, cellMm: { round: number, roundNarrowest: number, roundWidest: number, high: number },
 *     tilesRound: number, tileColumns: number, tileRows: number, tilesUp: number, text: string, lessDeep: string },
 * }}
 *   grid is the wall at one bead width apart, where a new Pattern starts;
 *   pattern is the Pattern's own grid, when it has a drawing that prints
 */
export function potNumbers(design, library) {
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
  const cell = (round, n) => `${n.points} points round × ${n.layers} layers; one cell is ${r2(round)} mm round × ${r2(h)} mm high`;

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
      text: cell(perimeter / pointsRound, { points: pointsRound, layers: wallLayers }),
    },
  };

  const p = patternReadout(design, library);
  if (p && p.layers > 0) {
    out.pattern = {
      pointsRound: p.nodes,
      layers: p.layers,
      // Its range in wall layers (#20), and in mm from where From's layer
      // starts to where To's ends, as the app shows it (D125).
      fromLayer: design.pattern.fromLayer,
      toLayer: design.pattern.toLayer,
      fromMm: r2((baseLayers + design.pattern.fromLayer - 1) * h),
      toMm: r2((baseLayers + design.pattern.toLayer) * h),
      cellMm: { round: r2(p.spacingMm), roundNarrowest: r2(p.spacingMinMm), roundWidest: r2(p.spacingMaxMm), high: h },
      tilesRound: p.repeats,
      tileColumns: p.columns,
      tileRows: p.rows,
      tilesUp: r2(p.layers / p.rows),
      text: `${cell(p.spacingMm, { points: p.nodes, layers: p.layers })}; the tile (${p.columns} × ${p.rows} cells) goes ${p.repeats} times round and ${r2(p.layers / p.rows)} times up`,
      // Where the wall is too slim for the depth asked and the Pattern holds
      // back by itself (D114), as the panel says it: "Less deep at 120–160 mm",
      // or '' where it keeps its depth all the way.
      lessDeep: lessDeepText(createWallModel(design, library)),
    };
  }
  return out;
}
