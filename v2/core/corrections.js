// The correction report (co-design, D90): when an AI or a link hands the app a
// design, the app says what it changed and why. design.js stays the one place
// that corrects; this compares what was asked with what normaliseDesign made,
// leaf by leaf, and names the rule in design.js behind each difference.

import { LIMITS, MAX_KNOTS, MIN_KNOTS, normaliseDesign } from './design.js';
import { fieldAt, leafPaths } from './fields.js';
import { FACETS_MAP, FACETS_MIN_AROUND } from './morph.js';

/** @typedef {{ path: string, asked: unknown, made: unknown, reason: string }} Correction */

const KNOTS = 'form.profile.knots';
// The parents that are null when off; asked as anything else and made null, they are one correction.
const NULLABLE = Object.freeze({ pattern: 'a pattern needs a drawing', 'form.morph': 'not a morph Vasecreator knows' });
const NULLABLE_LABELS = Object.freeze({ pattern: 'Pattern', 'form.morph': 'Morph' });
// The envelope and the name are the app's own business, not the design's shape.
const unchecked = (path) => path === 'schema' || path === 'version' || path === 'units' || path === 'meta' || path.startsWith('meta.');

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const within = (path, parent) => path === parent || path.startsWith(`${parent}.`);

// Equal, with numbers within 1e-9: the clamps and the rescaling of the points do arithmetic.
function same(a, b) {
  if (a === b) return true;
  if (finite(a) && finite(b)) return Math.abs(a - b) <= 1e-9;
  if (Array.isArray(a) !== Array.isArray(b) || a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
}

// A dotted path back to its value. Keys from outside may hold dots themselves,
// so each step tries the longest-fitting key too.
function valueAt(v, keys) {
  if (keys.length === 0) return v;
  if (!isObject(v)) return undefined;
  for (let n = 1; n <= keys.length; n++) {
    const k = keys.slice(0, n).join('.');
    if (!Object.hasOwn(v, k)) continue;
    const found = valueAt(v[k], keys.slice(n));
    if (found !== undefined) return found;
  }
  return undefined;
}

// Two decimals, the finest step a control has.
const fmt = (n) => String(Math.round(n * 100) / 100);
const withUnit = (n, unit) => (unit === 'mm' ? `${fmt(n)} mm` : `${fmt(n)}${unit ?? ''}`);

// Why a number or option field was changed: the rules of normaliseDesign, most specific first.
function reasonFor(path, field, asked, made, d) {
  if (path === 'finish.walls') return '1 or 2 walls';
  if (field.type === 'option') return `one of: ${field.options.join(', ')}`;
  if (field.type !== 'number' && field.type !== 'integer') return 'not allowed here';
  if (!finite(asked)) return 'not a number';
  if (path === 'layers.seam.angleDeg') return 'angles wrap at 360°';
  if (path === 'pattern.depthMm' && made < asked) return `at most two thirds of the bead width (${fmt(made)} mm)`;
  if (path === 'pattern.density.spacingMm') return 'between a quarter and three bead widths';
  if (path === 'pattern.fromMm' || path === 'pattern.toMm') return 'inside the height, at least a layer apart';
  if (path === 'form.morph.repeats' && d.form.morph?.map === FACETS_MAP && made === FACETS_MIN_AROUND && asked < made) {
    return `facets need at least ${FACETS_MIN_AROUND} around`;
  }
  const limit = LIMITS[field.limit];
  if (limit && made === limit.max && asked > made) return `at most ${withUnit(limit.max, field.unit)}`;
  if (limit && made === limit.min && asked < made) return `at least ${withUnit(limit.min, field.unit)}`;
  if (path.startsWith('pattern.slant.')) return 'whole quarter cells';
  if (field.type === 'integer' && made === Math.round(asked)) return 'a whole number';
  if (path === 'base.layers') return 'base layers come in pairs';
  return 'not allowed here';
}

// One point's own fields against the point it became.
function pointCorrections(k, i, m, d) {
  const out = [];
  for (const key of Object.keys(k)) {
    const path = `${KNOTS}.${i}.${key}`;
    const asked = k[key];
    const made = m[key];
    if (same(asked, made) || (key === 'sharp' && asked === false && made === undefined)) continue;
    let reason;
    if (key === 'z') reason = 'the points are spread over the height';
    else if (key === 'r') {
      reason = made === LIMITS.knotR.max && asked > made
        ? `at most ${withUnit(LIMITS.knotR.max, 'mm')}`
        : `too thin for the bead: at least ${withUnit(2 * d.layers.beadWidthMm, 'mm')} (two bead widths)`;
    } else if (key === 'corner') {
      if (!finite(asked)) reason = 'not a number';
      else reason = asked > made ? `at most ${withUnit(LIMITS.cornerMm.max, 'mm')}` : `at least ${withUnit(0, 'mm')}`;
    } else if (key === 'sharp') reason = 'not allowed here';
    else reason = 'not part of a design';
    out.push({ path, asked, made, reason });
  }
  return out;
}

// The points: point by point when every asked point was kept, else one correction for them all.
function knotCorrections(asked, made, d) {
  if (same(asked, made)) return [];
  const whole = (reason) => [{ path: KNOTS, asked, made, reason }];
  if (!Array.isArray(asked)) return whole('not allowed here');
  const valid = asked.map((k, i) => [k, i]).filter(([k]) => isObject(k) && finite(k.z) && finite(k.r));
  if (valid.length < asked.length || valid.length < MIN_KNOTS) return whole('not allowed here');
  if (made.length < asked.length) {
    return whole(asked.length > MAX_KNOTS && made.length === MAX_KNOTS ? `at most ${MAX_KNOTS} points` : 'points closer than a layer apart are dropped');
  }
  // normaliseDesign sorts the points by height (a stable sort), so asked point i became made point became[i].
  const became = new Map(valid.sort(([a], [b]) => a.z - b.z).map(([, i], j) => [i, j]));
  return asked.flatMap((k, i) => pointCorrections(k, i, made[became.get(i)], d));
}

/**
 * normaliseDesign, with what it changed and why.
 * @param {unknown} json
 * @returns {{ design: object, corrections: Correction[] }} design is exactly normaliseDesign(json)
 * @throws {TypeError} what normaliseDesign throws
 */
export function normaliseDesignReport(json) {
  const design = normaliseDesign(json);
  const corrections = [];
  const grouped = new Set();
  for (const path of leafPaths(json)) {
    if (unchecked(path)) continue;
    const parent = Object.keys(NULLABLE).find((p) => within(path, p) && valueAt(design, p.split('.')) === null);
    if (parent) {
      if (grouped.has(parent)) continue;
      grouped.add(parent);
      const asked = valueAt(json, parent.split('.'));
      if (asked !== null) corrections.push({ path: parent, asked, made: null, reason: NULLABLE[parent] });
      continue;
    }
    if (within(path, KNOTS)) {
      if (grouped.has(KNOTS)) continue;
      grouped.add(KNOTS);
      corrections.push(...knotCorrections(json.form.profile.knots, design.form.profile.knots, design));
      continue;
    }
    const field = fieldAt(path);
    if (field?.type === 'assets' && path !== 'assets') {
      const key = path.slice('assets.'.length);
      const asked = json.assets[key];
      const made = design.assets[key];
      if (!same(asked, made)) {
        corrections.push({ path, asked, made, reason: made === undefined ? 'not a drawing or image Vasecreator can read' : 'not allowed here' });
      }
      continue;
    }
    const keys = path.split('.');
    const asked = valueAt(json, keys);
    const made = field ? valueAt(design, keys) : undefined;
    if (same(asked, made)) continue;
    corrections.push({ path, asked, made, reason: field ? reasonFor(path, field, asked, made, design) : 'not part of a design' });
  }
  return { design, corrections };
}

function say(value, field) {
  if (finite(value)) return withUnit(value, field?.unit);
  if (value === undefined || value === null) return 'nothing';
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && field?.type === 'points') return `${value.length} points`;
  return JSON.stringify(value);
}

/**
 * One correction in words: 'Asked Height 2000 mm, made 1000 mm: at most 1000 mm'.
 * @param {Correction} c
 * @returns {string}
 */
export function correctionText(c) {
  const field = fieldAt(c.path);
  const label = NULLABLE_LABELS[c.path] ?? field?.label ?? c.path;
  return `Asked ${label} ${say(c.asked, field)}, made ${say(c.made, field)}: ${c.reason}`;
}
