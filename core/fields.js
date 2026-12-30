// The field catalogue: every field of a design with its name, part and unit.
// One list that the controls' choices, the JSON schema, the correction report
// and the change descriptions of co-design are built from, so they cannot drift
// apart. Only the phone's mm · pts toggle for the density is written by hand.
// Pure data: it reads the core's own limits and option lists and copies none.

import { DESIGN_VERSION, FOOTPRINTS, INNER_WALLS, INTERPS, SEAM_POSITIONS, SEAM_STYLES, isObject } from './design.js';
import { DENSITY_FACES, FADE_SHAPES, PATTERN_SITS } from './layer-pattern.js';
import { BASE_PATTERNS } from './base-infill.js';

/** @typedef {'shape' | 'pattern' | 'layers' | 'base' | 'print'} Part */
/**
 * @typedef {{ path: string, label: string, about: string, part: Part | null,
 *   type: 'number' | 'integer' | 'option' | 'boolean' | 'text' | 'points' | 'assets',
 *   unit?: 'mm' | '°' | '', options?: readonly string[], optionLabels?: Record<string, string>,
 *   limit?: string, nullable?: string, ask?: string, percent?: boolean }} Field
 */

export const PARTS = Object.freeze(['shape', 'pattern', 'layers', 'base', 'print']);
export const PART_NAMES = Object.freeze({ shape: 'Shape', pattern: 'Pattern', layers: 'Layers & seam', base: 'Base', print: 'Print' });
export const PART_LETTERS = Object.freeze({ shape: 'S', pattern: 'P', layers: 'L', base: 'B', print: 'Pr' });

// path, label, type, part, about, then what else applies. The order is the journey's.
const f = (path, label, type, part, about, more = {}) => Object.freeze({ path, label, about, part, type, ...more });
const MORPH = { nullable: 'form.morph' };
const PAT = { nullable: 'pattern' };

/** @type {readonly Field[]} */
export const FIELDS = Object.freeze([
  f('schema', 'Schema', 'text', null, 'Always "vasecreator/design": it says this is a design.'),
  f('version', 'Version', 'text', null, `The design format version, ${DESIGN_VERSION} for this app.`),
  f('units', 'Units', 'text', null, 'Always "mm": every length in a design is in millimetres.'),
  f('meta.name', 'Name', 'text', null, 'The name of the design.'),
  f('meta.description', 'Description', 'text', null, 'A short line about the design.'),

  f('form.height', 'Height', 'number', 'shape', 'How tall the pot stands.', { unit: 'mm', limit: 'height', ask: 'size' }),
  f('form.profile.interp', 'Curve', 'option', 'shape', 'How the outline runs between its points.', {
    options: INTERPS, ask: 'outline',
    optionLabels: { catmullRomCentripetal: 'Smooth', monotone: 'Gentle', linear: 'Angular' },
  }),
  f('form.profile.tension', 'Tension', 'number', 'shape', 'How round a Smooth outline is.', { limit: 'tension' }),
  f('form.profile.cornerMm', 'Corner radius', 'number', 'shape', 'How much an Angular outline rounds its corners.', { unit: 'mm', limit: 'cornerMm' }),
  f('form.profile.knots', 'Points', 'points', 'shape', 'The outline: a list of points, each a height z and a radius r in mm, from the bottom up.', { ask: 'outline' }),
  f('form.plan.footprint', 'Footprint', 'option', 'shape', 'The shape of the pot seen from above.', {
    options: FOOTPRINTS, ask: 'footprint', optionLabels: { circle: 'Circle', rectangle: 'Rectangle' },
  }),
  f('form.plan.depthRatio', 'Depth', 'number', 'shape', 'How deep the pot is front to back, as a share of its width.', { limit: 'depthRatio', ask: 'size' }),
  f('form.plan.cornerRounding', 'Corner rounding', 'number', 'shape', 'How round the corners of a rectangle footprint are.', { limit: 'cornerRounding', ask: 'footprint', percent: true }),
  f('form.twist.degrees', 'Twist', 'number', 'shape', 'How far the pot turns from bottom to top.', { unit: '°', limit: 'twist', ask: 'twist' }),
  f('form.morph.map', 'Morph', 'text', 'shape', 'The map that pushes the wall in and out: a library id, or the id of a map of your own in assets (map:...).', MORPH),
  f('form.morph.softnessMm', 'Softness', 'number', 'shape', 'How soft the morph map is: a blur in mm.', { unit: 'mm', limit: 'morphSoftnessMm', ...MORPH }),
  f('form.morph.strengthMm', 'Strength', 'number', 'shape', 'The largest push of the morph, in or out.', { unit: 'mm', limit: 'morphStrengthMm', ...MORPH }),
  f('form.morph.repeats', 'Repeats', 'integer', 'shape', 'How many whole times the morph repeats around the pot. A map of your own goes once round.', { limit: 'morphRepeats', ...MORPH }),
  f('form.morph.blend', 'Blend', 'number', 'shape', 'How much of the morph to use.', { limit: 'morphBlend', ...MORPH }),
  f('form.morph.facets.rows', 'Rows', 'integer', 'shape', 'Rows of facets, from the bottom to the rim.', { limit: 'facetRows', ...MORPH }),
  f('form.morph.facets.seed', 'Shuffle', 'integer', 'shape', 'The number that shuffles the layout of irregular facets.', { limit: 'facetSeed', ...MORPH }),
  f('form.morph.facets.stagger', 'Stagger rows', 'boolean', 'shape', 'Whether every other row of facets is shifted half a facet.', MORPH),
  f('form.morph.facets.irregularity', 'Irregularity', 'number', 'shape', 'How far each facet moves from a neat grid.', { limit: 'facetIrregularity', percent: true, ...MORPH }),
  f('form.morph.facets.rimMm', 'Round rim', 'number', 'shape', 'The band below the rim where the facets fade back to round.', { unit: 'mm', limit: 'facetRimMm', ...MORPH }),

  f('pattern.drawing', 'Pattern', 'text', 'pattern', 'The drawing the Pattern repeats: a library id or one of your own in assets.', { ask: 'pattern', ...PAT }),
  f('pattern.depthMm', 'Depth', 'number', 'pattern', 'How far the Pattern goes in and out of the wall.', { unit: 'mm', limit: 'patternDepthMm', ask: 'pattern', ...PAT }),
  f('pattern.density.by', 'Density as', 'option', 'pattern', 'Whether the density is set as a spacing in mm or as points per layer.', {
    options: DENSITY_FACES, optionLabels: { spacing: 'Spacing', points: 'Points per layer' }, ...PAT,
  }),
  f('pattern.density.spacingMm', 'Density', 'number', 'pattern', 'How far apart the Pattern\'s cells are around the pot, on its average layer: half a bead width to three, one to start.', { unit: 'mm', limit: 'spacingMm', ...PAT }),
  f('pattern.density.points', 'Density', 'integer', 'pattern', 'How many points a layer has in the Pattern\'s range.', { limit: 'points', ...PAT }),
  f('pattern.fromLayer', 'From', 'integer', 'pattern', 'The first wall layer the Pattern prints on, counting from 1 at the bottom of the wall (above a base).', { limit: 'fromLayer', ask: 'patternRange', ...PAT }),
  f('pattern.toLayer', 'To', 'integer', 'pattern', 'The last wall layer the Pattern prints on; numbers.wallLayers in an answer is the top one.', { limit: 'toLayer', ask: 'patternRange', ...PAT }),
  f('pattern.fade.shape', 'Fade', 'option', 'pattern', 'Where along its range the Pattern is at full strength.', {
    options: FADE_SHAPES, ...PAT,
    optionLabels: { even: 'Even', fadesUp: 'Fades up', fadesDown: 'Fades down', middle: 'Middle', diagonal: 'Diagonal' },
  }),
  f('pattern.fade.amount', 'Fade amount', 'number', 'pattern', 'How much of the Pattern the fade takes away.', { limit: 'amount', percent: true, ...PAT }),
  f('pattern.softenCells', 'Soften', 'number', 'pattern', 'How many cells wide the Pattern\'s edges are softened, one at most; 0 is crisp.', { limit: 'softenCells', ...PAT }),
  f('pattern.slant.degrees', 'Slant', 'number', 'pattern', 'How far each layer of the Pattern turns round the pot past the one below, so its points lean.', { unit: '°', limit: 'slantDeg', ...PAT }),
  f('pattern.slant.toDegrees', 'Slant to', 'number', 'pattern', 'With a slant per facet: the turn a layer the facets reach at the other end.', { unit: '°', limit: 'slantDeg', ...PAT }),
  f('pattern.slant.perFacet', 'Slant per facet', 'boolean', 'pattern', 'Whether each Facets facet slants the Pattern on its own.', PAT),
  f('pattern.sits', 'Pattern sits', 'option', 'pattern', 'Whether the Pattern is cut into the plain wall (inset, the standard), centred on it or stands out of it.', {
    options: PATTERN_SITS, optionLabels: { centre: 'Centred', inset: 'Inset', offset: 'Offset' }, ...PAT,
  }),

  f('layers.beadWidthMm', 'Bead width', 'number', 'layers', 'How wide one bead of clay is.', { unit: 'mm', limit: 'beadWidthMm' }),
  f('layers.layerHeightMm', 'Layer height', 'number', 'layers', 'How high one layer of beads is.', { unit: 'mm', limit: 'layerHeightMm' }),
  f('layers.seam.rampPoints', 'Seam ramp', 'integer', 'layers', 'How many points the climb to the next layer takes, two at least.', { limit: 'rampPoints' }),
  f('layers.seam.position', 'Seam position', 'option', 'layers', 'Where the seam, the climb to the next layer, sits on the pot.', {
    options: SEAM_POSITIONS, ask: 'seam',
    optionLabels: { fixed: 'Fixed angle', followTwist: 'Follows twist', hidden: 'Hidden' },
  }),
  f('layers.seam.angleDeg', 'Seam angle', 'number', 'layers', 'The angle of a fixed seam around the pot.', { unit: '°', limit: 'angleDeg', ask: 'seam' }),
  f('layers.seam.style', 'Seam style', 'option', 'layers', 'How the layers climb: planar, the standard, keeps every layer level with a ramp at the seam; with spiralEnds the first layer grows and the top one thins.', {
    options: SEAM_STYLES, optionLabels: { planar: 'Planar', spiralEnds: 'Spiral ends' },
  }),

  f('rules.restShare', 'Bead resting', 'number', 'shape', 'The share of a bead\'s width that must lie on the bead below, 0.25 for a quarter. The pot, before its Pattern, is warned about where it leans further. The overhang limit in degrees follows from it, the bead width and the layer height.', { limit: 'restShare', percent: true }),
  f('rules.supportRatio', 'Hangs free from', 'number', 'pattern', 'A bead of the Pattern this far off the one below, as a share of a bead width, hangs free; hanging free for more than three bead widths along the path warns.', { limit: 'supportRatio', percent: true }),
  f('rules.curveRatio', 'Tightest curve', 'number', 'pattern', 'The tightest curve the wall may have, its radius as a share of a bead width; a Pattern, a Morph or a sharp corner can go past it.', { limit: 'curveRatio', percent: true }),

  f('base.layers', 'Base layers', 'integer', 'base', 'How many layers the floor has, in pairs. 0, the standard, is no base: the pot is open at the bottom.', { limit: 'baseLayers', ask: 'base' }),
  f('base.pattern', 'Infill', 'option', 'base', 'How the floor is filled.', {
    options: BASE_PATTERNS, optionLabels: { spiral: 'Spiral', lines: 'Lines' },
  }),
  f('base.spacingRatio', 'Infill spacing', 'number', 'base', 'How far apart the floor\'s lines run, as a share of the bead width.', { limit: 'spacingRatio' }),
  f('base.outline', 'Outline', 'boolean', 'base', 'Whether the floor gets rings round its edge.'),
  f('base.hole.diameter', 'Hole', 'number', 'base', 'The diameter of a hole in the floor, 0 for none.', { unit: 'mm', limit: 'holeDiameter', ask: 'base' }),

  f('finish.walls', 'Walls', 'integer', 'print', 'How many walls the pot is printed with, 1 or 2.'),
  f('finish.wallSpacingMm', 'Wall spacing', 'number', 'print', 'How far apart the two walls run.', { unit: 'mm', limit: 'wallSpacingMm' }),
  f('finish.innerWall', 'Inner wall', 'option', 'print', 'Whether the inner wall stays smooth or follows the Pattern.', {
    options: INNER_WALLS, optionLabels: { smooth: 'Smooth', followPattern: 'Follows pattern' },
  }),

  f('assets', 'Drawings, maps and images', 'assets', null, 'Your own drawings (user:...), Morph maps (map:...) and images (img:...), each under its own id. A drawing is { "kind": "recipe", "name": ..., "recipe": { "kind": "bitmap", "rows": [...] } }, its rows top row first (get_guide, drawings). A map is { "kind": "levels", "name": ..., "rows": [...] }, digits 0 to 9, top row first (get_guide, maps).'),
]);

const BY_PATH = new Map(FIELDS.map((x) => [x.path, x]));
const OPEN = FIELDS.filter((x) => x.type === 'points' || x.type === 'assets');
const FIRST_KEY = { form: 'shape', pattern: 'pattern', layers: 'layers', base: 'base', finish: 'print' };

// Two decimals, the finest step a control has; String turns a rounded -0 into '0'.
export const formatNumber = (n) => String(Math.round(n * 100) / 100);

/** A number with its unit: 'mm' and '%' after a space, '°' and the like joined, no unit and no trailing space. */
export const withUnit = (n, unit) => (unit === 'mm' || unit === '%' ? `${formatNumber(n)} ${unit}` : `${formatNumber(n)}${unit ?? ''}`);

/** The field at this exact path, else the 'points' or 'assets' field it lies in, else null. */
export function fieldAt(path) {
  return BY_PATH.get(path) ?? OPEN.find((x) => path.startsWith(`${x.path}.`)) ?? null;
}

/** What an option field can be, as a control takes it: every value with its label, or with the control's own `words` for it. */
export function choicesOf(path, words = {}) {
  const { options, optionLabels } = fieldAt(path);
  return options.map((value) => ({ value, label: words[value] ?? optionLabels[value] }));
}

/** The part a path belongs to; null for the design's own envelope and for a path nothing knows. */
export function partOf(path) {
  if (path.startsWith('assets.user:')) return 'pattern';
  // A map of your own is the Morph's, as an image is (D116).
  if (path.startsWith('assets.img:') || path.startsWith('assets.map:')) return 'shape';
  const field = fieldAt(path);
  if (field) return field.part;
  return FIRST_KEY[path.split('.')[0]] ?? null;
}

// The deepest real field path is four keys; deeper is hostile, and one leaf.
const MAX_DEPTH = 6;

/**
 * Every leaf of a design. It walks objects by key and stops at arrays (the
 * points are one leaf), at each entry of assets and at six keys deep (what
 * lies deeper is one leaf, so hostile nesting is harmless). The keys stay
 * apart, since one from outside may hold a dot.
 * @param {unknown} design
 * @returns {{ keys: string[], value: unknown }[]}
 */
export function leavesOf(design) {
  const out = [];
  const walk = (value, keys) => {
    if (keys.length === 1 && keys[0] === 'assets' && value && typeof value === 'object') {
      for (const [k, entry] of Object.entries(value)) out.push({ keys: ['assets', k], value: entry });
    } else if (isObject(value) && keys.length < MAX_DEPTH) {
      for (const [k, child] of Object.entries(value)) walk(child, [...keys, k]);
    } else out.push({ keys, value });
  };
  walk(design, []);
  return out;
}

/** Every leaf of a design (leavesOf) as a dotted path; an empty key at its start is left out. */
export const leafPaths = (design) => leavesOf(design).map(({ keys }) => keys.reduce((path, k) => (path ? `${path}.${k}` : k), ''));

/**
 * Whether two values are equal, with numbers within 1e-9: the clamps and the rescaling of the points
 * do arithmetic. Iterative, because what comes from outside can nest as deep as it likes.
 */
export function same(a, b) {
  const todo = [[a, b]];
  while (todo.length) {
    const [x, y] = todo.pop();
    if (x === y || (Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= 1e-9)) continue;
    if (Array.isArray(x) !== Array.isArray(y) || x === null || y === null || typeof x !== 'object' || typeof y !== 'object') return false;
    const kx = Object.keys(x);
    if (kx.length !== Object.keys(y).length) return false;
    for (const k of kx) {
      if (!Object.hasOwn(y, k)) return false;
      todo.push([x[k], y[k]]);
    }
  }
  return true;
}
