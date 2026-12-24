// The parts and the words of a change (co-design, D90): from two designs, which
// parts (Shape, Pattern, ...) changed and a few short lines saying how, so a
// history step can say what an AI or a person did. Both compare leaf by leaf, so
// they also work on a design that was never normalised.

import { controlSize, isObject } from './design.js';
import { MORPH_MAPS } from './morph.js';
import { FIELDS, PARTS, fieldAt, formatNumber, leafPaths, partOf, same, withUnit } from './fields.js';

export const MAX_LINES = 3;

const KNOTS = 'form.profile.knots';
// The parents that are null when off: arriving or going is one line, whatever is inside.
const OPTIONAL = [
  { prefix: 'pattern', part: 'pattern', label: 'Pattern' },
  { prefix: 'form.morph', part: 'shape', label: 'Morph' },
];

const lies = (path, prefix) => path === prefix || path.startsWith(`${prefix}.`);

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
  if (!Number.isFinite(hb) || !Number.isFinite(ha) || hb === 0 || same(hb, ha) || !Array.isArray(kb) || !Array.isArray(ka) || kb.length !== ka.length) return false;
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
    if (!Number.isFinite(now)) return null; // gone on one side only: nothing to say about a number no longer there
    // A share the panel shows in % reads in % (W27): 0.3 is "30 %".
    const [scale, unit] = field.percent ? [100, '%'] : [1, field.unit];
    return Number.isFinite(was) ? `${label} ${formatNumber(was * scale)} → ${withUnit(now * scale, unit)}` : `${label} ${withUnit(now * scale, unit)}`;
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

  // The Pattern or the Morph arriving or going as a whole.
  const wholeLine = ({ prefix, label }) => {
    const now = valueAt(after, prefix);
    if (!now) return `${label} removed`;
    const name = prefix === 'pattern' ? nameOf(now.drawing) : morphName(now.map);
    return name ? `${label}: ${name}` : `${label} added`;
  };

  // A drawing or a map of your own. One that the Pattern or the Morph switches to in the same
  // change is new, not edited, and that line names it. An image has no line of its own.
  const assetLine = (id, was, now) => {
    const isPickedAt = (path) => id === valueAt(after, path) && id !== valueAt(before, path);
    if (id.startsWith('user:')) {
      // The Pattern's own drawing, gone with the Pattern (refused, #52), is said by "Pattern removed".
      const wentWithPattern = now === undefined && id === valueAt(before, 'pattern.drawing') && valueAt(after, 'pattern.drawing') === undefined;
      return wentWithPattern || isPickedAt('pattern.drawing') ? null : 'Pattern drawing edited';
    }
    if (id.startsWith('map:')) {
      // A map (D116) that is gone is told, with "Morph removed" if it was in use: it was refused, or
      // went with an undo or another design opened. Neither the app nor a null removes one.
      if (now === undefined) return 'Morph map removed';
      if (isPickedAt('form.morph.map')) return null;
      // Beside the map in use, or with no Morph at all, a new one is added, not edited.
      return was === undefined ? 'Morph map added' : 'Morph map edited';
    }
    return null;
  };

  const lineOf = ({ path, field, optional }) => {
    if (optional) return wholeLine(optional);
    const was = valueAt(before, path);
    const now = valueAt(after, path);
    if (lies(path, 'meta')) {
      // A new name says itself; a description, which can be long, only that it changed.
      const name = path === 'meta.name' && typeof now === 'string' && now.trim();
      return name ? `${field.label}: ${name}` : `${field.label} changed`;
    }
    if (field.type === 'assets') return assetLine(path.slice(7), was, now);
    if (field.type === 'points') return followsHeight(before, after) ? null : pointsLine(before, after);
    if (path === 'pattern.drawing') {
      const name = nameOf(now);
      return name ? `Pattern: ${name}` : 'Pattern changed';
    }
    if (path === 'form.morph.map') return `Morph: ${morphName(now)}`;
    const depth = path === 'form.plan.depthRatio' ? depthLine(before, after) : null;
    return depth ?? fieldLine(field, was, now);
  };

  // Each part says a line once, however many drawings or maps it is about.
  const byPart = new Map([...PARTS, null].map((p) => [p, new Set()]));
  for (const d of differences(before, after)) {
    const line = lineOf(d);
    if (line) byPart.get(d.part).add(line);
  }
  return [...byPart].filter(([, said]) => said.size).map(([part, said]) => {
    const all = [...said];
    const lines = all.length > MAX_LINES ? [...all.slice(0, MAX_LINES), `and ${all.length - MAX_LINES} more`] : all;
    return { part, lines };
  });
}
