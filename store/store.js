// The app state: the design, its history, the view state, the printer and
// the newest preview result. Plain object plus subscribers; no framework.
//
// History is a list of design snapshots (oldest first) and a pointer. A drag
// is one gesture: change() edits live, commit() adds one step. Nothing is ever
// lost (design C3): undo/redo only move the pointer, and a new step made while
// the pointer is below the top is appended on top, so older steps all stay.
//
// Other open tabs share the stored history. Every save merges (store/db.js),
// and a tab that saved a new step says so on the channel, so the others pick
// it up: it shows in their history column, while their pointer and their
// design stay where they are. Undo and redo skip steps that came in from
// another tab this way, so they only ever undo this tab's own changes.
//
// Clearing the history (D128) is the person's own choice and the one way
// steps go besides the cap: only the step at the pointer stays, and the next
// save writes that as the whole stored history, other tabs' steps too.
//
// Co-design (slice 3): another hand on the same pot (an AI, a guest) is not
// another tab. Its changes come in through outside() and show at once; they
// become a step of their own through outsideStep(), on top, with the pointer
// on it. A step of the person's never holds another hand's change (C70).

import { mergeHistory, MAX_STEPS } from './db.js';
import { changedParts, describeChange } from '../core/changes.js';
import { applyFields, fieldsBetween } from '../core/wire.js';

const PERSIST_DELAY_MS = 500;
const REFRESH_DELAY_MS = 100;
const LS_STEP = 'vc2.step';

/** Who made a step when nobody else is named. */
export const PERSON = Object.freeze({ kind: 'person' });
const KINDS = ['person', 'ai', 'guest'];
const NAME_MAX = 40;

// One place that makes `by` well-formed, for steps we make and steps we read:
// an unknown kind reads as a person, a name is a string of at most 40 characters.
function cleanBy(by) {
  if (!by || typeof by !== 'object' || !KINDS.includes(by.kind)) return PERSON;
  const name = typeof by.name === 'string' ? by.name.trim().slice(0, NAME_MAX).trim() : '';
  return name ? { kind: by.kind, name } : { kind: by.kind };
}

/** The five design steps in their fixed order (design D28). */
export const STEPS = ['shape', 'pattern', 'layers', 'base', 'print'];

/** view.mode follows the step: Print is the print mode, every other step designs. */
export const modeOf = (step) => (step === 'print' ? 'print' : 'design');

/**
 * @typedef {{ id: string, label: string, time: number, design: object, savedId: string | null, thumb: Blob | null,
 *   by: { kind: 'person' | 'ai' | 'guest', name?: string }, parts: string[],
 *   lines: { part: string, lines: string[] }[], corrections: object[],
 *   room?: { step: number, mine: boolean } }} Step
 *   `room` is the room's own step this one came from (co-design), for the undo notice.
 * @typedef {'design' | 'view' | 'printer' | 'result' | 'history' | 'outside'} What
 *   'outside' marks a notification as another hand's work: whoever sends this browser's
 *   changes to a room ignores it.
 */

/**
 * Relative time for history labels and tiles: "now", "1 min", "3 min", "2 h", "3 d".
 * @param {number} time  ms since the epoch
 * @param {number} [now]
 * @returns {string}
 */
export function relativeTime(time, now = Date.now()) {
  const s = Math.max(0, (now - time) / 1000);
  if (s < 45) return 'now';
  const min = Math.round(s / 60);
  if (min < 60) return `${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h`;
  return `${Math.round(h / 24)} d`;
}

// Designs compare without meta: renaming or saving is not a design change.
function key(design) {
  if (!design) return '';
  const { meta, ...rest } = design;
  return JSON.stringify(rest);
}

// Which room a step was made in, by which tab's hand, and since when that tab was in it (slice 4):
// the room as a hash of its id, which is the pot's key and is not kept in the history. Null for
// anything else.
function markOf(mark) {
  const ok = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64;
  if (!mark || typeof mark !== 'object' || !ok(mark.room) || !ok(mark.hand)) return null;
  return { room: mark.room, hand: mark.hand, since: Number.isFinite(mark.since) ? mark.since : 0 };
}

// The room's step a step came from, as given; null for anything else.
function roomOf(room) {
  return room && typeof room === 'object' && Number.isFinite(room.step) ? { step: room.step, mine: room.mine === true } : null;
}

let idCounter = 0;
function newId() {
  idCounter += 1;
  return `s${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function readLocal(name, fallback) {
  try {
    const raw = localStorage.getItem(name);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeLocal(name, value) {
  try { localStorage.setItem(name, JSON.stringify(value)); } catch { /* storage off */ }
}

// A reload comes back to the step you were on; every step starts on its first
// part, and on a phone its first dock tool (both last the session only).
function defaultView() {
  const saved = readLocal(LS_STEP, null);
  const step = STEPS.includes(saved) ? saved : 'shape';
  return {
    step,
    parts: {},
    tools: {},
    mode: modeOf(step),
    slot: 'a',
    selectedKnot: null,
    highlight: null,
    designsOpen: false,
    editor: false,
    sizeLocked: true,
  };
}

/**
 * Creates the store.
 * @param {object} options
 * @param {object} options.design   the design to start with (used when there is no history)
 * @param {{ steps: Step[], pointer: number } | null} [options.history]  persisted history (oldest first)
 * @param {object} [options.printer]
 * @param {string} [options.label]  label of the first step when there is no history, e.g. 'Opened: Classic vase'
 * @param {{ saveHistory: Function } | null} [options.db]  persists history when given (store/db.js)
 * @param {{ postMessage: Function, addEventListener: Function } | null} [options.channel]
 *   a BroadcastChannel shared by the app's tabs, to hear about their new steps
 * @param {(design: object) => object | null} [options.normalise]
 *   applied to steps that come in from other tabs; null skips the step
 * @param {(id: string) => string | null} [options.drawingName]  names a library drawing in a step's lines
 */
export function createStore({ design, history = null, printer = null, label = 'Start', db = null, channel = null, normalise = null, drawingName }) {
  // One id per page load, so the stored history knows where each tab's pointer is.
  const tab = `t${newId()}`;

  /** A step record as stored, or null when it can't be used. */
  function readStep(s, incoming = false) {
    if (!s || typeof s !== 'object' || typeof s.id !== 'string' || !s.id) return null;
    let stepDesign = s.design;
    if (incoming && normalise) {
      try { stepDesign = normalise(stepDesign); } catch { stepDesign = null; }
    }
    if (!stepDesign || typeof stepDesign !== 'object') return null;
    return {
      id: s.id,
      label: String(s.label || ''),
      time: Number.isFinite(s.time) ? s.time : 0,
      design: stepDesign,
      savedId: s.savedId ?? null,
      thumb: typeof Blob !== 'undefined' && s.thumb instanceof Blob ? s.thumb : null,
      by: cleanBy(s.by),
      parts: Array.isArray(s.parts) ? s.parts : [],
      lines: Array.isArray(s.lines) ? s.lines : [],
      corrections: Array.isArray(s.corrections) ? s.corrections : [],
      ...(roomOf(s.room) ? { room: roomOf(s.room) } : {}),
      ...(markOf(s.mark) ? { mark: markOf(s.mark) } : {}),
    };
  }

  /** @type {Step[]} */
  let steps = [];
  let pointer = 0;
  const given = history && Array.isArray(history.steps) ? history.steps : [];
  if (given.length > 0) {
    const pointerId = given[Math.min(Math.max(0, history.pointer | 0), given.length - 1)]?.id;
    steps = given.map((s) => readStep(s)).filter(Boolean);
    pointer = steps.findIndex((s) => s.id === pointerId);
    if (pointer < 0) pointer = steps.length - 1;
  }
  const restored = steps.length > 0;
  if (!restored) {
    steps = [{ id: newId(), label, time: Date.now(), design: structuredClone(design), savedId: null, thumb: null, by: PERSON, parts: [], lines: [], corrections: [] }];
    pointer = 0;
  }
  // Steps another tab made while this one was open: on the list, but not on undo's path.
  const foreign = new Set();

  const state = {
    design: structuredClone(steps[pointer].design),
    view: defaultView(),
    printer,
    result: null,
    savedId: steps[pointer].savedId,
    historyIndex: steps.length - 1 - pointer,
    historyId: steps[pointer].id,
  };

  const listeners = new Set();
  let gestureLabel = null;
  // Which kind of gesture is open: null for the controls, 'editor' for an
  // editor session (D46). A change of another kind ends the open gesture
  // first, so each lands as its own step.
  let gestureGroup = null;
  // The design the open gesture started from, plus what other hands did since:
  // the settled design. Without a gesture the settled design is state.design.
  let gestureBase = null;
  // Another hand's work is in the design and not yet in a step, and whose it is.
  let outsideWaiting = false;
  let outsideBy = null;
  // The words and the room's step for it, when whoever brought it knew them.
  let outsideLabel = null;
  let outsideRoom = null;
  // Undo never goes below this step (co-design: the step that joined the room).
  let floorId = null;
  // The room this tab is in and its hand, stamped on every step it makes there; the hand stays
  // known after the room is left.
  let roomMark = null;
  let myHand = null;

  // A step another tab of this browser made in a room while this tab was in it too. The room
  // brought it here already, as that hand's step, so the shared history's copy would list it
  // twice. While this tab was in: from its joining (the mark's since) to its last step there,
  // which is never before the room's copy of the other tab's step; or from its joining on, while
  // it is still in. Steps from before it joined or after it left came only through the history.
  function echoed(step) {
    if (!myHand || !step.mark || step.mark.hand === myHand) return false;
    const { room } = step.mark;
    if (roomMark?.room === room && step.time >= roomMark.since) return true;
    const last = new Map();
    for (const s of steps) {
      if (s.mark?.hand !== myHand || s.mark.room !== room) continue;
      last.set(s.mark.since, Math.max(last.get(s.mark.since) ?? -Infinity, s.time));
    }
    for (const [since, until] of last) if (step.time >= since && step.time <= until) return true;
    return false;
  }

  // Persistence bookkeeping: steps changed since the last save.
  const dirty = new Set();
  let persistTimer = 0;
  let metaDirty = false;
  // The history was cleared and the stored history doesn't know yet; and when it was last cleared.
  let clearing = false;
  let clearedAt = 0;

  function schedulePersist(delay = PERSIST_DELAY_MS) {
    if (!db) return;
    metaDirty = true;
    clearTimeout(persistTimer);
    persistTimer = setTimeout(flush, delay);
  }

  // Saves are merges (store/db.js), so one tab never hides another tab's
  // steps, and the answer brings in the steps other tabs saved meanwhile.
  function flush() {
    clearTimeout(persistTimer);
    persistTimer = 0;
    if (!db) return Promise.resolve();
    const sent = steps.map((s) => ({ ...s }));
    const changed = [...dirty];
    const clear = clearing;
    const cleared = clearedAt;
    dirty.clear();
    metaDirty = false;
    clearing = false;
    return db.saveHistory({ steps: sent, dirty: changed, pointer: steps[pointer].id, tab, clear, clearedAt: cleared }).then((saved) => {
      if (!saved) {
        // Not written (quota, a closed connection): keep it for the next write.
        for (const id of changed) dirty.add(id);
        metaDirty = true;
        if (clear) clearing = true;
        return;
      }
      // A save that went out before a clear brings back what the clear took away.
      if (clearing || cleared !== clearedAt) return;
      adopt(saved, new Set(sent.map((s) => s.id)));
      // A clear is news too: the other tabs drop the steps it took from storage.
      if ((saved.grew || clear) && channel) {
        try { channel.postMessage({ type: 'steps', tab }); } catch { /* closed */ }
      }
    });
  }

  /**
   * Takes the merged list from a save: other tabs' new steps come in, steps
   * the cap dropped go. Steps made while the save ran, and the step at the
   * pointer, always stay. The design and the pointer's step never change.
   */
  function adopt(saved, sent) {
    const byId = new Map(steps.map((s) => [s.id, s]));
    for (const record of saved.added) {
      if (byId.has(record.id)) continue;
      const step = readStep(record, true);
      if (!step || echoed(step)) continue;
      byId.set(step.id, step);
      foreign.add(step.id);
    }
    const listed = new Set(saved.order);
    const current = steps[pointer];
    const ordered = saved.order.map((id) => byId.get(id)).filter(Boolean);
    const extra = steps.filter((s) => !listed.has(s.id) && (!sent.has(s.id) || s === current));
    const next = extra.length ? mergeHistory(ordered, extra, { cap: Infinity }).steps : ordered;
    const same = next.length === steps.length && next.every((s, i) => s === steps[i]);
    if (same) return;
    steps = next;
    pointer = steps.indexOf(current);
    const live = new Set(steps.map((s) => s.id));
    for (const id of foreign) if (!live.has(id)) foreign.delete(id);
    syncPointer();
    emit('history');
  }

  // Write on page hide too, so a quick close doesn't lose the last step.
  // metaDirty also covers a write that failed earlier and waits for a retry.
  // Coming back to the tab picks up what other tabs did meanwhile.
  if (db && typeof addEventListener === 'function') {
    addEventListener('pagehide', () => { if (persistTimer || metaDirty) flush(); });
    addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'hidden') schedulePersist(REFRESH_DELAY_MS);
      else if (persistTimer || metaDirty) flush();
    });
  }
  // Another tab saved a new step: merge it in soon (a burst is one save).
  if (db && channel) {
    channel.addEventListener('message', (e) => {
      if (e?.data?.type === 'steps' && e.data.tab !== tab) schedulePersist(REFRESH_DELAY_MS);
    });
  }

  // A fresh start is a step too, so a reload right away finds "Last design".
  if (!restored) {
    dirty.add(steps[0].id);
    schedulePersist();
  }

  function emit(...what) {
    const set = new Set(what);
    for (const fn of [...listeners]) {
      try {
        fn(state, set);
      } catch (err) {
        console.error('[store] subscriber failed', err);
      }
    }
  }

  function syncPointer() {
    state.historyIndex = steps.length - 1 - pointer;
    state.historyId = steps[pointer].id;
  }

  // The words of a step are a courtesy: when they cannot be made, the step still lands without them.
  // They leave meta out, as key() does: a rename is no step here, so no step says one (#53).
  function describe(from, design, corrections) {
    let parts = [];
    let lines = [];
    let kept = [];
    try { parts = changedParts(from, design); } catch (err) { console.warn('[store] could not tell the parts', err); }
    try { lines = describeChange({ ...from, meta: design.meta }, design, { drawingName }); } catch (err) { console.warn('[store] could not describe the change', err); }
    try { kept = Array.isArray(corrections) ? structuredClone(corrections) : []; } catch (err) { console.warn('[store] could not keep the corrections', err); }
    return { parts, lines, corrections: kept };
  }

  function pushStep(stepLabel, design, savedId = state.savedId, { by = PERSON, corrections = [], room = null } = {}) {
    // Never older than the newest step, so a clock that jumps back can't bury it.
    const time = Math.max(Date.now(), steps[steps.length - 1].time);
    // Compared with the design the change was made from, before this step is on top.
    const from = steps[pointer].design;
    const step = {
      id: newId(), label: stepLabel, time, design: structuredClone(design), savedId, thumb: null,
      by: cleanBy(by),
      ...describe(from, design, corrections),
      ...(roomOf(room) ? { room: roomOf(room) } : {}),
      ...(roomMark ? { mark: { ...roomMark } } : {}),
    };
    steps.push(step);
    dirty.add(step.id);
    // Memory stays bounded even when saves fail; the next save deletes the records.
    while (steps.length > MAX_STEPS) {
      const old = steps.shift();
      dirty.delete(old.id);
      foreign.delete(old.id);
    }
    pointer = steps.length - 1;
    syncPointer();
    schedulePersist();
    return step;
  }

  // The next step in this direction that isn't another tab's, or -1. Going back stops at the floor.
  function ownStep(from, direction) {
    const floor = floorId === null ? -1 : steps.findIndex((s) => s.id === floorId);
    for (let i = from + direction; i >= Math.max(0, floor) && i < steps.length; i += direction) {
      if (!foreign.has(steps[i].id)) return i;
    }
    return -1;
  }

  const settledDesign = () => (gestureLabel ? gestureBase : state.design);

  // Another hand's waiting work becomes a step before anything of the person's lands on top of it.
  function settle() {
    if (outsideWaiting) store.outsideStep({ label: outsideLabel || 'Changed', by: outsideBy, room: outsideRoom });
  }

  function endGesture() {
    gestureLabel = null;
    gestureGroup = null;
    gestureBase = null;
  }

  function loadStep(index) {
    pointer = index;
    state.design = structuredClone(steps[pointer].design);
    state.savedId = steps[pointer].savedId;
    syncPointer();
    schedulePersist();
    emit('design', 'history');
  }

  const store = {
    /** @returns {{ design, view, printer, result, savedId, historyIndex, historyId }} */
    get state() { return state; },

    /**
     * @param {(state: object, what: Set<What>) => void} fn
     * @returns {() => void} unsubscribe
     */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /**
     * Live edit inside a gesture (a drag, a scrub). The mutator edits a draft
     * copy; subscribers get a new design object. No history step yet.
     * A gesture of another `group` (an editor session is 'editor', the
     * controls null) is committed first, so the two never share a step.
     * @param {string} stepLabel
     * @param {(draft: object) => void} mutator
     * @param {{ group?: string | null }} [options]
     */
    change(stepLabel, mutator, { group = null } = {}) {
      if (gestureLabel && gestureGroup !== group) store.commit();
      const draft = structuredClone(state.design);
      mutator(draft);
      if (!gestureLabel) gestureBase = state.design;
      gestureLabel = stepLabel;
      gestureGroup = group;
      state.design = draft;
      emit('design');
    },

    /** Ends a gesture: adds one step when the design differs from the step at the pointer. */
    commit() {
      const stepLabel = gestureLabel || 'Change';
      settle();
      endGesture();
      if (key(state.design) === key(steps[pointer].design)) return false;
      pushStep(stepLabel, state.design);
      emit('history');
      return true;
    },

    /**
     * A one-shot edit (a click, a typed value): change() + commit().
     * @param {string} stepLabel
     * @param {(draft: object) => void} mutator
     */
    apply(stepLabel, mutator, options) {
      store.change(stepLabel, mutator, options);
      return store.commit();
    },

    /**
     * Replaces the design (Designs screen, design files) and adds a step, so
     * the work you left is one click back.
     * @param {object} design  a normalised design
     * @param {string} stepLabel  e.g. 'Opened: Classic vase'
     * @param {{ savedId?: string | null, corrections?: object[], by?: object }} [options]
     *   savedId: the saved tile it came from; corrections: what was changed to fit
     *   (core/corrections.js); by: who opened it, a person unless said
     */
    open(design, stepLabel, { savedId = null, corrections = [], by = PERSON } = {}) {
      // An editor session's edits stay a step of their own; a control's
      // half-done gesture is dropped, as before.
      if (gestureLabel && gestureGroup) store.commit();
      settle();
      endGesture();
      // Step first, state after: a throw leaves the state as it was.
      const copy = structuredClone(design);
      const same = key(design) === key(steps[pointer].design) && savedId === steps[pointer].savedId;
      if (!same) pushStep(stepLabel, design, savedId, { by, corrections });
      state.design = copy;
      state.savedId = savedId;
      emit('design', 'history');
    },

    undo() {
      if (gestureLabel) store.commit();
      settle();
      const i = ownStep(pointer, -1);
      if (i >= 0) loadStep(i);
    },

    redo() {
      if (gestureLabel) store.commit();
      settle();
      const i = ownStep(pointer, 1);
      if (i >= 0) loadStep(i);
    },

    /**
     * Another hand's change (co-design): the fields are laid over the design
     * and show at once. No step yet; outsideStep() makes one. Fields that
     * change nothing do nothing. A gesture that is open stays open, and what
     * it changed stays on top.
     * @param {import('../core/wire.js').Field[]} fields
     * @param {{ by?: object, label?: string, room?: { step: number, mine: boolean } }} [options]
     *   whose work it is; `label` and `room` are for the step, when one has to be made of it
     *   before outsideStep() is called (the person's own step landing on top)
     * @returns {boolean} whether the design changed
     */
    outside(fields, { by, label: stepLabel = null, room = null } = {}) {
      const settled = settledDesign();
      const next = applyFields(settled, fields);
      if (fieldsBetween(settled, next).length === 0) return false;
      if (gestureLabel) {
        const mine = fieldsBetween(settled, state.design);
        gestureBase = next;
        state.design = applyFields(next, mine);
      } else {
        state.design = next;
      }
      outsideWaiting = true;
      outsideBy = cleanBy(by);
      outsideLabel = stepLabel;
      outsideRoom = room;
      emit('design', 'outside');
      return true;
    },

    /**
     * Another hand's work so far becomes one step on top, and the pointer
     * moves to it. A gesture that is open goes on above it.
     * @param {{ label: string, by?: object, corrections?: object[], room?: { step: number, mine: boolean } }} options
     * @returns {Step | null} null when there is nothing of another hand's to make a step of
     */
    outsideStep({ label: stepLabel, by, corrections = [], room = null }) {
      outsideWaiting = false;
      const settled = settledDesign();
      if (key(settled) === key(steps[pointer].design)) return null;
      const step = pushStep(stepLabel, settled, state.savedId, { by: by ?? outsideBy ?? PERSON, corrections, room });
      emit('history', 'outside');
      return step;
    },

    /**
     * The room's correction of this browser's own work (co-design): taken into
     * the design and into the step at the pointer, without a step. Not while a
     * gesture is open: the drag is the person's hand on the pot.
     * @param {import('../core/wire.js').Field[]} fields
     * @returns {boolean} whether the design changed
     */
    absorb(fields) {
      if (gestureLabel) return false;
      const next = applyFields(state.design, fields);
      if (fieldsBetween(state.design, next).length === 0) return false;
      const step = steps[pointer];
      step.design = applyFields(step.design, fields);
      state.design = next;
      dirty.add(step.id);
      schedulePersist();
      emit('design');
      return true;
    },

    /**
     * Undo and canUndo never go below this step (co-design: the step that
     * joined the room, spec §7.7). null clears it.
     * @param {string | null} stepId
     */
    setFloor(stepId) {
      floorId = typeof stepId === 'string' ? stepId : null;
      emit('history');
    },

    /**
     * The room this tab is in and its hand (co-design), or null once it leaves.
     * Every step made meanwhile carries it, and the copies other tabs of this
     * browser made of the same room's steps are left out of this tab's list:
     * the room brings each of them here itself.
     * @param {{ room: string, hand: string } | null} mark  room: a hash of the room's id
     */
    setRoomMark(mark) {
      roomMark = markOf(mark && { ...mark, since: Date.now() });
      if (roomMark) myHand = roomMark.hand;
      const current = steps[pointer];
      const kept = steps.filter((s) => s === current || !echoed(s));
      if (kept.length === steps.length) return;
      steps = kept;
      pointer = steps.indexOf(current);
      const live = new Set(steps.map((s) => s.id));
      for (const id of foreign) if (!live.has(id)) foreign.delete(id);
      syncPointer();
      emit('history');
    },

    /**
     * Clears the history (D128): every step goes but the one at the pointer,
     * so the pot stays as it is and becomes the first step. The next save
     * writes that as the whole stored history, so the steps of other tabs go
     * from storage too; each of them keeps the step it shows, and what it made
     * after the clear, however late that save is. An open gesture
     * and another hand's waiting work become steps first, and go with the rest.
     * @returns {number} how many steps went
     */
    clearHistory() {
      if (gestureLabel) store.commit();
      settle();
      const current = steps[pointer];
      const gone = steps.length - 1;
      if (gone === 0) return 0;
      // Not before the newest step, nor the last clear, whatever the clock says (pushStep): every
      // step on the list goes, and so does what a clear that isn't saved yet took.
      clearedAt = Math.max(Date.now(), steps[gone].time, clearedAt + 1);
      steps = [current];
      pointer = 0;
      foreign.clear();
      dirty.clear();
      clearing = true;
      syncPointer();
      schedulePersist();
      emit('history');
      return gone;
    },

    canUndo() { return ownStep(pointer, -1) >= 0; },
    canRedo() { return ownStep(pointer, 1) >= 0; },

    /**
     * Restores a step as a new step on top ("Restored: 4 min"), so nothing is lost.
     * @param {string} stepId
     */
    restore(stepId) {
      const step = steps.find((s) => s.id === stepId);
      if (!step) return;
      if (gestureLabel) store.commit();
      settle();
      if (key(step.design) === key(state.design) && step.savedId === state.savedId) return;
      state.design = structuredClone(step.design);
      state.savedId = step.savedId;
      pushStep(`Restored: ${relativeTime(step.time)}`, step.design, step.savedId);
      // The restored snapshot already looks right, so reuse its thumbnail.
      steps[pointer].thumb = step.thumb;
      emit('design', 'history');
    },

    /** @returns {Step[]} newest first */
    history() {
      return steps.slice().reverse();
    },

    /** @returns {Step} the step at the pointer */
    currentStep() {
      return steps[pointer];
    },

    /**
     * @param {object} patch  merged into view. `step` is remembered in this
     *   browser; `mode` is derived from it and can't be set on its own.
     */
    setView(patch) {
      const { mode: _mode, ...rest } = patch;
      if ('step' in rest && !STEPS.includes(rest.step)) delete rest.step;
      Object.assign(state.view, rest);
      state.view.mode = modeOf(state.view.step);
      if ('step' in rest) writeLocal(LS_STEP, state.view.step);
      emit('view');
    },

    setPrinter(printer) {
      state.printer = printer;
      emit('printer');
    },

    setResult(result) {
      state.result = result;
      emit('result');
    },

    /**
     * @param {string} stepId
     * @param {Blob | null} blob
     */
    setThumb(stepId, blob) {
      const step = steps.find((s) => s.id === stepId);
      if (!step) return;
      step.thumb = blob;
      dirty.add(step.id);
      schedulePersist();
      emit('history');
    },

    /**
     * Records that the current design is (now) a saved tile: sets savedId and
     * the design's name on the current design and its step, without a new step.
     * @param {string | null} savedId
     * @param {string} [name]
     */
    setSaved(savedId, name) {
      state.savedId = savedId;
      const step = steps[pointer];
      step.savedId = savedId;
      if (name != null) {
        state.design = { ...state.design, meta: { ...(state.design.meta || {}), name } };
        step.design = { ...step.design, meta: { ...(step.design.meta || {}), name } };
      }
      dirty.add(step.id);
      schedulePersist();
      emit('history');
    },

    /**
     * Saves now, merging with what other tabs saved, and takes in their new
     * steps. Otherwise this runs 500 ms after a change, on page hide, when
     * the tab comes back, and when another tab says it saved a step.
     * @returns {Promise<void>}
     */
    flush,
  };

  return store;
}
