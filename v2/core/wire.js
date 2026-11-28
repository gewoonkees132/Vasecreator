// The wire format of live co-design (slice 3, spec §7.8): a change travels as
// the fields it touched, never as the whole pot, so two hands on different
// fields both win and on the same field the last one wins (C51). The points
// are one field, and so is each drawing. Both ends normalise what arrives;
// neither trusts the other.

import { cloneDesign, normaliseDesign } from './design.js';
import { fieldAt } from './fields.js';
import { leafDiff, setAt } from './patch.js';

/**
 * One field of a change. Without a `value` key the leaf is removed.
 * @typedef {{ path: string, value?: unknown }} Field
 */

/** The version of what a browser, an AI's tools and a room say to each other (C67). Both ends check it on joining (C71). */
export const PROTOCOL_VERSION = 1;

/** The quiet time that ends a burst: a hand's changes within this long of each other are one step (C49, C91). */
export const QUIET_MS = 10_000;

/** A change holds at most this many fields: a whole design has about sixty. */
export const MAX_FIELDS = 400;

const PATH_MAX = 120;
/** No design lies deeper than five levels; a value past this is no part of one. */
export const MAX_VALUE_DEPTH = 16;
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// The parents that are null when off travel whole (leafDiff), and of meta only what a link keeps.
const WHOLE = new Set(['pattern', 'form.morph', 'meta.name', 'meta.description']);
const IMAGE = 'assets.img:';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// An uploaded image does not travel (C57), and meta's dates are each browser's own.
function travels(path) {
  if (path.startsWith(IMAGE)) return false;
  return !path.startsWith('meta.') || WHOLE.has(path);
}

/**
 * What differs between two designs, as fields, in leafDiff's order.
 * @param {object} before @param {object} after
 * @returns {Field[]}
 */
export function fieldsBetween(before, after) {
  return leafDiff(before, after)
    .filter(({ path }) => travels(path))
    .map(({ path, made }) => (made === undefined ? { path } : { path, value: made }));
}

// An asset id may hold a dot, so what follows `assets.` is one key (as core/patch.js reads it).
function keysOf(path) {
  return path.startsWith('assets.') ? ['assets', path.slice('assets.'.length)] : path.split('.');
}

// Whether a path names something a change may set: a field of a part, by its
// exact catalogue path (never a key inside the points), a drawing, a Pattern
// or Morph as a whole, or the name and the description.
function known(path) {
  if (WHOLE.has(path)) return true;
  if (path.startsWith('assets.')) return path.length > 'assets.'.length && !path.startsWith(IMAGE);
  const field = fieldAt(path);
  return Boolean(field) && field.path === path && field.part !== null;
}

/** Whether a value nests deeper than `max` levels. Iterative, so no nesting can exhaust the stack. */
export function deeperThan(value, max) {
  const todo = [[value, 1]];
  while (todo.length) {
    const [v, depth] = todo.pop();
    if (v === null || typeof v !== 'object') continue;
    if (depth > max) return true;
    for (const child of Object.values(v)) todo.push([child, depth + 1]);
  }
  return false;
}

/**
 * The fields of a change as they came off the wire, checked. One bad field
 * refuses the whole list: half a change is not a change anyone asked for.
 * @param {unknown} fields
 * @returns {Field[] | null} only `path` and `value` of each field; null for anything else
 */
export function cleanFields(fields) {
  if (!Array.isArray(fields) || fields.length > MAX_FIELDS) return null;
  const out = [];
  for (const field of fields) {
    if (!isObject(field) || typeof field.path !== 'string' || field.path.length > PATH_MAX) return null;
    const { path } = field;
    if (keysOf(path).some((k) => BAD_KEYS.has(k)) || !known(path)) return null;
    if (!Object.hasOwn(field, 'value') || field.value === undefined) out.push({ path });
    else if (deeperThan(field.value, MAX_VALUE_DEPTH)) return null;
    else out.push({ path, value: field.value });
  }
  return out;
}

/**
 * A design with fields laid over it, normalised.
 * @param {object} design a normalised design; not changed
 * @param {Field[]} fields
 * @returns {object}
 * @throws what normaliseDesign throws for something that is no design
 */
export function applyFields(design, fields) {
  const out = cloneDesign(design);
  for (const field of fields) {
    setAt(out, field.path, Object.hasOwn(field, 'value') ? structuredClone(field.value) : undefined);
  }
  return normaliseDesign(out);
}
