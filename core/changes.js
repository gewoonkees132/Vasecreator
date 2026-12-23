// The parts and the words of a change (co-design, D90): from two designs, which
// parts (Shape, Pattern, ...) changed and a few short lines saying how, so a
// history step can say what an AI or a person did. Both compare leaf by leaf, so
// they also work on a design that was never normalised.

import { controlSize } from './design.js';
import { MORPH_MAPS } from './morph.js';
import { FIELDS, PARTS, fieldAt, formatNumber, leafPaths, partOf, withUnit } from './fields.js';

export const MAX_LINES = 3;

const KNOTS = 'form.profile.knots';
// The parents that are null when off: arriving or going is one line, whatever is inside.
const OPTIONAL = [
  { prefix: 'pattern', part: 'pattern', label: 'Pattern' },
  { prefix: 'form.morph', part: 'shape', label: 'Morph' },
];

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const lies = (path, prefix) => path === prefix || path.startsWith(`${prefix}.`);

// Equal, with numbers within 1e-9: the clamps and the rescaling of the points do arithmetic.
function same(a, b) {
  if (a === b || (finite(a) && finite(b) && Math.abs(a - b) <= 1e-9)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
}

// An asset id may hold a dot, so assets are read by key rather than by splitting the path.
const valueAt = (design, path) => (path.startsWith('assets.')
  ? design?.assets?.[path.slice(7)]
  : path.split('.').reduce((o, k) => (isObject(o) ? o[k] : undefined), design));

/** What differs, one entry per leaf (or per optional parent arriving or going), in catalogue order. */
function differences(before, after) {
  const toggled = OPTIONAL.filter((o) => isObject(valueAt(before, o.prefix)) !== isObject(valueAt(after, o.prefix)));
  const out = [];
  for (const path of new Set([...leafPaths(before), ...leafPaths(after)])) {
    const field = fieldAt(path);
    const part = partOf(path); // an asset's part comes from its id, not from the field
    // The design's own name and description belong to no part, and are said all the same (#53).
    if (!field || !(part || lies(path, 'meta')) || toggled.some((o) => lies(path, o.prefix))) continue;
    if (!same(valueAt(before, path), valueAt(after, path))) {
      out.push({ path, field, part, order: FIELDS.indexOf(field) });
    }
  }
  for (const o of toggled) {
    out.push({ path: o.prefix, optional: o, part: o.part, order: FIELDS.findIndex((f) => lies(f.path, o.prefix)) });
  }
  return out.sort((a, b) => a.order - b.order);
}

/**
 * The parts a change touched, in the journey's order; [] when only meta differs.
 * @param {object} before
 * @param {object} after
 * @returns {import('./fields.js').Part[]}
 */
export function changedParts(before, after) {
  const parts = new Set(differences(before, after).map((d) => d.part));
  return PARTS.filter((p) => parts.has(p));
}

// Every point moved up in step with the height says nothing the height line does not.
function followsHeight(before, after) {
  const hb = valueAt(before, 'form.height');
  const ha = valueAt(after, 'form.height');
  const kb = valueAt(before, KNOTS);
  const ka = valueAt(after, KNOTS);
  if (!finite(hb) || !finite(ha) || hb === 0 || same(hb, ha) || !Array.isArray(kb) || !Array.isArray(ka) || kb.length !== ka.length) return false;
  const ratio = ha / hb;
  return kb.every((k, i) => Math.abs(k?.r - ka[i]?.r) <= 1e-6 && Math.abs(k?.z * ratio - ka[i]?.z) <= 1e-6);
}

function pointsLine(before, after) {
  const kb = valueAt(before, KNOTS);
  const ka = valueAt(after, KNOTS);
  if (!Array.isArray(kb) || !Array.isArray(ka)) return 'Points changed';
  if (ka.length === kb.length + 1) return 'Point added';
  if (ka.length === kb.length - 1) return 'Point removed';
  if (ka.length === kb.length && kb.filter((k, i) => !same(k, ka[i])).length === 1) return 'Point moved';
  return 'Points changed';
}

function fieldLine(field, was, now) {
  const { label, type } = field;
  if (type === 'boolean') return `${label} ${now ? 'on' : 'off'}`;
  if (type === 'option') {
    const show = (v) => field.optionLabels?.[v] ?? v;
    return was === undefined ? `${label} ${show(now)}` : `${label} ${show(was)} → ${show(now)}`;
  }
  if (type === 'number' || type === 'integer') {
    if (!finite(now)) return null; // gone on one side only: nothing to say about a number no longer there
    // A share the panel shows in % reads in % (W27): 0.3 is "30 %".
    const [scale, unit] = field.percent ? [100, '%'] : [1, field.unit];
    return finite(was) ? `${label} ${formatNumber(was * scale)} → ${withUnit(now * scale, unit)}` : `${label} ${withUnit(now * scale, unit)}`;
  }
  return null;
}

// Shape's Depth in mm, to a tenth as its field shows it (W28): the design keeps a share of the width.
// A design never normalised may have no outline to measure: then the share, as it is.
function depthLine(before, after) {
  try {
    const mm = (d) => Math.round(controlSize(d).depthMm * 10) / 10;
    return `Depth ${formatNumber(mm(before))} → ${withUnit(mm(after), 'mm')}`;
  } catch {
    return null;
  }
}

/**
 * The lines of a change, by part in the journey's order, in catalogue order within a part;
 * then the design's own name and description, under part null (#53).
 * @param {object} before
 * @param {object} after
 * @param {{ drawingName?: (id: string) => string | null }} [names] for library drawings
 * @returns {{ part: import('./fields.js').Part | null, lines: string[] }[]}
 */
export function describeChange(before, after, { drawingName } = {}) {
  const nameOf = (id) => (typeof id === 'string' ? valueAt(after, `assets.${id}`)?.name ?? drawingName?.(id) ?? null : null);
  // A morph map is named by the app's own list first, then as a drawing, and at worst by its id.
  const morphName = (id) => MORPH_MAPS.find((m) => m.id === id)?.name ?? nameOf(id) ?? id;
  const byPart = new Map([...PARTS, null].map((p) => [p, []]));
  const say = (d, line) => line && byPart.get(d.part).push(line);

  // A drawing that arrives with the pattern is new, not edited; so is a map that arrives with the Morph.
  const drawingBefore = valueAt(before, 'pattern.drawing');
  const drawingAfter = valueAt(after, 'pattern.drawing');
  const mapBefore = valueAt(before, 'form.morph.map');
  const mapAfter = valueAt(after, 'form.morph.map');
  let edited = false;
  let mapEdited = false;
  let mapAdded = false;
  let mapRemoved = false;

  for (const d of differences(before, after)) {
    const { path, field } = d;
    if (lies(path, 'meta')) {
      // A new name says itself; a description, which can be long, only that it changed.
      const name = path === 'meta.name' && valueAt(after, path);
      say(d, typeof name === 'string' && name.trim() ? `${field.label}: ${name.trim()}` : `${field.label} changed`);
    } else if (d.optional) {
      const { prefix, label } = d.optional;
      const now = valueAt(after, prefix);
      const name = now && (prefix === 'pattern' ? nameOf(now.drawing) : morphName(now.map));
      say(d, !now ? `${label} removed` : name ? `${label}: ${name}` : `${label} added`);
    } else if (field.type === 'assets') {
      const id = path.slice(7);
      // The Pattern's own drawing, gone with the Pattern (refused, #52), is said by "Pattern removed".
      const wentWithPattern = id === drawingBefore && drawingAfter === undefined && valueAt(after, path) === undefined;
      if (id.startsWith('user:') && !edited && !wentWithPattern && !(id === drawingAfter && drawingBefore !== drawingAfter)) {
        edited = true;
        say(d, 'Pattern drawing edited');
      }
      // A map of your own (D116): its levels changed, under the Morph or beside it. One that is
      // gone is told, with "Morph removed" if it was in use. A map goes when it is refused, or
      // with an undo or another design opened; neither the app nor a null removes one. One kept
      // beside the Morph and refused went without a word before review round 2.
      // One that came in beside the one picked, or with no Morph at all, is added, not edited (the audit of 2026-12-04).
      if (id.startsWith('map:') && !(id === mapAfter && mapBefore !== mapAfter) && after.assets?.[id] !== undefined) {
        const added = before.assets?.[id] === undefined;
        if (added ? !mapAdded : !mapEdited) {
          if (added) mapAdded = true;
          else mapEdited = true;
          say(d, added ? 'Morph map added' : 'Morph map edited');
        }
      }
      if (id.startsWith('map:') && !mapRemoved && before.assets?.[id] !== undefined && after.assets?.[id] === undefined) {
        mapRemoved = true;
        say(d, 'Morph map removed');
      }
    } else if (field.type === 'points') {
      if (!followsHeight(before, after)) say(d, pointsLine(before, after));
    } else if (path === 'pattern.drawing') {
      const name = nameOf(drawingAfter);
      say(d, name ? `Pattern: ${name}` : 'Pattern changed');
    } else if (path === 'form.morph.map') {
      say(d, `Morph: ${morphName(valueAt(after, path))}`);
    } else if (path === 'form.plan.depthRatio') {
      say(d, depthLine(before, after) ?? fieldLine(field, valueAt(before, path), valueAt(after, path)));
    } else {
      say(d, fieldLine(field, valueAt(before, path), valueAt(after, path)));
    }
  }

  return [...byPart.keys()].filter((p) => byPart.get(p).length).map((part) => {
    const all = byPart.get(part);
    const lines = all.length > MAX_LINES ? [...all.slice(0, MAX_LINES), `and ${all.length - MAX_LINES} more`] : all;
    return { part, lines };
  });
}
