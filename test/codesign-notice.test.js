// The undo notice's state (ui/codesign-notice.js): when it opens, what it
// covers and when it goes. The DOM around it is checked by the scripted journeys.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOTICE_MS, NO_NOTICE, isOpen, noticeState } from '../ui/codesign-notice-state.js';
import { WORDS } from '../ui/codesign-words.js';
import { QUIET_MS } from '../core/wire.js';
import { QUIET_MS as ROOM_QUIET_MS } from '../server/room.js';

const T = 1_000_000;
const AI = { kind: 'ai', name: 'Claude' };
const closed = (id, over = {}, more = {}) => ({
  t: 'closed', mine: false,
  step: { id, by: AI, kind: 'burst', summary: 'Neck narrower', parts: ['shape'], lines: [{ part: 'shape', lines: ['Height 170 → 200 mm'] }], corrections: [], ...over },
  ...more,
});
const partsOf = (state) => state.rows.map((r) => r.part);

test('the numbers: twenty seconds, and the room\'s own quiet time', () => {
  assert.equal(NOTICE_MS, 20_000);
  assert.equal(QUIET_MS, ROOM_QUIET_MS);
  assert.deepEqual([isOpen(NO_NOTICE), NO_NOTICE.rows, NO_NOTICE.steps], [false, [], []]);
});
test('an AI\'s step that closed opens the notice for twenty seconds, one row per part', () => {
  const s = noticeState(NO_NOTICE, closed(2, { parts: ['shape', 'pattern'], lines: [{ part: 'shape', lines: ['Height 170 → 200 mm'] }, { part: 'pattern', lines: ['Knit, 4 mm deep'] }] }), T);
  assert.deepEqual([isOpen(s), s.until, partsOf(s), s.undoneParts, s.keptLines], [true, T + NOTICE_MS, ['shape', 'pattern'], [], []]);
  assert.deepEqual(s.rows[0], { part: 'shape', name: 'Shape', lines: ['Height 170 → 200 mm'], corrections: [], steps: [2] });
});
test('a person\'s own step, a guest\'s, an AI\'s undo and a step without parts open nothing', () => {
  for (const event of [
    closed(2, {}, { mine: true }),
    closed(2, { by: { kind: 'guest' } }),
    closed(2, { by: { kind: 'person' } }),
    closed(2, { kind: 'undo', summary: 'Undo' }),
    closed(2, { parts: [], lines: [] }),
  ]) assert.equal(noticeState(NO_NOTICE, event, T), NO_NOTICE);
  // Nor do they touch one that is open.
  const open = noticeState(NO_NOTICE, closed(2), T);
  assert.equal(noticeState(open, closed(3, { by: { kind: 'guest' } }), T + 100), open);
});
test('a new name is no row: a step that only renamed the pot opens nothing (#53)', () => {
  const name = { part: null, lines: ['Name: Tall bud vase'] };
  assert.equal(noticeState(NO_NOTICE, closed(2, { parts: [], lines: [name] }), T), NO_NOTICE);
  const s = noticeState(NO_NOTICE, closed(2, { lines: [{ part: 'shape', lines: ['Height 170 → 200 mm'] }, name] }), T);
  assert.deepEqual(s.rows, [{ part: 'shape', name: 'Shape', lines: ['Height 170 → 200 mm'], corrections: [], steps: [2] }]);
});
test('a second step while the notice is open joins it, and the clock starts again (C70)', () => {
  const first = noticeState(NO_NOTICE, closed(2), T);
  const both = noticeState(first, closed(4, { parts: ['pattern'], lines: [{ part: 'pattern', lines: ['Knit, 4 mm deep'] }] }), T + 15_000);
  assert.deepEqual([partsOf(both), both.steps.map((s) => s.id), both.until], [['shape', 'pattern'], [2, 4], T + 15_000 + NOTICE_MS]);
  // The same part in both halves is one row with one Undo for both.
  const again = noticeState(first, closed(4, { lines: [{ part: 'shape', lines: ['Twist 0 → 30°'] }] }), T + 1000);
  assert.deepEqual(again.rows, [{ part: 'shape', name: 'Shape', lines: ['Height 170 → 200 mm', 'Twist 0 → 30°'], corrections: [], steps: [2, 4] }]);
});
test('the person\'s own step closed the notice: the burst\'s second half brings the whole of it back, within the quiet time', () => {
  const first = noticeState(NO_NOTICE, closed(2), T);
  const shut = noticeState(first, { t: 'own-change' }, T + 1000);
  assert.equal(isOpen(shut), false);
  const back = noticeState(shut, closed(4, { parts: ['pattern'], lines: [{ part: 'pattern', lines: ['Knit, 4 mm deep'] }] }), T + QUIET_MS);
  assert.deepEqual([isOpen(back), partsOf(back), back.steps.map((s) => s.id)], [true, ['shape', 'pattern'], [2, 4]]);
  // Later than that it is a new burst, and replaces what was there.
  const later = noticeState(shut, closed(6, { parts: ['base'], lines: [{ part: 'base', lines: ['Hole 0 → 20 mm'] }] }), T + QUIET_MS + 1);
  assert.deepEqual([partsOf(later), later.steps.map((s) => s.id), later.undoneParts], [['base'], [6], []]);
});
test('an undo marks its row, says what was kept, and what is too far back', () => {
  const open = noticeState(NO_NOTICE, closed(2, { parts: ['shape', 'pattern'], lines: [] }), T);
  const done = noticeState(open, { t: 'undone', step: 2, parts: ['shape'], kept: ['Twist'] }, T + 2000);
  assert.deepEqual([done.undoneParts, done.keptLines, done.until], [['shape'], [`${WORDS.keptYours}Twist`], open.until]);
  const more = noticeState(done, { t: 'undone', step: 2, parts: ['pattern'], kept: ['Twist', 'Depth'] }, T + 3000);
  assert.deepEqual([more.undoneParts, more.keptLines], [['shape', 'pattern'], [`${WORDS.keptYours}Twist`, `${WORDS.keptYours}Twist, Depth`]]);
  const old = noticeState(open, { t: 'undone', step: 2, parts: [], kept: [], why: 'too-old' }, T + 2000);
  assert.deepEqual([old.undoneParts, old.keptLines], [[], [WORDS.tooOld]]);
  assert.deepEqual(noticeState(old, { t: 'undone', step: 2, parts: [], kept: [], why: 'too-old' }, T + 2500).keptLines, [WORDS.tooOld]);
  // Already undone elsewhere: the row is done, nothing more to say.
  assert.deepEqual(noticeState(open, { t: 'undone', step: 2, parts: [], kept: [], why: 'done' }, T + 2000), open);
  // An answer about a step the notice does not show is not its business.
  assert.equal(noticeState(open, { t: 'undone', step: 9, parts: ['shape'], kept: [] }, T + 2000), open);
});
test('it goes after twenty seconds, on the person\'s own change, and with its close button', () => {
  const open = noticeState(NO_NOTICE, closed(2), T);
  assert.equal(noticeState(open, { t: 'tick' }, T + NOTICE_MS - 1), open);
  assert.equal(isOpen(noticeState(open, { t: 'tick' }, T + NOTICE_MS)), false);
  assert.equal(isOpen(noticeState(open, { t: 'own-change' }, T + 5)), false);
  assert.equal(isOpen(noticeState(open, { t: 'close' }, T + 5)), false);
  assert.equal(noticeState(NO_NOTICE, { t: 'tick' }, T), NO_NOTICE);
  assert.equal(noticeState(NO_NOTICE, { t: 'close' }, T), NO_NOTICE);
  assert.equal(noticeState(open, { t: 'nonsense' }, T), open);
});
test('the clock stands still while the pointer or the focus is in it', () => {
  const open = noticeState(NO_NOTICE, closed(2), T);
  const held = noticeState(open, { t: 'hold' }, T + 12_000);
  assert.equal(isOpen(noticeState(held, { t: 'tick' }, T + 60_000)), true);
  assert.equal(noticeState(held, { t: 'hold' }, T + 13_000), held);
  const free = noticeState(held, { t: 'release' }, T + 60_000);
  assert.equal(free.until, T + 60_000 + 8000);
  assert.equal(isOpen(noticeState(free, { t: 'tick' }, T + 68_000)), false);
  // A step that joins while it is held gets its full time once it is let go.
  const joined = noticeState(held, closed(4), T + 30_000);
  assert.equal(noticeState(joined, { t: 'release' }, T + 40_000).until, T + 40_000 + NOTICE_MS);
  assert.equal(noticeState(open, { t: 'release' }, T + 1), open);
});
test('a step that joins brings its own Undo: a row that was undone is open again for the new step', () => {
  const first = noticeState(NO_NOTICE, closed(2, { parts: ['shape', 'pattern'], lines: [] }), T);
  const done = noticeState(noticeState(first, { t: 'undone', step: 2, parts: ['shape'], kept: [] }, T + 1000), { t: 'undone', step: 2, parts: ['pattern'], kept: [] }, T + 1500);
  const joined = noticeState(done, closed(4), T + 3000);
  assert.deepEqual([joined.undoneParts, joined.rows.find((r) => r.part === 'shape').steps], [['pattern'], [2, 4]]);
});
test('a pressed Undo is asked, not done: the row reads Undone only on the room\'s word, and is open again when nothing was taken back', () => {
  const open = noticeState(NO_NOTICE, closed(2, { parts: ['shape', 'pattern'] }), T);
  assert.deepEqual(open.asked, []);
  const asked = noticeState(open, { t: 'asked', part: 'shape' }, T + 1000);
  assert.deepEqual([asked.asked, asked.undoneParts, asked.until], [['shape'], [], open.until]);
  assert.equal(noticeState(asked, { t: 'asked', part: 'shape' }, T + 1100), asked);
  assert.equal(noticeState(asked, { t: 'asked', part: 'base' }, T + 1100), asked);   // no such row
  const done = noticeState(asked, { t: 'undone', step: 2, parts: ['shape'], kept: [] }, T + 2000);
  assert.deepEqual([done.asked, done.undoneParts], [[], ['shape']]);
  // Too far back: nothing was undone, so the row says Undo again, with the reason under it.
  const old = noticeState(asked, { t: 'undone', step: 2, parts: [], kept: [], why: 'too-old' }, T + 2000);
  assert.deepEqual([old.asked, old.undoneParts, old.keptLines], [[], [], [WORDS.tooOld]]);
  // Taken back elsewhere already: that is undone.
  const elsewhere = noticeState(asked, { t: 'undone', step: 2, parts: [], kept: [], why: 'done' }, T + 2000);
  assert.deepEqual([elsewhere.asked, elsewhere.undoneParts], [[], ['shape']]);
  // A step that joins brings its own Undo, and a notice that goes forgets what was asked.
  const joined = noticeState(asked, closed(4, { parts: ['shape'] }), T + 3000);
  assert.deepEqual(joined.asked, []);
  assert.deepEqual(noticeState(asked, { t: 'close' }, T + 3000).asked, []);
  assert.equal(noticeState(NO_NOTICE, { t: 'asked', part: 'shape' }, T), NO_NOTICE);
});
