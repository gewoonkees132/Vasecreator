// The warning rules (pattern studio D44): the thresholds the design checks
// use (design.rules), set in the warnings card right under their warning
// (ui/chips.js). No DOM here, so the card's layout can be tested.

import { LIMITS, leanLimitDeg } from '../core/design.js';

/**
 * One rule per check that has a threshold, in the order the design checks
 * list their warnings (core/checks.js). A field shows its rule the way people
 * read it: the ratios of a bead width as a percentage (`scale` 100).
 * `ok` is what the rule's line says while its check passes. A field's `info`
 * is a line of text, or a function of the design for a line that follows it
 * (the angle the rest share gives, #10).
 *
 * Bead support's finding is a warning since D115 (a note before, #11): its
 * line reads "Pattern bridges too far at …" where beads hang free for more than three
 * bead widths along the path, and it counts in the chip.
 */
export const RULES = Object.freeze([
  {
    id: 'overhang', warning: 'overhang', name: 'Overhang',
    ok: 'Nothing leans past the limit',
    fields: [{
      key: 'restShare', label: 'Bead resting', unit: '%', scale: 100, decimals: 0,
      info: (design) => `How much of a bead must lie on the one below · leans up to ${Math.round(leanLimitDeg(design))}°`,
    }],
  },
  {
    id: 'support', warning: 'support', name: 'Bead support',
    ok: 'No bridge longer than three bead widths',
    fields: [{ key: 'supportRatio', label: 'Hangs free from', unit: '%', scale: 100, decimals: 0, info: 'A bead of the Pattern this far off the one below, of a bead width, hangs free; hanging free for more than three bead widths along the path warns' }],
  },
  {
    id: 'fineness', warning: 'finePattern', name: 'Fineness',
    ok: 'No curve too tight for the bead',
    fields: [{ key: 'curveRatio', label: 'Tightest curve', unit: '%', scale: 100, decimals: 0, info: 'The radius of the tightest curve the wall may have, of a bead width' }],
  },
]);

const round = (v, decimals) => {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
};

/** The rule whose check gives this warning id, or undefined. */
export function ruleFor(warningId) {
  return RULES.find((r) => r.warning === warningId);
}

/** A field's { min, max, step } as shown (LIMITS times its scale). */
export function ruleLimits(field) {
  const l = LIMITS[field.key];
  return { min: round(l.min * field.scale, 6), max: round(l.max * field.scale, 6), step: round(l.step * field.scale, 6) };
}

/** A field's line of help for this design. */
export function ruleInfo(design, field) {
  return typeof field.info === 'function' ? field.info(design) : field.info;
}

/** The findings that count as warnings: everything listed but the notes (severity 'info'). */
export function counted(warnings) {
  return warnings.filter((w) => w.severity !== 'info');
}

/** A rule's value as its field shows it. */
export function shownRule(design, field) {
  return round(design.rules[field.key] * field.scale, field.decimals);
}

/**
 * Writes a shown value back into a design draft: unscaled, held in LIMITS,
 * whole for a whole-number rule (layers per bump).
 */
export function setRule(draft, field, shown) {
  const l = LIMITS[field.key];
  let v = round(shown / field.scale, 6);
  if (Number.isInteger(l.step) && Number.isInteger(l.min)) v = Math.round(v);
  draft.rules[field.key] = Math.min(Math.max(v, l.min), l.max);
}

/**
 * Where everything goes in the warnings card.
 *
 * A rule sits under its warning in the list while the warning shows, and
 * in the Rules group at the foot of the card while it doesn't. A rule being
 * edited is `pinned` where it was, so it never moves under a finger or a
 * pointer: a warning the edit fixes stays in the list as a passing line, and
 * one it brings up shows in the Rules group, on the rule's own line.
 * The list holds the rules first, in their order, then the other warnings.
 * @param {{ id: string }[]} warnings the listed warnings, in order
 * @param {Map<string, 'list' | 'rest'>} [pinned] rule id → where it stays
 * @returns {{ list: { rule?: object, warning: object | null }[], rest: { rule: object, warning: object | null }[] }}
 */
export function cardLayout(warnings, pinned = new Map()) {
  const list = [];
  const rest = [];
  for (const rule of RULES) {
    const warning = warnings.find((w) => w.id === rule.warning) || null;
    const where = pinned.get(rule.id) ?? (warning ? 'list' : 'rest');
    (where === 'list' ? list : rest).push({ rule, warning });
  }
  for (const warning of warnings) {
    if (!ruleFor(warning.id)) list.push({ warning });
  }
  return { list, rest };
}
