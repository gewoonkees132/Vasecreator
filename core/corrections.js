// The correction report (co-design, D90): when an AI or a link hands the app a
// design, the app says what it changed and why. design.js stays the one place
// that corrects; this compares what was asked with what normaliseDesign made,
// leaf by leaf, and names the rule in design.js behind each difference.

import { LIMITS, MAX_ASSETS, MAX_KNOTS, MIN_KNOTS, assetFault, drawingRefused, layerCounts, normaliseDesign, rangeInMm, readAsset } from './design.js';
import { fieldAt, formatNumber, withUnit } from './fields.js';
import { FACETS_MAP, FACETS_MIN_AROUND, isOwnMap } from './morph.js';

/** @typedef {{ path: string, asked: unknown, made: unknown, reason: string }} Correction */

const KNOTS = 'form.profile.knots';
// The parents that are null when off; asked as anything else and made null, they are one correction.
const NULLABLE = Object.freeze({ pattern: 'a pattern needs a drawing', 'form.morph': 'not a morph Vasecreator knows' });
const NULLABLE_LABELS = Object.freeze({ pattern: 'Pattern', 'form.morph': 'Morph' });
// The envelope and the name are the app's own business, not the design's shape.
const UNCHECKED = new Set(['schema', 'version', 'units', 'meta']);
// No field of a design lies deeper than four keys (form.morph.facets.rows); an
// object this deep is reported whole, so hostile nesting cannot exhaust the stack.
const MAX_DEPTH = 6;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// A design saved before version 7 says so: its version is a number under 7 (D124).
const savedBefore7 = (json) => typeof json.version === 'number' && json.version < 7;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const startsWith = (keys, parent) => parent.every((k, i) => keys[i] === k);

// Equal, with numbers within 1e-9: the clamps and the rescaling of the points do
// arithmetic. Iterative, because what was asked can nest as deep as it likes.
function same(a, b) {
  const todo = [[a, b]];
  while (todo.length) {
    const [x, y] = todo.pop();
    if (x === y || (finite(x) && finite(y) && Math.abs(x - y) <= 1e-9)) continue;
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

// The leaves of what was asked, walked the way leafPaths walks a design (it
// stops at arrays and at each entry of assets), but with the keys kept apart,
// since a key from outside may hold a dot, and no deeper than MAX_DEPTH.
function askedLeaves(json) {
  const out = [];
  const walk = (v, keys) => {
    if (keys.length === 1 && keys[0] === 'assets' && v && typeof v === 'object') {
      for (const k of Object.keys(v)) out.push({ keys: ['assets', k], asked: v[k] });
    } else if (isObject(v) && keys.length < MAX_DEPTH) {
      for (const [k, child] of Object.entries(v)) if (keys.length || !UNCHECKED.has(k)) walk(child, [...keys, k]);
    } else out.push({ keys, asked: v });
  };
  walk(json, []);
  return out;
}

const valueAt = (v, keys) => keys.reduce((o, k) => (isObject(o) ? o[k] : undefined), v);

// Why a number or option field was changed: the rules of normaliseDesign, most specific first.
function reasonFor(path, field, asked, made, d) {
  if (path === 'finish.walls') return '1 or 2 walls';
  if (field.type === 'option') return `one of: ${field.options.join(', ')}`;
  if (field.type !== 'number' && field.type !== 'integer') return 'not allowed here';
  if (!finite(asked)) return 'not a number';
  if (path === 'layers.seam.angleDeg') return 'angles wrap at 360°';
  if (path === 'pattern.depthMm' && made < asked) return `at most two thirds of the bead width (${formatNumber(made)} mm)`;
  if (path === 'pattern.density.spacingMm') return 'between half a bead width and three';
  if (path === 'pattern.fromLayer' || path === 'pattern.toLayer') {
    if (!Number.isInteger(asked)) return 'a whole number';
    return `on the wall: from layer 1 to ${layerCounts(d).wall}, From no higher than To`;
  }
  if (path === 'form.morph.repeats' && d.form.morph?.map === FACETS_MAP && made === FACETS_MIN_AROUND && asked < made) {
    return `facets need at least ${FACETS_MIN_AROUND} around`;
  }
  if (path === 'form.morph.repeats' && isOwnMap(d.form.morph?.map)) return 'a map of your own goes once round the pot';
  const limit = LIMITS[field.limit];
  if (limit && made === limit.max && asked > made) return `at most ${withUnit(limit.max, field.unit)}`;
  if (limit && made === limit.min && asked < made) return `at least ${withUnit(limit.min, field.unit)}`;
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

// Why a Morph naming a map of your own has none: the map was sent and refused, or never sent.
function ownMapMissing(json, id) {
  return isObject(json.assets) && Object.hasOwn(json.assets, id)
    ? 'its map was refused, so the Morph went with it; the correction for Drawings, maps and images says why'
    : 'a map of your own needs its levels in assets under the same id';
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
  for (const { keys, asked } of askedLeaves(json)) {
    const path = keys.join('.');
    const parent = Object.keys(NULLABLE).find((p) => startsWith(keys, p.split('.')) && valueAt(design, p.split('.')) === null);
    if (parent) {
      if (grouped.has(parent)) continue;
      grouped.add(parent);
      const whole = valueAt(json, parent.split('.'));
      // A map of your own lives in assets (D116): without it there, the Morph has nothing to draw. When
      // it was there and refused, its own correction says why (review round 1), as a drawing's does (#52).
      const reason = parent === 'form.morph' && isOwnMap(whole?.map) ? ownMapMissing(json, whole.map)
        : parent === 'pattern' && drawingRefused(json) ? 'its drawing was refused, so the Pattern went with it; the correction for Drawings, maps and images says why'
        : NULLABLE[parent];
      if (whole !== null) corrections.push({ path: parent, asked: whole, made: null, reason });
      continue;
    }
    if (startsWith(keys, ['form', 'profile', 'knots'])) {
      if (grouped.has(KNOTS)) continue;
      grouped.add(KNOTS);
      corrections.push(...knotCorrections(json.form.profile.knots, design.form.profile.knots, design));
      continue;
    }
    if (keys.length === 2 && keys[0] === 'assets') {
      const made = design.assets[keys[1]];
      // A drawing sent as rows (#8) is kept as cells: what it was read as is what was asked.
      if (same(asked, made) || (made !== undefined && same(readAsset(keys[1], asked), made))) continue;
      const reason = made !== undefined ? 'not allowed here'
        : assetFault(keys[1], asked) ?? `at most ${MAX_ASSETS} drawings, maps and images`;
      corrections.push({ path, asked, made, reason });
      continue;
    }
    // A range in mm from before version 7 is now the layers it printed on (#20): nothing to correct.
    if ((path === 'pattern.fromMm' || path === 'pattern.toMm') && design.pattern && rangeInMm(json)) continue;
    // So is the overhang limit in degrees of a design saved before #10, which the rest share replaced:
    // normaliseDesign drops it for the standard share (D124). Such a design names version 6 or older
    // (#10 kept 6; 7 came with #20); in one naming 7, or none (an AI's), it is not part of a design.
    if (path === 'rules.overhangLimitDeg' && savedBefore7(json)) continue;
    // A slant in cells is now the degrees that lean as far (#19), unless degrees were asked too.
    if (design.pattern && (path === 'pattern.slant.cells' || path === 'pattern.slant.toCells')
      && !finite(json.pattern?.slant?.[path.endsWith('toCells') ? 'toDegrees' : 'degrees'])) continue;
    // A key holding a dot only looks like a field's path: normaliseDesign reads nested keys.
    const field = keys.some((k) => k.includes('.')) ? null : fieldAt(path);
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
  try {
    return JSON.stringify(value);
  } catch {
    return 'something it cannot write out'; // nested past what JSON.stringify can walk
  }
}

/**
 * One correction in words: 'Asked Height 2000 mm, made 1000 mm: at most 1000 mm'.
 * An asset's names its id (W52): 'Asked Drawings, maps and images map:four-lobes {…}, made nothing: …'.
 * @param {Correction} c
 * @returns {string}
 */
export function correctionText(c) {
  const field = fieldAt(c.path);
  let label = NULLABLE_LABELS[c.path] ?? field?.label ?? c.path;
  if (c.path.startsWith('assets.')) label += ` ${c.path.slice(7)}`;
  return `Asked ${label} ${say(c.asked, field)}, made ${say(c.made, field)}: ${c.reason}`;
}
