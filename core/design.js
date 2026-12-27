// The design document (design §13): defaults, normalising, and the editing
// rules for the profile points (design §9.1).
//
// Version 4 (D63, no migration): the Detailed morph (form.detail) is gone.
// The bead-scale Pattern is design.pattern (null when off), and the warning
// thresholds are design.rules: the share of a bead that must rest on the one
// below (the overhang limit follows from it), bead support and the tightest
// curve, all set in the warnings card (D44).
//
// The review of 2026-11-30 (issues #10 to #17), still version 6: a design
// starts without a base, a Pattern starts Inset, the overhang limit is
// rules.restShare (a rules.overhangLimitDeg from before is dropped and the
// standard share taken), and the size caps are 3 m.
//
// Version 7 (#20): the Pattern's range is its first and last wall layer,
// pattern.fromLayer and pattern.toLayer, counted from 1 at the first wall
// layer (above a base). A design from before, with pattern.fromMm and
// pattern.toMm, gets the layers those heights printed on.
//
// Still version 7 with a Morph map of your own (D116): a 'map:' asset of
// kind 'levels' and a form.morph.map naming it are new content an older
// reader drops with a correction, as Facets were added within a version.
//
// Version 8 (#43, D129): layers.seam.style, planar (the standard: every
// layer level, with a ramp at the seam) or spiralEnds (D113's first and last
// layers that climb the whole lap). A design from before names none and
// gets planar, so saved designs switch to Planar.
//
// Everything that edits a design goes through here, so the core can rely on a
// normalised design: knots sorted, a layer height apart, radii above the
// minimum, every field present and in range.

import { DENSITY_FACES, DEFAULT_POINTS, DEFAULT_SITS, DEPTH_BEADS, FADE_SHAPES, NO_SLANT, PATTERN_SITS, SPACING_BEADS, defaultPatternRange, defaultSpacingMm, layerCounts, layersOfRange, slantDegreesOfCells, topLayer } from './layer-pattern.js';

export { layerCounts, layersOfRange };
import { createProfile } from './profile.js';
import { BASE_PATTERNS, basePairs } from './base-infill.js';
import { readRecipe, recipeFault } from './patterns.js';
import { FACETS_DEFAULTS, FACETS_MAP, FACETS_MIN_AROUND, MORPH_DEFAULTS, isMorphMap, isOwnMap, levelsFault } from './morph.js';
import { PI, datan } from './math.js';

export const DESIGN_SCHEMA = 'vasecreator/design';
// 6 since the paint brush (docs/design/v2-paint-brush.md), which was removed again the same day: the
// number stays, so designs saved meanwhile still open; their pattern.paint is dropped.
export const DESIGN_VERSION = 8;

export const INTERPS = ['catmullRomCentripetal', 'monotone', 'linear'];
export const FOOTPRINTS = ['circle', 'rectangle'];
export const SEAM_POSITIONS = ['fixed', 'followTwist', 'hidden'];
export const SEAM_STYLES = ['planar', 'spiralEnds'];
export const INNER_WALLS = ['smooth', 'followPattern'];
export const MIN_KNOTS = 2;
export const MAX_KNOTS = 12;
/** Most entries design.assets keeps (recipes, maps of your own and image references). */
export const MAX_ASSETS = 32;

/**
 * Numeric ranges for every field the UI edits, used by the clamps here and by
 * the controls. Keys follow the JSON field names. knotR.min is an absolute
 * floor; the real minimum radius is 2 × bead width (minRadius()).
 */
export const LIMITS = Object.freeze({
  // The size caps (#12): a pot up to 3 m, a bead up to 40 mm, layers up to
  // 25 mm, and with them what scales with the pot or the bead.
  height: { min: 20, max: 3000, step: 1 },            // form.height
  width: { min: 20, max: 3000, step: 1 },             // widest diameter (setWidth)
  depth: { min: 10, max: 3000, step: 1 },             // width × depthRatio (setDepth)
  depthRatio: { min: 0.25, max: 4, step: 0.01 },      // form.plan.depthRatio
  cornerRounding: { min: 0, max: 1, step: 0.01 },     // form.plan.cornerRounding
  twist: { min: -720, max: 720, step: 1 },            // form.twist.degrees
  knotZ: { min: 0, max: 3000, step: 0.1 },            // knot z
  knotR: { min: 1, max: 1500, step: 0.1 },            // knot r
  tension: { min: 0, max: 1, step: 0.01 },            // form.profile.tension
  cornerMm: { min: 0, max: 300, step: 0.5 },          // form.profile.cornerMm and knot corner
  fromLayer: { min: 1, max: 15000, step: 1 },        // pattern.fromLayer: wall layers, from 1 (#20)
  toLayer: { min: 1, max: 15000, step: 1 },          // pattern.toLayer; 3000 mm at 0.2 mm is 15 000 layers
  amount: { min: 0, max: 1, step: 0.01 },             // pattern.fade.amount
  patternDepthMm: { min: 0, max: 27, step: 0.05 },    // pattern.depthMm; the real most is ⅔ bead width
  spacingMm: { min: 0.25, max: 120, step: 0.1 },      // pattern.density.spacingMm; really ½ to 3 bead widths
  points: { min: 1, max: 1600, step: 1 },             // pattern.density.points
  softenCells: { min: 0, max: 1, step: 0.05 },        // pattern.softenCells: a cell at most (#15)
  beadWidthMm: { min: 0.5, max: 40, step: 0.1 },      // layers.beadWidthMm
  layerHeightMm: { min: 0.2, max: 25, step: 0.05 },   // layers.layerHeightMm
  restShare: { min: 0.05, max: 0.95, step: 0.05 },    // rules.restShare, of a bead width (#10)
  supportRatio: { min: 0.1, max: 1, step: 0.05 },     // rules.supportRatio, of a bead width
  curveRatio: { min: 0.1, max: 1.5, step: 0.05 },     // rules.curveRatio, the tightest curve's radius, of a bead width
  rampPoints: { min: 2, max: 40, step: 1 },           // layers.seam.rampPoints (D67); two at least (#17)
  angleDeg: { min: 0, max: 359, step: 1 },            // layers.seam.angleDeg (wraps)
  baseLayers: { min: 0, max: 20, step: 2 },           // base.layers, in pairs (D76)
  spacingRatio: { min: 0.5, max: 1.5, step: 0.01 },   // base.spacingRatio
  holeDiameter: { min: 0, max: 1500, step: 0.5 },     // base.hole.diameter
  wallSpacingMm: { min: 0.5, max: 60, step: 0.1 },    // finish.wallSpacingMm
  morphSoftnessMm: { min: 0, max: 300, step: 0.5 },   // form.morph.softnessMm
  morphStrengthMm: { min: 0, max: 180, step: 0.5 },   // form.morph.strengthMm
  morphRepeats: { min: 1, max: 24, step: 1 },         // form.morph.repeats
  morphBlend: { min: 0, max: 1, step: 0.01 },         // form.morph.blend
  facetRows: { min: 1, max: 8, step: 1 },             // form.morph.facets.rows (D69)
  facetIrregularity: { min: 0, max: 1, step: 0.01 },  // form.morph.facets.irregularity
  facetSeed: { min: 0, max: 999, step: 1 },           // form.morph.facets.seed
  facetRimMm: { min: 0, max: 300, step: 0.5 },        // form.morph.facets.rimMm
  slantDeg: { min: -8, max: 8, step: 0.1 },           // pattern.slant.degrees and toDegrees: a turn a layer (#19; D70 had cells)
});

/** The share of a bead's width that must rest on the bead below, as a new design has it: a quarter (#10). */
export const DEFAULT_REST_SHARE = 0.25;
/** Base layers a base starts with when it is turned on (#13): one pair. */
export const BASE_START_LAYERS = 2;

// The "Classic vase" preset (library/presets.json), named for a new design.
// Kept here so the core never needs to fetch; a test keeps the two equal.
// It has no base (#13): base.layers 0, with the rest of the base as it
// starts when the base is turned on.
const DEFAULT = {
  schema: DESIGN_SCHEMA,
  version: DESIGN_VERSION,
  units: 'mm',
  meta: { name: 'Design 1' },
  form: {
    height: 170,
    profile: {
      interp: 'catmullRomCentripetal',
      tension: 0.5,
      cornerMm: 0,
      knots: [
        { z: 0, r: 42 },
        { z: 55, r: 62 },
        { z: 128, r: 31 },
        { z: 170, r: 39 },
      ],
    },
    plan: { footprint: 'circle', depthRatio: 1, cornerRounding: 0 },
    twist: { degrees: 0 },
    morph: null,
  },
  pattern: null,
  layers: {
    // The standard layer: 8 mm wide, 5 mm high (D62).
    beadWidthMm: 8,
    layerHeightMm: 5,
    seam: { rampPoints: 4, position: 'hidden', angleDeg: 0, style: 'planar' },
  },
  rules: { restShare: DEFAULT_REST_SHARE, supportRatio: 0.7, curveRatio: 0.5 },
  base: { layers: 0, pattern: 'spiral', spacingRatio: 0.9, outline: true, hole: { diameter: 0 } },
  finish: { walls: 1, wallSpacingMm: 7.2, innerWall: 'smooth' },
  assets: {},
};

/** @returns {object} a fresh copy of the default design ("Classic vase", named "Design 1") */
export function defaultDesign() {
  return structuredClone(DEFAULT);
}

/** @param {object} d @returns {object} a deep copy */
export function cloneDesign(d) {
  return structuredClone(d);
}

/** Whether a value is an object with fields: not null and not a list. */
export const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** A number from outside, else `fallback`: whole when `integer`, held in `limit` when there is one. */
export function num(value, fallback, limit, integer = false) {
  let v = Number.isFinite(value) ? value : fallback;
  if (integer) v = Math.round(v);
  if (limit) v = Math.min(Math.max(v, limit.min), limit.max);
  return v;
}

/** One of `options`, else `fallback`. */
export const pick = (value, options, fallback) => (options.includes(value) ? value : fallback);

/**
 * How far a layer may move sideways from the one below before it leans too
 * far (#10): the bead's width less the share of it that must rest.
 * @param {object} d a normalised design @returns {number} mm
 */
export function leanLimitMm(d) {
  return (1 - d.rules.restShare) * d.layers.beadWidthMm;
}

/**
 * The overhang limit that follows from the rest share, the bead width and
 * the layer height, in degrees from upright: a readout, never a setting.
 * @param {object} d a normalised design @returns {number} degrees, 0 to 90
 */
export function leanLimitDeg(d) {
  return (datan(leanLimitMm(d) / d.layers.layerHeightMm) * 180) / PI;
}

/** Smallest radius the wall may have: two bead widths (design §11, V7). */
export function minRadius(d) {
  return 2 * d.layers.beadWidthMm;
}

// Knots sorted by z, the bottom at 0 and the top at the height, neighbours at
// least one layer apart, radii in range. Knots that crowd a neighbour are
// dropped rather than moved, so the rest of the curve keeps its shape.
function normaliseKnots(input, height, h, rMin, fallbackKnots) {
  let knots = (Array.isArray(input) ? input : [])
    .filter((k) => isObject(k) && Number.isFinite(k.z) && Number.isFinite(k.r))
    .map((k) => {
      const out = { z: k.z, r: k.r };
      if (Number.isFinite(k.corner)) out.corner = Math.min(Math.max(k.corner, 0), LIMITS.cornerMm.max);
      if (k.sharp === true) out.sharp = true;
      return out;
    })
    .sort((a, b) => a.z - b.z);
  if (knots.length < MIN_KNOTS) knots = structuredClone(fallbackKnots);
  const z0 = knots[0].z;
  const span = knots[knots.length - 1].z - z0;
  if (span > 0) for (const k of knots) k.z = ((k.z - z0) / span) * height;
  else knots = [{ ...knots[0], z: 0 }, { ...knots[knots.length - 1], z: height }];
  knots[0].z = 0;
  knots[knots.length - 1].z = height;

  const kept = [knots[0]];
  for (let i = 1; i < knots.length - 1; i++) {
    if (knots[i].z - kept[kept.length - 1].z >= h && height - knots[i].z >= h) kept.push(knots[i]);
  }
  kept.push(knots[knots.length - 1]);
  while (kept.length > MAX_KNOTS) kept.splice(kept.length - 2, 1);
  for (const k of kept) k.r = Math.min(Math.max(k.r, rMin, LIMITS.knotR.min), LIMITS.knotR.max);
  return kept;
}

const HASH = /^[0-9a-f]{16}$/;
const assetName = (name, fallback) => (typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : fallback);

/**
 * Why an entry of design.assets is dropped, in words an AI can act on (#8),
 * or null when it is kept. The one rule normaliseAssets and the corrections
 * share, so the reason given is the reason it went.
 * @param {string} key
 * @param {unknown} entry
 * @returns {string | null}
 */
export function assetFault(key, entry) {
  // Under a map: id the shape asked for is a map's (D116, review round 2), else a drawing's.
  if (!isObject(entry)) {
    return isOwnMap(key) ? 'an entry of assets is an object: { "kind": "levels", "name": …, "rows": [...] }'
      : 'an entry of assets is an object: { "kind": "recipe", "name": …, "recipe": … }';
  }
  if (key.length > 80) return 'an id is at most 80 characters';
  if (entry.kind === 'recipe') {
    if (!key.startsWith('user:') || key.length <= 5) return 'a drawing of your own goes under an id that starts with "user:"';
    return recipeFault(entry.recipe);
  }
  if (entry.kind === 'levels') {
    if (!isOwnMap(key)) return 'a map of your own goes under an id that starts with "map:"';
    return levelsFault(entry.rows);
  }
  if (entry.kind === 'image') {
    const ok = typeof entry.hash === 'string' && HASH.test(entry.hash) && key === `img:${entry.hash}`
      && Number.isInteger(entry.width) && Number.isInteger(entry.height) && entry.width > 0 && entry.height > 0;
    return ok ? null : 'not an image Vasecreator has: images come from the app itself';
  }
  if (isOwnMap(key)) return 'a map of your own is { "kind": "levels", "name": …, "rows": [...] }';
  return 'kind is "recipe" for a drawing of your own, under "user:", or "levels" for a map of your own, under "map:"';
}

/**
 * An entry of design.assets as it is kept, or null when assetFault drops it:
 * a drawing sent as rows (#8) is kept as cells, bottom row first; a map of
 * your own (D116) is kept as written, its rows top row first.
 * @param {string} key
 * @param {unknown} entry
 */
export function readAsset(key, entry) {
  if (assetFault(key, entry)) return null;
  if (entry.kind === 'recipe') {
    return { kind: 'recipe', name: assetName(entry.name, 'My pattern'), recipe: structuredClone(readRecipe(entry.recipe).recipe) };
  }
  if (entry.kind === 'levels') return { kind: 'levels', name: assetName(entry.name, 'My map'), rows: [...entry.rows] };
  return { kind: 'image', name: assetName(entry.name, 'Image'), hash: entry.hash, width: entry.width, height: entry.height };
}

// design.assets (ARCHITECTURE.md, phase 2): 'user:…' recipes that evaluate,
// 'map:…' maps of your own whose levels read (D116), 'img:<hash>' image
// references with a positive size. Anything else is dropped (assetFault
// says why); at most MAX_ASSETS entries are kept.
function normaliseAssets(input) {
  const out = {};
  if (!isObject(input)) return out;
  let count = 0;
  for (const [key, entry] of Object.entries(input)) {
    if (count >= MAX_ASSETS) break;
    const kept = readAsset(key, entry);
    if (!kept) continue;
    out[key] = kept;
    count++;
  }
  return out;
}

// form.morph: null, or a built-in map, a map of your own or an image
// reference with every field clamped. An 'img:' map whose asset is missing is
// kept; the toolpath reports it (the pixels live in the browser). A map of
// your own lives in the design, so without its asset the Morph goes, and the
// corrections say why; it goes once round (D116). Facets (D69) also have
// their layout, and at least three faces around; every other map drops it.
function normaliseMorph(input, assets) {
  if (!isObject(input) || typeof input.map !== 'string') return null;
  const map = input.map;
  const own = isOwnMap(map) && assets[map]?.kind === 'levels';
  if (!isMorphMap(map) && !/^img:[0-9a-f]{16}$/.test(map) && !own) return null;
  const D = MORPH_DEFAULTS;
  const out = {
    map,
    softnessMm: num(input.softnessMm, D.softnessMm, LIMITS.morphSoftnessMm),
    strengthMm: num(input.strengthMm, D.strengthMm, LIMITS.morphStrengthMm),
    repeats: num(input.repeats, D.repeats, LIMITS.morphRepeats, true),
    blend: num(input.blend, D.blend, LIMITS.morphBlend),
  };
  if (own) out.repeats = 1;
  if (map === FACETS_MAP) {
    const f = isObject(input.facets) ? input.facets : {};
    const F = FACETS_DEFAULTS;
    out.repeats = Math.max(out.repeats, FACETS_MIN_AROUND);
    out.facets = {
      rows: num(f.rows, F.rows, LIMITS.facetRows, true),
      stagger: typeof f.stagger === 'boolean' ? f.stagger : F.stagger,
      irregularity: num(f.irregularity, F.irregularity, LIMITS.facetIrregularity),
      seed: num(f.seed, F.seed, LIMITS.facetSeed, true),
      rimMm: num(f.rimMm, F.rimMm, LIMITS.facetRimMm),
    };
  }
  return out;
}


// pattern.slant (#19, D71): degrees a layer turns past the one below, even
// or per facet. A slant saved in cells a layer (D70, before #19) gets the
// degrees that lean as far on the Pattern's average layer; `pattern` is the
// rest of the Pattern, normalised, which that needs.
function normaliseSlant(input, d, pattern) {
  const s = isObject(input) ? input : {};
  const of = (deg, cells) => {
    if (Number.isFinite(deg) || !Number.isFinite(cells)) return num(deg, 0, LIMITS.slantDeg);
    return slantDegreesOfCells({ ...d, pattern: { ...pattern, slant: { ...NO_SLANT } } }, cells);
  };
  return { degrees: of(s.degrees, s.cells), perFacet: s.perFacet === true, toDegrees: of(s.toDegrees, s.toCells) };
}

// The Pattern's range in wall layers: whole, From no higher than To, both
// on the wall. A design from before version 7 names heights in mm instead,
// and gets the layers they printed on (#20); each end on its own, so a
// change that names one layer keeps the other end as it was.
function normaliseRange(input, d, fallback, old) {
  const top = topLayer(d);
  const was = old && (Number.isFinite(input.fromMm) || Number.isFinite(input.toMm))
    ? layersOfRange(d, Number.isFinite(input.fromMm) ? input.fromMm : 0, Number.isFinite(input.toMm) ? input.toMm : d.form.height)
    : fallback;
  let fromLayer = Math.min(num(input.fromLayer, was.fromLayer, LIMITS.fromLayer, true), top);
  let toLayer = Math.min(num(input.toLayer, was.toLayer, LIMITS.toLayer, true), top);
  if (fromLayer > toLayer) [fromLayer, toLayer] = [toLayer, fromLayer];
  return { fromLayer, toLayer };
}


/**
 * Whether the Pattern's drawing is one of your own that was sent with the design and refused for a
 * fault of its own (#52): it takes the Pattern with it, as a map of your own takes its Morph (D116).
 * Past MAX_ASSETS it is not, unlike a map: the app keeps every image it is given, so a person's own
 * drawing can be the 33rd, and its Pattern stays and warns (review round 1). Shared with the corrections.
 * @param {object} json the design as sent
 */
export function drawingRefused(json) {
  const id = isObject(json.pattern) ? json.pattern.drawing : undefined;
  return typeof id === 'string' && id.startsWith('user:') && isObject(json.assets) && Object.hasOwn(json.assets, id) && assetFault(id, json.assets[id]) !== null;
}

// design.pattern (D38–D42): null, or a drawing id with every setting clamped.
// Depth is at most two thirds of a bead and the spacing half a bead to three beads,
// for the bead width the design has now. A Pattern that names no `sits` is Inset (#15). A drawing that can't be found is
// kept; the toolpath reports it. One of your own sent and refused for a fault of its own goes, and the Pattern with it (drawingRefused).
function normalisePattern(input, d, old) {
  if (!isObject(input) || typeof input.drawing !== 'string' || !input.drawing || input.drawing.length > 80) return null;
  const w = d.layers.beadWidthMm;
  const density = isObject(input.density) ? input.density : {};
  const fade = isObject(input.fade) ? input.fade : {};
  const range = normaliseRange(input, d, defaultPatternRange(d), old);
  const out = {
    drawing: input.drawing,
    depthMm: num(input.depthMm, DEPTH_BEADS.default * w, { min: 0, max: DEPTH_BEADS.max * w }),
    density: {
      by: pick(density.by, DENSITY_FACES, 'spacing'),
      spacingMm: num(density.spacingMm, defaultSpacingMm(w), { min: SPACING_BEADS.min * w, max: SPACING_BEADS.max * w }),
      points: num(density.points, DEFAULT_POINTS, LIMITS.points, true),
    },
    fromLayer: range.fromLayer,
    toLayer: range.toLayer,
    fade: { shape: pick(fade.shape, FADE_SHAPES, 'even'), amount: num(fade.amount, 1, LIMITS.amount) },
    softenCells: num(input.softenCells, 0, LIMITS.softenCells),
    slant: { ...NO_SLANT },
    sits: pick(input.sits, PATTERN_SITS, DEFAULT_SITS),
  };
  out.slant = normaliseSlant(input.slant, d, out);
  return out;
}

/**
 * A design without the optional fields when they are empty (assets {},
 * form.morph null and pattern null), so files stay short.
 * @param {object} d a design
 * @returns {object} d itself, or a shallow copy without the empty fields
 */
export function compactDesign(d) {
  const emptyAssets = !isObject(d.assets) || Object.keys(d.assets).length === 0;
  const noMorph = isObject(d.form) && d.form.morph == null;
  const noPattern = Object.hasOwn(d, 'pattern') && d.pattern == null;
  if (!emptyAssets && !noMorph && !noPattern) return d;
  const out = { ...d };
  if (emptyAssets) delete out.assets;
  if (noPattern) delete out.pattern;
  if (noMorph) {
    out.form = { ...d.form };
    delete out.form.morph;
  }
  return out;
}

/**
 * Whether an opened file is a design at all, before normaliseDesign() fills
 * the gaps: it names the design schema, or (an older file without one) it
 * holds a form. Any other JSON, such as `{"hello": 1}`, would otherwise
 * normalise into the default pot without a word.
 * @param {unknown} json
 * @returns {boolean}
 */
export function looksLikeDesign(json) {
  if (!isObject(json)) return false;
  if (json.schema !== undefined) return json.schema === DESIGN_SCHEMA;
  return isObject(json.form);
}

/**
 * Whether a design names its Pattern's range in mm, as before version 7
 * (#20): its version is older, or it names none.
 * @param {object} json
 */
export function rangeInMm(json) {
  return !(typeof json.version === 'number' && json.version >= 7);
}

/**
 * Fills defaults, clamps ranges, sorts knots and migrates older versions.
 * Never throws on missing or broken fields.
 * @param {unknown} json
 * @returns {object} a new, normalised design
 * @throws {TypeError} when json is not a design at all
 */
export function normaliseDesign(json) {
  if (!isObject(json)) throw new TypeError('Not a design: expected an object');
  if (json.schema !== undefined && json.schema !== DESIGN_SCHEMA) throw new TypeError(`Not a design: schema ${json.schema}`);
  if (typeof json.version === 'number' && json.version > DESIGN_VERSION) {
    throw new TypeError(`This design was made by a newer version (${json.version})`);
  }
  const D = DEFAULT;
  const form = isObject(json.form) ? json.form : {};
  const profile = isObject(form.profile) ? form.profile : {};
  const plan = isObject(form.plan) ? form.plan : {};
  const twist = isObject(form.twist) ? form.twist : {};
  const layers = isObject(json.layers) ? json.layers : {};
  const rules = isObject(json.rules) ? json.rules : {};
  const seam = isObject(layers.seam) ? layers.seam : {};
  const base = isObject(json.base) ? json.base : {};
  const hole = isObject(base.hole) ? base.hole : {};
  const finish = isObject(json.finish) ? json.finish : {};
  const meta = isObject(json.meta) ? json.meta : {};

  const beadWidthMm = num(layers.beadWidthMm, D.layers.beadWidthMm, LIMITS.beadWidthMm);
  const layerHeightMm = num(layers.layerHeightMm, D.layers.layerHeightMm, LIMITS.layerHeightMm);
  const lastKnotZ = Array.isArray(profile.knots) && profile.knots.length ? profile.knots.at(-1)?.z : undefined;
  const height = num(form.height, Number.isFinite(lastKnotZ) ? lastKnotZ : D.form.height, LIMITS.height);
  const knots = normaliseKnots(profile.knots, height, layerHeightMm, 2 * beadWidthMm, D.form.profile.knots);

  const angle = num(seam.angleDeg, 0);
  // Before the Morph, which may name a map of your own among them (D116).
  const assets = normaliseAssets(json.assets);
  const out = {
    schema: DESIGN_SCHEMA,
    version: DESIGN_VERSION,
    units: 'mm',
    // Names come from files too, so keep them to a length every tile and file name can hold.
    meta: { ...structuredClone(meta), name: typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim().slice(0, 80) : D.meta.name },
    form: {
      height,
      profile: {
        interp: pick(profile.interp, INTERPS, D.form.profile.interp),
        tension: num(profile.tension, D.form.profile.tension, LIMITS.tension),
        cornerMm: num(profile.cornerMm, 0, LIMITS.cornerMm),
        knots,
      },
      plan: {
        footprint: pick(plan.footprint, FOOTPRINTS, 'circle'),
        depthRatio: num(plan.depthRatio, 1, LIMITS.depthRatio),
        cornerRounding: num(plan.cornerRounding, 0, LIMITS.cornerRounding),
      },
      twist: { degrees: num(twist.degrees, 0, LIMITS.twist) },
      morph: normaliseMorph(form.morph, assets),
    },
    pattern: null,
    layers: {
      beadWidthMm,
      layerHeightMm,
      seam: {
        rampPoints: num(seam.rampPoints, D.layers.seam.rampPoints, LIMITS.rampPoints, true),
        position: pick(seam.position, SEAM_POSITIONS, 'fixed'),
        angleDeg: angle - 360 * Math.floor(angle / 360),
        // A design from before version 8 names none: saved designs switch to Planar (D129).
        style: pick(seam.style, SEAM_STYLES, 'planar'),
      },
    },
    rules: {
      restShare: num(rules.restShare, D.rules.restShare, LIMITS.restShare),
      supportRatio: num(rules.supportRatio, D.rules.supportRatio, LIMITS.supportRatio),
      curveRatio: num(rules.curveRatio, D.rules.curveRatio, LIMITS.curveRatio),
    },
    base: {
      layers: basePairs(num(base.layers, D.base.layers, LIMITS.baseLayers, true)),
      pattern: pick(base.pattern, BASE_PATTERNS, 'spiral'),
      spacingRatio: num(base.spacingRatio, D.base.spacingRatio, LIMITS.spacingRatio),
      outline: base.outline !== false,
      hole: { diameter: num(hole.diameter, 0, LIMITS.holeDiameter) },
    },
    finish: {
      walls: finish.walls === 2 ? 2 : 1,
      wallSpacingMm: num(finish.wallSpacingMm, 0.9 * beadWidthMm, LIMITS.wallSpacingMm),
      innerWall: pick(finish.innerWall, INNER_WALLS, 'smooth'),
    },
    assets,
  };
  // Last: its defaults depend on the rest (the bead width, the height, the base).
  out.pattern = drawingRefused(json) ? null : normalisePattern(json.pattern, out, rangeInMm(json));
  return out;
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!Object.hasOwn(b, k) || !deepEqual(a[k], b[k])) return false;
  return true;
}

/**
 * Deep equality of two designs, ignoring meta (name, id, dates). Empty
 * assets, a null morph and a null pattern equal their absence (compactDesign).
 */
export function designsEqual(a, b) {
  const { meta: _a, ...restA } = compactDesign(a);
  const { meta: _b, ...restB } = compactDesign(b);
  return deepEqual(restA, restB);
}

// Keeps the Pattern's range on the wall after the height changed.
function clampRanges(d) {
  const range = d.pattern;
  if (!range) return;
  const top = topLayer(d);
  range.toLayer = Math.min(Math.max(range.toLayer, 1), top);
  range.fromLayer = Math.min(Math.max(range.fromLayer, 1), range.toLayer);
}

/**
 * Moves a profile point (design §9.1). The bottom point stays at height 0;
 * moving the top point changes the height. Neighbours keep at least one layer
 * height apart and the radius stays at or above 2 × bead width.
 * Mutates d in place.
 * @param {object} d a normalised design
 * @param {number} index
 * @param {{ z?: number, r?: number }} to
 */
export function moveKnot(d, index, { z, r } = {}) {
  const knots = d.form.profile.knots;
  const k = knots[index];
  if (!k) return;
  const h = d.layers.layerHeightMm;
  if (Number.isFinite(r)) k.r = Math.min(Math.max(r, minRadius(d), LIMITS.knotR.min), LIMITS.knotR.max);
  if (!Number.isFinite(z)) return;
  if (index === 0) {
    k.z = 0;
  } else if (index === knots.length - 1) {
    k.z = Math.min(Math.max(z, knots[index - 1].z + h, LIMITS.height.min), LIMITS.height.max);
    d.form.height = k.z;
    clampRanges(d);
  } else {
    k.z = Math.min(Math.max(z, knots[index - 1].z + h), knots[index + 1].z - h);
  }
}

/**
 * Adds a profile point between its neighbours in height.
 * @param {object} d
 * @param {{ z: number, r?: number }} at r defaults to the curve's radius at z
 * @returns {number} index of the new point, or −1 (12 points already, or no room)
 */
export function insertKnot(d, { z, r } = {}) {
  const knots = d.form.profile.knots;
  if (knots.length >= MAX_KNOTS || !Number.isFinite(z)) return -1;
  const h = d.layers.layerHeightMm;
  let i = 1;
  while (i < knots.length - 1 && knots[i].z < z) i++;
  const lo = knots[i - 1].z + h;
  const hi = knots[i].z - h;
  if (lo > hi) return -1;
  const zz = Math.min(Math.max(z, lo), hi);
  const rr = Number.isFinite(r) ? r : createProfile(d.form.profile).at(zz);
  knots.splice(i, 0, { z: zz, r: Math.min(Math.max(rr, minRadius(d), LIMITS.knotR.min), LIMITS.knotR.max) });
  return i;
}

/**
 * Removes a profile point.
 * @returns {boolean} false for the bottom or top point, or when only 2 remain
 */
export function deleteKnot(d, index) {
  const knots = d.form.profile.knots;
  if (index <= 0 || index >= knots.length - 1 || knots.length <= MIN_KNOTS) return false;
  knots.splice(index, 1);
  return true;
}

/**
 * Sets the height, scaling every point height in proportion. Stops short of
 * squeezing two points closer than a layer. The Pattern keeps its first
 * layer (#20); its last keeps its place under the rim when it lies in the
 * wall's upper half, so a Pattern that ran to the top still does, and
 * elsewhere keeps its layer.
 * @param {object} d @param {number} mm
 */
export function setHeight(d, mm) {
  const knots = d.form.profile.knots;
  const H = d.form.height;
  const h = d.layers.layerHeightMm;
  const wallBefore = layerCounts(d).wall;
  let gap = Infinity;
  for (let i = 1; i < knots.length; i++) gap = Math.min(gap, knots[i].z - knots[i - 1].z);
  const target = Math.min(Math.max(mm, LIMITS.height.min, (h * H) / gap), LIMITS.height.max);
  const s = target / H;
  for (const k of knots) k.z *= s;
  knots[0].z = 0;
  knots[knots.length - 1].z = target;
  d.form.height = target;
  if (d.pattern && 2 * d.pattern.toLayer > wallBefore) {
    d.pattern.toLayer = layerCounts(d).wall - (wallBefore - d.pattern.toLayer);
  }
  clampRanges(d);
}

/**
 * Sets the layer height. The Pattern keeps its place on the pot (#44): From
 * takes the wall layer that starts nearest where From's layer started, To
 * the one that ends nearest where To's layer ended, and a Pattern that
 * started at the first wall layer or ran to the top still does. The base
 * keeps its layers. The place is the one the Pattern has on `was`: d itself,
 * or the design before the layer height began to change, so changing it a
 * step at a time keeps the Pattern where it was, not where the last step
 * put it.
 * @param {object} d @param {number} mm @param {object} [was]
 */
export function setLayerHeight(d, mm, was = d) {
  const p = was.pattern;
  const h = was.layers.layerHeightMm;
  const { base, wall } = layerCounts(was);
  d.layers.layerHeightMm = num(mm, d.layers.layerHeightMm, LIMITS.layerHeightMm);
  if (p && d.pattern) {
    // The new layers' boundary nearest the old layers' boundary n, both counted from the foot.
    const nearest = (n) => Math.round((n * h) / d.layers.layerHeightMm);
    const now = layerCounts(d);
    d.pattern.fromLayer = p.fromLayer > 1 ? nearest(base + p.fromLayer - 1) - now.base + 1 : 1;
    d.pattern.toLayer = p.toLayer < wall ? nearest(base + p.toLayer) - now.base : now.wall;
  }
  clampRanges(d);
}

/** An angle wrapped into 0–360°, to the hundredth of a degree (a node's angle is seldom whole, #17). */
export function wrapAngle(v) {
  const a = Math.round((((v % 360) + 360) % 360) * 100) / 100;
  return a >= 360 ? 0 : a;
}

/**
 * Widest radius of the evaluated profile curve (not just of the knots: a
 * smooth curve can bulge past them).
 * @param {object} d @returns {number} mm
 */
export function widestRadius(d) {
  const curve = createProfile(d.form.profile);
  let widest = 0;
  for (const k of d.form.profile.knots) widest = Math.max(widest, curve.at(k.z));
  const H = d.form.height;
  const steps = Math.ceil(H / 0.5);
  for (let i = 0; i <= steps; i++) widest = Math.max(widest, curve.at((H * i) / steps));
  return widest;
}

/**
 * The numbers the Height, Width and Depth controls show and setHeight, setWidth
 * and setDepth set: the height, and the wall's centre line at its widest across
 * and deep. The pot's outer size is a bead width (and any Pattern or Morph) more.
 * @param {object} d @returns {{ heightMm: number, widthMm: number, depthMm: number }}
 */
export function controlSize(d) {
  const widthMm = 2 * widestRadius(d);
  return { heightMm: d.form.height, widthMm, depthMm: widthMm * (d.form.plan.depthRatio ?? 1) };
}

/**
 * Sets the widest diameter, scaling every point radius in proportion so the
 * curve keeps its character (C6).
 * @param {object} d @param {number} mm
 */
export function setWidth(d, mm) {
  const target = Math.min(Math.max(mm, LIMITS.width.min), LIMITS.width.max);
  const s = target / (2 * widestRadius(d));
  for (const k of d.form.profile.knots) {
    k.r = Math.min(Math.max(k.r * s, minRadius(d), LIMITS.knotR.min), LIMITS.knotR.max);
  }
}

/**
 * Sets the depth (Y size) as a ratio of the width.
 * @param {object} d @param {number} mm
 */
export function setDepth(d, mm) {
  const width = 2 * widestRadius(d);
  const ratio = Math.min(Math.max(mm, LIMITS.depth.min), LIMITS.depth.max) / width;
  d.form.plan.depthRatio = Math.min(Math.max(ratio, LIMITS.depthRatio.min), LIMITS.depthRatio.max);
}
