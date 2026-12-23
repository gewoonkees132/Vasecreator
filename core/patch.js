// Applying a partial design (co-design, C79, C80): what an AI asks for is a
// piece of a design, and it is applied the way the person's own controls would
// apply it (Height scales the points, a new Pattern or Morph starts as the app
// starts it), then normalised, and every correction to what was asked is kept.

import { LIMITS, cloneDesign, isObject, normaliseDesign, setDepth, setHeight, setLayerHeight, setWidth } from './design.js';
import { normaliseDesignReport } from './corrections.js';
import { leafPaths, withUnit } from './fields.js';
import { newPattern } from './layer-pattern.js';
import { newMorph } from './morph.js';

/** @typedef {import('./corrections.js').Correction} Correction */
/** @typedef {{ heightMm?: number, widthMm?: number, depthMm?: number }} SizeAsk */

/** Keys deep a patch is merged; a value this deep replaces what is there whole. */
export const MAX_PATCH_DEPTH = 8;

/** Keys that could reach a prototype: no path and no patch goes through them. */
export const SKIPPED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// The parents that are null when off: one entry in a diff, as in the report.
const NULLABLE = ['pattern', 'form.morph'];
const SIZE_LIMITS = { heightMm: LIMITS.height, widthMm: LIMITS.width, depthMm: LIMITS.depth };
// A size is asked through change_design's `size` argument, so its corrections name that argument's keys.
const SIZE_PATHS = { heightMm: 'size.height_mm', widthMm: 'size.width_mm', depthMm: 'size.depth_mm' };
const NOT_REMOVABLE = 'cannot be removed (only pattern and form.morph can be null)';

/** A path's keys. An asset id may hold a dot, so what follows `assets.` is one key. */
export function keysOf(path) {
  return path.startsWith('assets.') ? ['assets', path.slice('assets.'.length)] : path.split('.');
}

/**
 * The value at a dotted path, else undefined.
 * @param {unknown} obj @param {string} path
 */
export function valueAt(obj, path) {
  let v = obj;
  for (const k of keysOf(path)) {
    if (v === null || typeof v !== 'object' || !Object.hasOwn(v, k)) return undefined;
    v = v[k];
  }
  return v;
}

/**
 * Sets the value at a dotted path, making the objects on the way; undefined
 * deletes (and makes nothing). Keys that could reach a prototype are refused.
 * @param {object} obj @param {string} path @param {unknown} value
 */
export function setAt(obj, path, value) {
  const keys = keysOf(path);
  if (keys.some((k) => SKIPPED_KEYS.has(k))) return;
  let v = obj;
  for (const k of keys.slice(0, -1)) {
    if (!isObject(v[k]) && !Array.isArray(v[k])) {
      if (value === undefined) return;
      v[k] = {};
    }
    v = v[k];
  }
  const last = keys[keys.length - 1];
  if (value === undefined) delete v[last];
  else v[last] = value;
}

// Whether `next` at `path` is a null that removes nothing: only a Pattern or a
// Morph is off when null. Anything else that is there stays, and says so in `kept`.
function keptFromNull(onto, next, path, kept) {
  if (next !== null || onto === undefined || NULLABLE.includes(path)) return false;
  kept.push({ path, asked: null, made: isObject(onto) ? 'as it was' : onto, reason: NOT_REMOVABLE });
  return true;
}

// `patch` laid over `base`, in place. Objects merge by key; arrays, null and
// anything below MAX_PATCH_DEPTH keys replace whole; the entries of assets
// replace whole, each under its own key.
function mergeInto(base, patch, depth, prefix, kept) {
  for (const k of Object.keys(patch)) {
    if (SKIPPED_KEYS.has(k)) continue;
    const next = patch[k];
    const onto = Object.hasOwn(base, k) ? base[k] : undefined;
    const path = prefix ? `${prefix}.${k}` : k;
    if (keptFromNull(onto, next, path, kept)) continue;
    const entries = depth === 1 && k === 'assets';
    if (isObject(next) && isObject(onto) && depth < MAX_PATCH_DEPTH) {
      if (entries) {
        for (const id of Object.keys(next)) {
          if (!SKIPPED_KEYS.has(id) && !keptFromNull(Object.hasOwn(onto, id) ? onto[id] : undefined, next[id], `assets.${id}`, kept)) onto[id] = next[id];
        }
      } else mergeInto(onto, next, depth + 1, path, kept);
    } else base[k] = next;
  }
}

// The app's own rules for what the patch asks (C79): the same functions the controls call.
function applyRules(ruled, partial) {
  const form = isObject(partial.form) ? partial.form : {};
  const asksKnots = isObject(form.profile) && Object.hasOwn(form.profile, 'knots');
  if (Number.isFinite(form.height) && !asksKnots) setHeight(ruled, form.height);
  if (Number.isFinite(partial.layers?.layerHeightMm)) setLayerHeight(ruled, partial.layers.layerHeightMm);
  if (isObject(partial.pattern) && ruled.pattern === null && typeof partial.pattern.drawing === 'string') {
    ruled.pattern = newPattern(ruled, partial.pattern.drawing);
  }
  const map = isObject(form.morph) ? form.morph.map : undefined;
  if (typeof map === 'string' && map !== ruled.form.morph?.map) ruled.form.morph = newMorph(map, ruled.form.morph);
}

// A correction belongs to the patch when it is at a leaf of it, under one, or at a parent of one
// (a pattern with no usable drawing is made null at `pattern`, though only `pattern.drawing` was asked).
function askedBy(path, leaves) {
  return leaves.some((leaf) => leaf === path || path.startsWith(`${leaf}.`) || leaf.startsWith(`${path}.`));
}

/**
 * A partial design laid over a design with the app's own rules.
 * @param {object} design a normalised design; not changed
 * @param {object} partial the parts of a design that change
 * @param {{ size?: SizeAsk }} [options] a size in mm, set as the Height, Width and Depth controls set it
 * @returns {{ design: object, corrections: Correction[] }} corrections are only for what was asked
 * @throws {TypeError} when partial is not a plain object
 */
export function applyPatch(design, partial, { size } = {}) {
  if (!isObject(partial)) throw new TypeError('changes must be an object in the shape of a design');
  const asked = cloneDesign(design);
  applyRules(asked, partial);
  const kept = [];
  mergeInto(asked, partial, 1, '', kept);
  // A new Pattern's range starts over the pot this change makes: its height, layers
  // and base may change in the same patch. An end the patch does not name is left
  // to normaliseDesign, which starts it on the pot as it now is.
  if (design.pattern === null && isObject(asked.pattern) && isObject(partial.pattern)) {
    for (const end of ['fromLayer', 'toLayer']) if (!Object.hasOwn(partial.pattern, end)) delete asked.pattern[end];
  }
  const report = normaliseDesignReport(asked);
  const leaves = leafPaths(partial);
  // A Morph or a Pattern this change did not name but took away (its map or drawing, sent again and
  // refused) is said too, so the AI knows it went (D116, review round 1; #52).
  const corrections = [...kept, ...report.corrections.filter((c) => askedBy(c.path, leaves) || NULLABLE.includes(c.path))];
  if (!size) return { design: report.design, corrections };

  const sized = cloneDesign(report.design);
  const setters = { heightMm: setHeight, widthMm: setWidth, depthMm: setDepth };
  for (const key of ['heightMm', 'widthMm', 'depthMm']) {
    const mm = size[key];
    if (!Number.isFinite(mm)) continue;
    const { min, max } = SIZE_LIMITS[key];
    setters[key](sized, mm);
    if (mm > max) corrections.push({ path: SIZE_PATHS[key], asked: mm, made: max, reason: `at most ${withUnit(max, 'mm')}` });
    else if (mm < min) corrections.push({ path: SIZE_PATHS[key], asked: mm, made: min, reason: `at least ${withUnit(min, 'mm')}` });
  }
  return { design: normaliseDesign(sized), corrections };
}

const sameValue = (a, b) => (Number.isFinite(a) && Number.isFinite(b) ? Math.abs(a - b) <= 1e-9 : JSON.stringify(a) === JSON.stringify(b));

/**
 * What differs between two designs, leaf by leaf (numbers within 1e-9). A
 * Pattern or Morph that is null on either side is one entry at its own path.
 * @param {object} before @param {object} after
 * @returns {{ path: string, was: unknown, made: unknown }[]}
 */
export function leafDiff(before, after) {
  const grouped = NULLABLE.filter((p) => valueAt(before, p) === null || valueAt(after, p) === null);
  const inGroup = (path) => grouped.some((p) => path.startsWith(`${p}.`));
  const paths = new Set([...leafPaths(before), ...leafPaths(after)].filter((p) => !inGroup(p)));
  for (const p of grouped) paths.add(p);
  const out = [];
  for (const path of paths) {
    const was = valueAt(before, path);
    const made = valueAt(after, path);
    if (!sameValue(was, made)) out.push({ path, was, made });
  }
  return out;
}
