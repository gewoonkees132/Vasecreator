// A room's rules (co-design slices 2 and 3): one pot, the steps the hands made
// on it, and what each hand has seen. Everything here is a pure function of the
// state, the op and the clock, so it runs under node --test; the Durable Object
// only loads the state, calls runOp and stores what comes back. runOp never
// changes the state it is given, so an op that throws leaves the stored room as
// it was. Every op also says what happened as events, which the room object
// passes on to the browsers that have the pot open.

import { cloneDesign, compactDesign, controlSize, normaliseDesign, setHeight, setLayerHeight } from '../core/design.js';
import { correctionText, normaliseDesignReport } from '../core/corrections.js';
import { changedParts, describeChange } from '../core/changes.js';
import { computePreview } from '../core/engine.js';
import { PARTS, PART_NAMES, fieldAt, partOf } from '../core/fields.js';
import { findDrawing } from '../core/layer-pattern.js';
import { applyPatch, leafDiff, setAt, valueAt } from '../core/patch.js';
import { potNumbers } from '../core/numbers.js';
import { PICTURE_KINDS, drawingView, lookOf, potView, wallView } from '../core/picture.js';
import { PROTOCOL_VERSION, QUIET_MS, applyFields, cleanFields, fieldsBetween } from '../core/wire.js';

/** @typedef {import('../core/fields.js').Part} Part */
/** @typedef {import('../core/corrections.js').Correction} Correction */
/** @typedef {{ kind: 'ai' | 'person' | 'guest', name?: string }} By */
/** The ends of a Pattern's range that are still the step's, null for one another hand moved. @typedef {{ fromLayer: number | null, toLayer: number | null }} Ends */
/**
 * @typedef {{ id: number, hand: string, by: By, kind: 'start' | 'burst' | 'undo', summary: string,
 *   firstSeq: number, lastSeq: number, startedAt: number, lastAt: number, open: boolean, undone: boolean,
 *   undoneParts?: Part[], refit?: Ends | null, putBack?: Ends | null, parts: Part[], lines: { part: Part | null, lines: string[] }[], corrections: KeptCorrection[],
 *   before?: object, after?: object }} Step
 */
/**
 * A correction as a step keeps it: bounded, since what was asked can be as big as a request.
 * @typedef {{ path: string, reason: string, text: string }} KeptCorrection
 */
/**
 * @typedef {{ layout: 1, created: number, touched: number, seq: number, design: object,
 *   hands: Record<string, { by: By, seen: number }>, steps: Step[], recent: number[], ai?: true }} RoomState
 */
/** @typedef {'start' | 'join' | 'get' | 'change' | 'picture' | 'undo' | 'set' | 'undoStep'} Op */
/** @typedef {{ now: number, library: { layerPatterns: object[] }, browsers?: number }} Env */
/**
 * A step as the browsers hear of it once it is closed. `after` only comes with a missed step.
 * @typedef {{ id: number, hand: string, by: By, kind: Step['kind'], summary: string, parts: Part[],
 *   lines: { part: Part | null, lines: string[] }[], corrections: { path: string, text: string }[], after?: object }} Closed
 */
/**
 * What an op did, for the browsers in the room.
 * @typedef {{ t: 'change', seq: number, hand: string, step: { id: number, by: By, kind: Step['kind'], summary: string, open: boolean },
 *     fields: import('../core/wire.js').Field[], corrections: string[] }
 *   | { t: 'closed', step: Closed } | { t: 'ai' }} RoomEvent
 */

// Kept in core/wire.js, where the app can read them too.
export { PROTOCOL_VERSION, QUIET_MS };
export const ROOM_LAYOUT = 1;
export const MAX_STEPS = 200;
export const KEEP_DESIGNS = 20;
export const ROOM_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_CHANGES_PER_MINUTE = 30;
/** A step keeps the newest this many corrections. */
export const MAX_STEP_CORRECTIONS = 20;
/** A room remembers this many hands. */
export const MAX_HANDS = 64;
// A SQLite-backed object stores at most 8 MB per key and value together
// (Cloudflare's Durable Objects limits page, changed 2026-11-13, read
// 2026-11-29: "Key and value combined cannot exceed 8 MB"; the page does not
// say how the value is measured). Taken as 8,000,000 bytes of V8's
// serialisation, not of JSON: a string with one character above U+00FF takes
// two bytes a character, and a short number like 0.5 takes nine bytes where
// JSON takes four with its comma, 2.25 bytes a character, the worst shape
// measured (test/server-room.test.js). So the JSON may be at most 3 MiB
// characters: at most 7.1 MB serialised.
/** Cloudflare's limit on one stored key and value, in bytes. */
export const STORED_VALUE_BYTES = 8_000_000;
/** The room object does not store a state whose JSON is longer than this: the last net. */
export const MAX_STATE_CHARS = 3 * 1024 * 1024;
/** trim keeps a room's JSON at most this long, well inside MAX_STATE_CHARS. */
export const STATE_BUDGET_CHARS = 2 * 1024 * 1024;

const MINUTE_MS = 60_000;
const CORRECTION_TEXT_MAX = 200;
const PATH_MAX = 120;
const DESCRIPTION_MAX = 500;
// normaliseDesign cuts a name to 80 after trimming; this only keeps a huge one from being copied first.
const NAME_KEPT = 1000;
const SUMMARY_MAX = 80;
const NAME_MAX = 40;
const HAND_MAX = 120;
const BY_KINDS = ['ai', 'person', 'guest'];
// The pictures a room draws (core/picture.js), and `pot`, which is a
// browser's own when one has the pot open (the room object asks one first).
const PICTURES = ['pot', ...PICTURE_KINDS];
// What stands in for a browser's picture when it has none to give.
const POT_STAND_IN = 'three-quarter';
const POT_NOTE = 'No browser has this pot open, so this is the three-quarter view Vasecreator draws itself.';
const POT_NOTE_OPEN = 'The 3D picture could not be made just now, so this is the three-quarter view Vasecreator draws itself.';
const NO_PATTERN_NOTE = 'This pot has no Pattern yet.';
// What goes back through its control's own function when the Pattern stays, so it keeps its place (C45, #44).
const REFITS = new Map([['form.height', setHeight], ['layers.layerHeightMm', setLayerHeight]]);
const RANGE_ENDS = ['fromLayer', 'toLayer'];
const RANGE_PATHS = ['pattern', 'pattern.fromLayer', 'pattern.toLayer'];
// The parents that are null when off have no field of their own in the catalogue.
const PARENT_LABELS = { pattern: 'Pattern', 'form.morph': 'Morph' };

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

// Equal, with numbers within 1e-9, as leafDiff compares: the clamps do arithmetic.
function same(a, b) {
  if (a === b || (finite(a) && finite(b) && Math.abs(a - b) <= 1e-9)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
}

/**
 * Words an AI sends, as one plain line: line breaks become spaces, control and
 * direction characters go, and a long text is cut with '…' to `max` characters.
 * @param {unknown} text @param {number} max
 * @returns {string} '' for anything but a string
 */
export function cleanText(text, max) {
  if (typeof text !== 'string') return '';
  const line = text
    .replace(/\s+/gu, ' ')
    .replace(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '')
    .replace(/ {2,}/g, ' ')
    .trim();
  // By code point, so a cut never leaves half of an emoji.
  const chars = Array.from(line);
  return chars.length > max ? `${chars.slice(0, max - 1).join('').trimEnd()}\u2026` : line;
}

/**
 * Whether a room has outlived its last change (C53).
 * @param {RoomState} state @param {number} now
 */
export function expired(state, now) {
  return now >= state.touched + ROOM_LIFETIME_MS;
}

// What a room takes from a design or a partial that comes in, before anything reads it.
// An uploaded image does not travel (C57): its asset and any pixels a design
// file embeds are left out, so neither the design nor a correction ever holds
// the person's picture. Of meta only what a link keeps stays (core/link.js):
// the name and a description cut to a line, so the copies a room keeps stay small.
function incoming(json) {
  if (!isObject(json)) return json;
  const out = { ...json };
  delete out.images;
  if (isObject(json.meta)) {
    out.meta = {};
    if (typeof json.meta.name === 'string') out.meta.name = json.meta.name.slice(0, NAME_KEPT);
    if (typeof json.meta.description === 'string') out.meta.description = cleanText(json.meta.description, DESCRIPTION_MAX);
  }
  if (isObject(json.assets)) {
    out.assets = {};
    for (const [id, entry] of Object.entries(json.assets)) {
      if (!id.startsWith('img:') && !(isObject(entry) && entry.kind === 'image')) out.assets[id] = entry;
    }
  }
  return out;
}

// A by without a name keeps the name the hand already has: a name is given once.
function byOf(given, was) {
  if (!isObject(given) || !BY_KINDS.includes(given.kind)) return was ?? { kind: 'guest' };
  const name = cleanText(given.name, NAME_MAX) || was?.name;
  return name ? { kind: given.kind, name } : { kind: given.kind };
}

// A new hand past MAX_HANDS pushes out the one that looked longest ago, unless
// it is mid-burst: its burst still has to find its owner.
function makeRoom(s) {
  const ids = Object.keys(s.hands);
  if (ids.length < MAX_HANDS) return;
  const busy = new Set(s.steps.filter((step) => step.open).map((step) => step.hand));
  const free = ids.filter((id) => !busy.has(id));
  const pool = free.length ? free : ids;
  const oldest = pool.reduce((a, b) => (s.hands[b].seen < s.hands[a].seen ? b : a));
  delete s.hands[oldest];
}

// Whether an AI has been in the room. The flag outlives the hand, which a full room may push out.
const knowsAi = (s) => s.ai === true || Object.values(s.hands).some((h) => h.by.kind === 'ai');

// The hand on the clone: known hands keep what they have seen, a new one has seen the room as it is.
// Own keys only, so a hand named `constructor` is a hand like any other. The room's first AI is an event.
function register(s, args, events) {
  const was = Object.hasOwn(s.hands, args.hand) ? s.hands[args.hand] : undefined;
  const by = byOf(args.by, was?.by);
  const changed = !was || !same(was.by, by);
  if (!was) makeRoom(s);
  if (by.kind === 'ai' && !knowsAi(s)) {
    s.ai = true;
    events.push({ t: 'ai' });
  }
  s.hands[args.hand] = { by, seen: was ? was.seen : s.seq };
  return { hand: s.hands[args.hand], changed };
}

// What a step keeps of a correction: its words, cut to a line, never the value as asked.
function keepCorrections(list) {
  return list.slice(-MAX_STEP_CORRECTIONS).map((c) => ({
    path: cleanText(c.path, PATH_MAX),
    reason: cleanText(c.reason, CORRECTION_TEXT_MAX),
    text: cleanText(correctionText(c), CORRECTION_TEXT_MAX),
  }));
}

const namesFor = (env) => ({
  drawingName: (id) => env.library?.layerPatterns?.find?.((p) => p.id === id)?.name ?? null,
});

// What every answer with a pot carries.
function pot(s, env) {
  const preview = computePreview(s.design, { library: env.library });
  return {
    design: structuredClone(compactDesign(s.design)),
    size: { ...preview.size },
    controls: controlSize(s.design),
    // Warnings are to fix; notes (severity 'info') are to know. Bead support was a note until D115.
    warnings: preview.warnings.filter((w) => w.severity !== 'ok' && w.severity !== 'info').map(({ id, severity, message }) => ({ id, severity, message })),
    notes: preview.warnings.filter((w) => w.severity === 'info').map(({ id, message }) => ({ id, message })),
    // The pot's own limits and grid (#8, #9), so an AI draws to size and stays inside them.
    numbers: potNumbers(s.design, env.library, preview),
    seq: s.seq,
    protocol: PROTOCOL_VERSION,
  };
}

function newStep(s, fields) {
  const step = { id: (s.steps.at(-1)?.id ?? 0) + 1, open: false, undone: false, corrections: [], ...fields };
  s.steps.push(step);
  return step;
}

const forget = (step) => {
  delete step.before;
  delete step.after;
};

// At most MAX_STEPS steps, the start step always among them. Only the newest
// KEEP_DESIGNS bursts keep their designs (what an undo needs, and what a
// browser that was away needs to catch up), and the newest KEEP_DESIGNS undo
// steps beside them, counted apart so an undo never pushes out the burst the
// next undo wants. Fewer when the designs are large: the oldest let theirs go
// until the room fits STATE_BUDGET_CHARS. The newest burst keeps its own, so
// the change just made can be undone. Each hand's newest burst that can still
// be undone keeps its designs even when it is older than the newest
// KEEP_DESIGNS (final review M1), so twenty steps by the person do not put the
// AI's last work out of undo_my_work's reach; over the budget it goes oldest
// first, as every other step does.
function trim(s) {
  if (s.steps.length > MAX_STEPS) s.steps.splice(1, s.steps.length - MAX_STEPS);
  const lastOfHand = new Map();
  for (const step of s.steps) if (step.kind === 'burst' && step.before && step.after && !step.undone) lastOfHand.set(step.hand, step);
  const undoable = new Set(lastOfHand.values());
  const holding = s.steps.filter((step) => step.before || step.after);
  const bursts = holding.filter((step) => step.kind === 'burst');
  const others = holding.filter((step) => step.kind !== 'burst');
  for (const list of [bursts, others]) {
    for (const step of list.slice(0, Math.max(0, list.length - KEEP_DESIGNS))) if (!undoable.has(step)) forget(step);
  }
  let chars = JSON.stringify(s).length;
  const newest = bursts.at(-1);
  for (const step of holding.filter((x) => x.before || x.after)) {
    if (chars <= STATE_BUDGET_CHARS) break;
    if (step === newest) continue;
    chars -= JSON.stringify({ before: step.before, after: step.after }).length - 1;   // less the braces, plus a comma
    forget(step);
  }
}

// A step as the browsers hear of it. `after` is the pot after the step, for a browser that missed it.
function closedOf(step, withAfter = false) {
  const out = {
    id: step.id, hand: step.hand, by: { ...step.by }, kind: step.kind, summary: step.summary, parts: [...step.parts],
    lines: structuredClone(step.lines), corrections: step.corrections.map(({ path, text }) => ({ path, text })),
  };
  if (withAfter && step.after) out.after = structuredClone(compactDesign(step.after));
  return out;
}

// Only the AI's work comes with an undo (spec §7.7), so only its steps keep the pot they started from.
function closeStep(step, events) {
  step.open = false;
  if (step.by.kind !== 'ai') delete step.before;
  events.push({ t: 'closed', step: closedOf(step) });
}

const closeOpen = (s, except, events) => {
  for (const step of s.steps) if (step.open && step !== except) closeStep(step, events);
};

// One change to the pot, as every browser in the room hears it.
function changeEvent(s, step, hand, before, open, corrections = []) {
  return {
    t: 'change', seq: s.seq, hand,
    step: { id: step.id, by: { ...step.by }, kind: step.kind, summary: step.summary, open },
    fields: fieldsBetween(before, s.design),
    corrections: corrections.map((c) => c.text),
  };
}

// Who is here, for a browser: whether an AI has been, who made the newest step, and the AI's open one.
function presence(s) {
  const working = s.steps.find((step) => step.open && step.by.kind === 'ai');
  return {
    ai: knowsAi(s),
    last: { ...(s.steps.at(-1)?.by ?? { kind: 'guest' }) },
    working: working ? { id: working.id, by: { ...working.by }, summary: working.summary } : null,
  };
}

// The hand's burst that a change now would add to: the newest step, still open, not quiet too long.
function openBurst(s, hand, now) {
  const last = s.steps.at(-1);
  const live = last && last.kind === 'burst' && last.hand === hand && last.open && !last.undone
    && now - last.lastAt <= QUIET_MS && last.before && last.after;
  return live ? last : null;
}

function sinceFor(s, hand, seen, now) {
  return s.steps.filter((step) => step.hand !== hand && step.lastSeq > seen).map((step) => ({
    by: { ...step.by },
    summary: step.summary,
    parts: [...step.parts],
    lines: structuredClone(step.lines),
    corrections: step.corrections.map((c) => c.text),
    agoSeconds: Math.max(0, Math.round((now - step.lastAt) / 1000)),
  }));
}

function start(args, env) {
  const { design, corrections } = normaliseDesignReport(incoming(args.json));
  const now = env.now;
  /** @type {RoomState} */
  const s = { layout: ROOM_LAYOUT, created: now, touched: now, seq: 1, design, hands: {}, steps: [], recent: [] };
  const events = [];
  const { hand } = register(s, args, events);
  newStep(s, {
    hand: args.hand, by: { ...hand.by }, kind: 'start', summary: cleanText(args.label, SUMMARY_MAX) || 'Started',
    firstSeq: s.seq, lastSeq: s.seq, startedAt: now, lastAt: now, parts: [], lines: [], corrections: keepCorrections(corrections),
  });
  return { state: s, answer: { ...pot(s, env), corrections }, events };
}

// The closed steps other hands made after `seen`, oldest first, for a browser that was away (C93).
function missedFor(s, hand, seen) {
  if (!Number.isInteger(seen)) return [];
  return s.steps
    .filter((step) => !step.open && step.kind !== 'start' && step.hand !== hand && step.lastSeq > seen)
    .map((step) => closedOf(step, true));
}

function join(state, args, env) {
  const s = structuredClone(state);
  const events = [];
  const { hand, changed } = register(s, args, events);
  const moved = hand.seen !== s.seq;
  hand.seen = s.seq;
  const out = changed || moved ? { ...s, touched: env.now } : state;
  return { state: out, answer: { ...pot(out, env), since: [], ...presence(out), missed: missedFor(out, args.hand, args.seen) }, events };
}

function get(state, args, env) {
  const s = structuredClone(state);
  const events = [];
  const { hand, changed } = register(s, args, events);
  const since = sinceFor(s, args.hand, hand.seen, env.now);
  const moved = hand.seen !== s.seq;
  hand.seen = s.seq;
  const out = changed || moved ? { ...s, touched: env.now } : state;
  return { state: out, answer: { ...pot(out, env), since, ...presence(out), openInBrowser: (env.browsers ?? 0) > 0 }, events };
}

function change(state, args, env) {
  const s = structuredClone(state);
  const events = [];
  const { hand, changed } = register(s, args, events);
  const before = s.design;
  const { design, corrections } = applyPatch(before, incoming(args.partial), { size: isObject(args.size) ? args.size : undefined });
  const names = namesFor(env);
  const now = env.now;
  const summary = cleanText(args.summary, SUMMARY_MAX);
  let burst = openBurst(s, args.hand, now);

  if (leafDiff(before, design).length === 0) {
    // Nothing changed: no step and no count, but the name still updates and `done` still ends the hand's burst.
    const ends = burst && args.done === true;
    if (ends) {
      if (summary) burst.summary = summary;
      closeStep(burst, events);
    }
    const out = changed || ends ? { ...s, touched: now } : state;
    return { state: out, answer: { ...pot(out, env), applied: [], corrections, burst: { open: Boolean(burst) && !ends } }, events };
  }

  const recent = s.recent.filter((t) => now - t < MINUTE_MS);
  if (recent.length >= MAX_CHANGES_PER_MINUTE) return { state, answer: { error: 'too-fast' }, events: [] };
  s.recent = [...recent, now];

  s.seq += 1;
  // Another hand's step, or this hand's earlier quiet one, ends here (C70).
  closeOpen(s, burst, events);
  const kept = keepCorrections(corrections);
  if (burst) {
    Object.assign(burst, { by: { ...hand.by }, lastSeq: s.seq, lastAt: now, after: design });
    if (summary) burst.summary = summary;
    burst.corrections = [...burst.corrections, ...kept].slice(-MAX_STEP_CORRECTIONS);
  } else {
    burst = newStep(s, {
      hand: args.hand, by: { ...hand.by }, kind: 'burst', summary, firstSeq: s.seq, lastSeq: s.seq,
      startedAt: now, lastAt: now, open: true, corrections: kept, before, after: design,
    });
  }
  burst.parts = changedParts(burst.before, burst.after);
  burst.lines = describeChange(burst.before, burst.after, names);
  s.design = design;
  s.touched = now;
  const ends = args.done === true;
  events.push(changeEvent(s, burst, args.hand, before, !ends, kept));
  if (ends) closeStep(burst, events);
  trim(s);
  return {
    state: s,
    answer: { ...pot(s, env), applied: describeChange(before, design, names), corrections, burst: { open: burst.open } },
    events,
  };
}

// What a room takes of a person's fields: an image never travels (C57), and of meta what `incoming` keeps.
function incomingFields(fields) {
  const out = [];
  for (const field of fields) {
    const { path, value } = field;
    if (path.startsWith('assets.') && isObject(value) && value.kind === 'image') continue;
    if (path === 'meta.name') {
      if (typeof value === 'string') out.push({ path, value: value.slice(0, NAME_KEPT) });
    } else if (path === 'meta.description') out.push({ path, value: cleanText(value, DESCRIPTION_MAX) });
    else out.push(field);
  }
  return out;
}

// A person's change (slice 3): the fields a browser sent, laid over the pot as it is now, so two
// hands on different fields both win and on the same field the last one wins (C51). It is a
// burst by the same rule as an AI's change: a drag adds to its step until `done`.
function set(state, args, env) {
  const fields = cleanFields(args.fields);
  if (!fields) return { state, answer: { error: 'bad-fields' }, events: [] };
  const s = structuredClone(state);
  const events = [];
  const { hand, changed } = register(s, args, events);
  const before = s.design;
  const design = applyFields(before, incomingFields(fields));
  const now = env.now;
  const label = cleanText(args.label, SUMMARY_MAX);
  const ends = args.done === true;

  if (leafDiff(before, design).length === 0) {
    // Nothing changed: no step, but `done` still ends the hand's drag, whenever it began.
    const open = ends ? s.steps.filter((step) => step.open && step.hand === args.hand) : [];
    for (const step of open) {
      // The drag's name comes with its end: while it moved, the browser did not know it yet.
      if (label) step.summary = label;
      closeStep(step, events);
    }
    const out = changed || open.length ? { ...s, touched: now } : state;
    return { state: out, answer: { seq: out.seq, same: true }, events };
  }

  let burst = openBurst(s, args.hand, now);
  s.seq += 1;
  closeOpen(s, burst, events);
  if (burst) {
    Object.assign(burst, { by: { ...hand.by }, lastSeq: s.seq, lastAt: now, after: design });
    if (label) burst.summary = label;
  } else {
    burst = newStep(s, {
      hand: args.hand, by: { ...hand.by }, kind: 'burst', summary: label, firstSeq: s.seq, lastSeq: s.seq,
      startedAt: now, lastAt: now, open: true, before, after: design,
    });
  }
  const names = namesFor(env);
  burst.parts = changedParts(burst.before, burst.after);
  burst.lines = describeChange(burst.before, burst.after, names);
  s.design = design;
  s.touched = now;
  events.push(changeEvent(s, burst, args.hand, before, !ends));
  if (ends) closeStep(burst, events);
  trim(s);
  return { state: s, answer: { seq: s.seq, same: false }, events };
}

function picture(state, args, env) {
  const kinds = [...new Set(Array.isArray(args.kinds) ? args.kinds : [args.kind])];
  if (!kinds.length || !kinds.every((k) => PICTURES.includes(k))) throw new TypeError(`kind must be one of ${PICTURES.join(', ')}`);
  // One preview for every view asked, made only when one is.
  let look = null;
  const lookAt = () => (look ??= lookOf(state.design, computePreview(state.design, { library: env.library })));
  const pictures = [];
  for (const kind of kinds) {
    if (kind === 'pattern') {
      const recipe = findDrawing(state.design, env.library);
      // Asked alone, a pot without a drawing is an error; among others, a note in its place.
      if (!recipe && kinds.length === 1) return { state, answer: { error: 'no-pattern' }, events: [] };
      pictures.push(recipe ? { kind, image: drawingView(recipe) } : { kind, note: NO_PATTERN_NOTE });
    } else if (kind === 'pot') {
      // The 3D view is a browser's own; when it has none to give, the room's own three-quarter view stands in and says why.
      const note = (env.browsers ?? 0) > 0 ? POT_NOTE_OPEN : POT_NOTE;
      pictures.push({ kind: POT_STAND_IN, asked: 'pot', image: potView(lookAt(), POT_STAND_IN), note });
    } else if (kind === 'wall') {
      pictures.push({ kind, image: wallView(lookAt()) });
    } else {
      pictures.push({ kind, image: potView(lookAt(), kind) });
    }
  }
  // The colours on the pictures, with the warnings they stand for.
  const marks = look ? look.marks.list.map(({ id, severity, colour, message }) => ({ id, severity, colour, message })) : [];
  // A picture changes nothing but the hand's name, when one is given.
  const s = structuredClone(state);
  const events = [];
  const { changed } = register(s, args, events);
  return { state: changed ? { ...s, touched: env.now } : state, answer: { pictures, marks }, events };
}

const rangeOf = (pattern) => (pattern ? { fromLayer: pattern.fromLayer, toLayer: pattern.toLayer } : null);

function labelOf(path) {
  return PARENT_LABELS[path] ?? fieldAt(path)?.label ?? path;
}

// A step's fields taken back (C69): each field it set goes back to what it was, unless another
// hand set it since; that one stays and is named in `kept`. `wants` picks the paths. With
// `refit`, a height or a layer height that goes back goes through setHeight or setLayerHeight
// first, so a Pattern that stays keeps its place on the pot (C45, #44). The step remembers the
// ends that leaves as its own, so undoing the Pattern after it finds them. An end already back at
// its layer from before the step goes to that layer, whether an earlier undo of this step put it
// back or the step never changed the range's numbers (#76): no re-fit moves it. An end that
// another hand moved is that hand's, whatever its number, and the other end is still the step's.
function takeBack(current, target, wants, refit) {
  const back = cloneDesign(current);
  // The step's pot, with the range the undos of its other parts re-fitted.
  const made = cloneDesign(target.after);
  if (target.refit && made.pattern) Object.assign(made.pattern, target.refit);
  // The re-fit can have moved an end that the step itself left alone.
  const paths = new Map([...leafDiff(target.before, target.after), ...leafDiff(target.before, made)].map(({ path, was }) => [path, was]));
  const relaid = [...REFITS.keys()].some((path) => !same(valueAt(target.before, path), valueAt(target.after, path)));
  const kept = [];
  const going = [];
  for (const [path, was] of paths) {
    if (!wants(path)) continue;
    const now = valueAt(current, path);
    if (same(now, valueAt(made, path))) {
      going.push({ path, was });
      continue;
    }
    // Named when the step set it, unless it is already back at what it was. After a step that moved
    // the layers, a range on its old numbers is not: they are another place while the layers differ.
    const isSame = same(now, was) && !(relaid && RANGE_PATHS.includes(path) && now !== null);
    if (!isSame && !same(was, valueAt(target.after, path)) && !kept.includes(labelOf(path))) kept.push(labelOf(path));
  }
  const refits = refit ? going.filter((entry) => REFITS.has(entry.path) && finite(entry.was)) : [];
  for (const { path, was } of refits) REFITS.get(path)(back, was);
  for (const { path, was } of going) setAt(back, path, structuredClone(was));
  const before = rangeOf(target.before.pattern);
  const after = rangeOf(target.after.pattern);
  const now = rangeOf(current.pattern);
  const putBack = target.putBack === undefined && same(before, after) ? after : target.putBack;
  const own = (end) => same(now?.[end], made.pattern?.[end]);
  const isBack = (end) => Boolean(before) && ((wants('pattern') && own(end)) || (finite(now?.[end]) && same(now[end], putBack?.[end])));
  const range = back.pattern;
  const crossed = () => range && range.fromLayer > range.toLayer;
  const refitted = rangeOf(range);
  for (const end of RANGE_ENDS) if (range && isBack(end)) range[end] = before[end];
  // An end that would pass the one another hand moved stays where the re-fit put it, or stops at the hand's.
  if (crossed()) Object.assign(range, refitted);
  if (crossed()) range[isBack('fromLayer') ? 'fromLayer' : 'toLayer'] = range[isBack('fromLayer') ? 'toLayer' : 'fromLayer'];
  const design = normaliseDesign(back);
  // As it landed: a pot with fewer layers than before the step cuts it short.
  const landed = rangeOf(design.pattern);
  const keep = (is) => landed && { fromLayer: is('fromLayer') ? landed.fromLayer : null, toLayer: is('toLayer') ? landed.toLayer : null };
  target.putBack = keep(isBack);
  if (refits.length) target.refit = keep(own);
  return { design, kept };
}

// The step an undo adds, and what the browsers hear of it. A step even when every field was
// kept: the others' `since` then says the work was taken back.
function undoStepFor(s, args, hand, summary, design, env, events) {
  const current = s.design;
  closeOpen(s, null, events);
  s.seq += 1;
  const step = newStep(s, {
    hand: args.hand, by: { ...hand.by }, kind: 'undo', summary, firstSeq: s.seq, lastSeq: s.seq,
    startedAt: env.now, lastAt: env.now, parts: changedParts(current, design),
    lines: describeChange(current, design, namesFor(env)), after: design,
  });
  s.design = design;
  s.touched = env.now;
  events.push(changeEvent(s, step, args.hand, current, false));
  closeStep(step, events);
  trim(s);
  return step;
}

// Undo of the AI's own work (C69): its newest burst that is not undone, whatever is left of it.
function undo(state, args, env) {
  const s = structuredClone(state);
  const events = [];
  const { hand, changed } = register(s, args, events);
  const target = s.steps.findLast((step) => step.kind === 'burst' && step.hand === args.hand && !step.undone);
  if (!target || !target.before || !target.after) {
    const out = changed ? { ...s, touched: env.now } : state;
    // A burst that is there but let its designs go (trim) is too old; no burst at all is none.
    return { state: out, answer: { ...pot(out, env), nothing: true, why: target ? 'too-old' : 'none' }, events };
  }

  const done = target.undoneParts ?? [];
  const { design, kept } = takeBack(s.design, target, (path) => !done.includes(partOf(path)), false);
  target.undone = true;
  target.undoneParts = [...target.parts];
  const step = undoStepFor(s, args, hand, 'Undo', design, env, events);
  return { state: s, answer: { ...pot(s, env), undone: step.lines, kept }, events };
}

// Undo of one step, part by part, for the person's notice (spec §6.3, C45, C92). Any hand may ask.
function undoStep(state, args, env) {
  const target = state.steps.find((step) => step.id === args.step && step.kind === 'burst');
  if (!target) return { state, answer: { error: 'no-step' }, events: [] };
  if (!target.before || !target.after) return { state, answer: { nothing: true, why: 'too-old', step: target.id }, events: [] };
  const asked = Array.isArray(args.parts) ? args.parts : target.parts;
  const done = target.undoneParts ?? [];
  const parts = PARTS.filter((p) => asked.includes(p) && target.parts.includes(p) && !done.includes(p));
  if (!parts.length) return { state, answer: { nothing: true, why: 'done', step: target.id }, events: [] };

  const s = structuredClone(state);
  const events = [];
  const { hand } = register(s, args, events);
  const mine = s.steps.find((step) => step.id === target.id);
  const { design, kept } = takeBack(s.design, mine, (path) => parts.includes(partOf(path)), !parts.includes('pattern'));
  mine.undoneParts = PARTS.filter((p) => done.includes(p) || parts.includes(p));
  mine.undone = mine.parts.every((p) => mine.undoneParts.includes(p));
  const undone = mine.undone;
  undoStepFor(s, args, hand, `Undo: ${parts.map((p) => PART_NAMES[p]).join(', ')}`, design, env, events);
  return { state: s, answer: { seq: s.seq, step: target.id, parts, undone, kept }, events };
}

/**
 * Closes every open step that has been quiet longer than QUIET_MS (C49). The room object calls it from its alarm.
 * @param {RoomState} state @param {number} now
 * @returns {{ state: RoomState, events: RoomEvent[] }} the same state object and [] when nothing closed
 */
export function tick(state, now) {
  const quiet = (step) => step.open && now - step.lastAt > QUIET_MS;
  if (!state || !state.steps.some(quiet)) return { state, events: [] };
  const s = structuredClone(state);
  const events = [];
  for (const step of s.steps) if (quiet(step)) closeStep(step, events);
  return { state: s, events };
}

/**
 * When the room wants to be woken next: just after its open step goes quiet, else when it has outlived its last change.
 * @param {RoomState} state @returns {number} ms since the epoch
 */
export function nextAlarm(state) {
  const open = state.steps.find((step) => step.open);
  return open ? open.lastAt + QUIET_MS + 1 : state.touched + ROOM_LIFETIME_MS;
}

const OPS = { join, get, change, picture, undo, set, undoStep };

/**
 * One op on a room. Never changes `state`: a new state comes back, or the same
 * one when nothing changed. An error answer always comes with the state as given.
 * @param {RoomState | null} state
 * @param {Op} op
 * @param {{ hand: string, by?: By } & Record<string, unknown>} args
 * @param {Env} env
 * @returns {{ state: RoomState | null, answer: object, events: RoomEvent[] }} events is [] when nothing happened
 * @throws {TypeError} for an unknown op, a missing hand, a picture kind it does not know,
 *   or what applyPatch and normaliseDesign throw for something that is not a design
 */
export function runOp(state, op, args, env) {
  if (op !== 'start' && !Object.hasOwn(OPS, op)) throw new TypeError(`unknown op: ${op}`);
  if (!isObject(args) || typeof args.hand !== 'string' || !args.hand || args.hand.length > HAND_MAX || args.hand === '__proto__') {
    throw new TypeError('args must name the hand');
  }
  // A room past its lifetime is no room, whether or not the store got round to deleting it.
  const room = state && !expired(state, env.now) ? state : null;
  if (op === 'start') return room ? { state, answer: { error: 'exists' }, events: [] } : start(args, env);
  if (!room) return { state, answer: { error: 'no-room' }, events: [] };
  return OPS[op](room, args, env);
}
