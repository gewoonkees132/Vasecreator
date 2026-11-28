// The undo notice's state (co-design slice 3, spec §6.3, D98): when it opens,
// what it covers and when it goes. Pure, so it is tested in Node; the DOM is in
// ui/codesign-notice.js. The AI's work is already in the pot (D95): the notice
// is an undo that offers itself for a while, never a question.

import { QUIET_MS } from '../core/wire.js';
import { WORDS, noticeRows } from './codesign-words.js';

/** How long the notice stays (C91), not counting while the pointer or the focus is in it. */
export const NOTICE_MS = 20_000;

/**
 * @typedef {{ steps: object[], rows: ReturnType<typeof noticeRows>, undoneParts: string[], asked: string[], keptLines: string[],
 *   until: number | null, firstAt: number | null, left: number | null }} NoticeState
 *   `steps` are the room's closed steps it covers; `asked` are the parts whose Undo was pressed
 *   and the room has not answered yet: a row reads Undone on the room's word, never on the press;
 *   `until` is when it goes, null while it is
 *   closed and Infinity while it is held; `firstAt` is when its first step closed; `left` is
 *   the time it has left once it is let go.
 */

/** @type {NoticeState} */
export const NO_NOTICE = Object.freeze({ steps: [], rows: [], undoneParts: [], asked: [], keptLines: [], until: null, firstAt: null, left: null });

/** Whether the notice shows. */
export const isOpen = (state) => state.until !== null;

const shut = (state) => (isOpen(state) ? { ...state, asked: [], until: null, left: null } : state);
const withLine = (lines, line) => (lines.includes(line) ? lines : [...lines, line]);

// An AI's step that closed. One that comes while the notice is open, or within the room's quiet
// time of the notice's first step, is the same burst going on (a person's step in the middle
// splits a burst, C70) and joins it; a later one is a new burst and starts the notice afresh.
function closed(state, event, now) {
  const step = event.step;
  // The person's own steps and a guest's have no notice, and an AI's undo is its own taking back.
  if (event.mine || step?.by?.kind !== 'ai' || step.kind === 'undo') return state;
  const joins = isOpen(state) || (state.firstAt !== null && now - state.firstAt <= QUIET_MS);
  const steps = joins ? [...state.steps.filter((s) => s.id !== step.id), step] : [step];
  const rows = noticeRows(steps);
  if (!rows.length) return state;
  const held = joins && state.until === Infinity;
  return {
    steps, rows,
    // A part the new step changed has something to undo again, whatever was undone of the steps before it.
    undoneParts: joins ? state.undoneParts.filter((p) => !step.parts?.includes(p)) : [],
    asked: joins ? state.asked.filter((p) => !step.parts?.includes(p)) : [],
    keptLines: joins ? state.keptLines : [],
    until: held ? Infinity : now + NOTICE_MS,
    firstAt: joins && state.firstAt !== null ? state.firstAt : now,
    left: held ? NOTICE_MS : null,
  };
}

// An Undo pressed in the notice went to the room.
function asked(state, event) {
  const known = state.rows.some((r) => r.part === event.part);
  if (!isOpen(state) || !known || state.asked.includes(event.part) || state.undoneParts.includes(event.part)) return state;
  return { ...state, asked: [...state.asked, event.part] };
}

// The room's answer to an Undo pressed in the notice. It is the answer for every row that step is
// in and that was asked: undone when the room says so (or says it was undone already), and open
// again when the room took nothing back.
function undone(state, event) {
  if (!state.steps.some((s) => s.id === event.step)) return state;
  const answered = state.rows.filter((r) => r.steps.includes(event.step) && state.asked.includes(r.part)).map((r) => r.part);
  const took = event.why === 'done' ? answered : (event.parts ?? []);
  const parts = took.filter((p) => !state.undoneParts.includes(p));
  let keptLines = state.keptLines;
  if (event.kept?.length) keptLines = withLine(keptLines, `${WORDS.keptYours}${event.kept.join(', ')}`);
  if (event.why === 'too-old') keptLines = withLine(keptLines, WORDS.tooOld);
  if (!parts.length && !answered.length && keptLines === state.keptLines) return state;
  return { ...state, undoneParts: [...state.undoneParts, ...parts], asked: state.asked.filter((p) => !answered.includes(p)), keptLines };
}

/**
 * The notice after an event. The same object comes back when nothing changed.
 * @param {NoticeState} state
 * @param {{ t: 'closed', step: object, mine: boolean } | { t: 'undone', step: number, parts?: string[], kept?: string[], why?: string }
 *   | { t: 'asked', part: string } | { t: 'own-change' } | { t: 'close' } | { t: 'tick' } | { t: 'hold' } | { t: 'release' }} event
 *   `asked`: an Undo was pressed and sent to the room; `own-change`: the person committed a change of their own; `close`: the × ; `tick`: time
 *   passed; `hold` and `release`: the pointer or the focus came into the notice and left it
 * @param {number} now  ms
 * @returns {NoticeState}
 */
export function noticeState(state, event, now) {
  switch (event?.t) {
    case 'closed': return closed(state, event, now);
    case 'undone': return undone(state, event);
    case 'asked': return asked(state, event);
    case 'own-change': case 'close': return shut(state);
    case 'tick': return isOpen(state) && now >= state.until ? shut(state) : state;
    case 'hold':
      return isOpen(state) && state.until !== Infinity ? { ...state, left: Math.max(0, state.until - now), until: Infinity } : state;
    case 'release':
      return state.until === Infinity ? { ...state, until: now + (state.left ?? NOTICE_MS), left: null } : state;
    default: return state;
  }
}
