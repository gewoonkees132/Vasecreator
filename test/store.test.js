// The store and its history persistence, against the in-memory database
// (Node has no IndexedDB, so openDb() falls back to it). Two stores on one
// database stand for two tabs sharing storage.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../store/store.js';
import { openDb, mergeHistory, planHistorySave, MAX_STEPS } from '../store/db.js';
import { normaliseDesign, setHeight as setHeightOf } from '../core/design.js';
import { presets } from './support/fixtures.js';

// openDb() says once per call that it fell back to memory; not news here.
console.info = () => {};

const base = { form: { height: 100 }, meta: { name: 'Pot' } };
const tick = (ms = 2) => new Promise((resolve) => setTimeout(resolve, ms));

/** A tab: a store on the shared db, started from what is stored. */
async function openTab(db, { channel = null } = {}) {
  const history = await db.loadHistory();
  return createStore({ design: base, history, db, channel, label: 'Start' });
}

function setHeight(store, height) {
  return store.apply(`Height ${height}`, (d) => { d.form.height = height; });
}

// Steps from two tabs are never made in the same millisecond by hand.
async function edit(store, height) {
  await tick();
  return setHeight(store, height);
}

async function storedIds(db) {
  const records = await db.all('history');
  return records.filter((r) => r && r.id).map((r) => r.id).sort();
}

const ids = (store) => store.history().map((s) => s.id).reverse();   // oldest first
const heights = (store) => store.history().map((s) => s.design.form.height).reverse();

// A pair of linked channels, like two tabs' BroadcastChannel('vc2-history').
function channelPair() {
  const make = () => ({ handlers: [], peer: null,
    addEventListener(type, fn) { if (type === 'message') this.handlers.push(fn); },
    postMessage(data) { const peer = this.peer; setTimeout(() => peer.handlers.forEach((fn) => fn({ data })), 0); } });
  const a = make();
  const b = make();
  a.peer = b;
  b.peer = a;
  return [a, b];
}

test('mergeHistory: union by id, ordered by time, this tab first on a tie', () => {
  const stored = [{ id: 'a', time: 1 }, { id: 'b', time: 3 }, { id: 'c', time: 5 }];
  const local = [{ id: 'a', time: 1, mine: true }, { id: 'x', time: 3 }, { id: 'y', time: 6 }];
  const { steps, dropped } = mergeHistory(stored, local);
  assert.deepEqual(steps.map((s) => s.id), ['a', 'x', 'b', 'c', 'y']);
  assert.equal(steps[0].mine, true, 'the local copy wins');
  assert.deepEqual(dropped, []);
});

test('mergeHistory: the cap drops the oldest, never a kept pointer', () => {
  const stored = Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, time: i }));
  const { steps, dropped } = mergeHistory(stored, [], { cap: 3, keep: ['s0', 's2'] });
  assert.deepEqual(steps.map((s) => s.id), ['s0', 's2', 's5']);
  assert.deepEqual(dropped, ['s1', 's3', 's4']);
  // More kept than the cap: all of them stay.
  assert.equal(mergeHistory(stored, [], { cap: 2, keep: ['s0', 's1', 's2'] }).steps.length, 3);
});

test('mergeHistory: keeps each list in its own order and drops duplicate ids', () => {
  const local = [{ id: 'p', time: 10 }, { id: 'q', time: 5 }, { id: 'p', time: 10 }];
  const stored = [{ id: 'z', time: 7 }];
  assert.deepEqual(mergeHistory(stored, local).steps.map((s) => s.id), ['z', 'p', 'q']);
});

test('planHistorySave: deletes what is not in the merged list, keeps another tab\'s pointer', () => {
  const step = (id, time) => ({ id, time, label: id, design: { n: time } });
  const stored = [step('old', 1), step('theirs', 2), step('mine', 3)];
  const keys = [...stored.map((s) => s.id), 'orphan-junk'];
  const meta = { order: ['old', 'theirs', 'mine'], pointers: { tB: { id: 'old', at: 5 } } };
  const records = new Map([['theirs', stored[1]], ['orphan-junk', 42], ['old', stored[0]]]);
  const plan = planHistorySave({ meta, keys, records }, {
    steps: [step('mine', 3), step('new', 4)], dirty: ['new'], pointer: 'new', tab: 'tA', cap: 3,
  }, 9);
  assert.deepEqual(plan.meta.order, ['old', 'mine', 'new']);
  assert.deepEqual(plan.deletes.sort(), ['orphan-junk', 'theirs']);
  assert.deepEqual(plan.puts.map(([id]) => id), ['new']);
  assert.equal(plan.result.grew, true);
  assert.deepEqual(plan.meta.pointers.tA, { id: 'new', at: 9 });
  assert.equal(plan.meta.pointers.tB.id, 'old');
});

test('two tabs: interleaved steps all survive, in both tabs and in storage', async () => {
  const db = await openDb();
  assert.equal(db.persistent, false);
  const a = await openTab(db);
  await a.flush();
  const b = await openTab(db);
  assert.deepEqual(ids(b), ids(a), 'B starts from what A saved');

  await edit(a, 110);
  await a.flush();
  await edit(b, 120);
  await edit(b, 125);
  await b.flush();
  await edit(a, 130);
  await a.flush();
  await b.flush();   // B picks up A's last step

  assert.deepEqual(heights(a), [100, 110, 120, 125, 130]);
  assert.deepEqual(heights(b), heights(a));
  assert.deepEqual(await storedIds(db), [...ids(a)].sort());
  // Neither tab's design or pointer moved for the other's steps.
  assert.equal(a.state.design.form.height, 130);
  assert.equal(b.state.design.form.height, 125);
  assert.equal(b.currentStep().design.form.height, 125);

  // A reload (a new tab from the saved data) lands on the newest step.
  const c = await openTab(db);
  assert.deepEqual(ids(c), ids(a));
  assert.equal(c.state.design.form.height, 130);
  assert.equal(c.currentStep().id, ids(a).at(-1));
});

test('two tabs: undo skips the other tab\'s steps; after a reload they are ordinary steps', async () => {
  const db = await openDb();
  const a = await openTab(db);
  await a.flush();
  const b = await openTab(db);
  await edit(a, 110);
  await a.flush();
  await edit(b, 150);
  await b.flush();
  await edit(a, 111);
  await a.flush();   // A now has B's 150 between its own 110 and 111

  assert.deepEqual(heights(a), [100, 110, 150, 111]);
  a.undo();
  assert.equal(a.state.design.form.height, 110, 'undo goes to A\'s own previous step');
  a.redo();
  assert.equal(a.state.design.form.height, 111);
  assert.equal(a.canRedo(), false);

  const reloaded = await openTab(db);
  reloaded.undo();
  assert.equal(reloaded.state.design.form.height, 150);
});

test('channel: a tab hears about the other tab\'s step without moving its pointer', async () => {
  const db = await openDb();
  const [ca, cb] = channelPair();
  const a = await openTab(db, { channel: ca });
  await a.flush();
  const b = await openTab(db, { channel: cb });
  let told = 0;
  b.subscribe((_, what) => { if (what.has('history')) told += 1; });
  const before = b.state.historyId;

  await edit(a, 140);
  await a.flush();   // posts on the channel; B merges about 100 ms later
  await tick(250);
  assert.deepEqual(heights(b), [100, 140]);
  assert.ok(told > 0, 'B re-renders its history column');
  assert.equal(b.state.historyId, before);
  assert.equal(b.state.design.form.height, 100);
  assert.equal(b.canRedo(), false, 'redo does not walk onto A\'s step');
});

test('cap: the oldest steps go and their records are deleted, but never a tab\'s pointer', async () => {
  const db = await openDb();
  const a = await openTab(db);
  await a.flush();
  const b = await openTab(db);
  await b.flush();   // B's pointer (the first step) is now on record
  const firstId = b.currentStep().id;

  for (let i = 1; i <= MAX_STEPS + 20; i += 1) setHeight(a, 100 + i);
  await a.flush();

  const stored = await storedIds(db);
  assert.ok(stored.includes(firstId), 'B\'s pointer step stays');
  assert.equal(stored.length, MAX_STEPS);
  assert.equal((await db.all('history')).length, MAX_STEPS + 1, 'no records left over besides meta');
  assert.deepEqual(stored, [...ids(a)].sort());
  assert.equal(a.state.design.form.height, 100 + MAX_STEPS + 20);

  // B saves: it keeps its own step and picks up A's, so nothing is lost for B.
  await b.flush();
  assert.equal(b.currentStep().id, firstId);
  assert.equal(b.state.design.form.height, 100);
  assert.equal(b.history()[0].design.form.height, 100 + MAX_STEPS + 20);
});

test('undo then commit appends on top; older steps all stay', async () => {
  const db = await openDb();
  const s = await openTab(db);
  setHeight(s, 110);
  setHeight(s, 120);
  s.undo();
  s.undo();
  assert.equal(s.state.design.form.height, 100);
  setHeight(s, 130);
  assert.deepEqual(heights(s), [100, 110, 120, 130]);
  assert.equal(s.state.historyIndex, 0);
  await s.flush();
  const reloaded = await openTab(db);
  assert.deepEqual(heights(reloaded), [100, 110, 120, 130]);
});

test('restore appends a "Restored" step with the old design and its thumbnail', async () => {
  const db = await openDb();
  const s = await openTab(db);
  setHeight(s, 110);
  setHeight(s, 120);
  const old = s.history().find((step) => step.design.form.height === 110);
  const thumb = new Blob(['png']);
  s.setThumb(old.id, thumb);
  s.restore(old.id);
  assert.deepEqual(heights(s), [100, 110, 120, 110]);
  assert.match(s.currentStep().label, /^Restored: /);
  assert.equal(s.currentStep().thumb, thumb);
  assert.equal(s.state.design.form.height, 110);
  await s.flush();
  const reloaded = await openTab(db);
  assert.deepEqual(heights(reloaded), [100, 110, 120, 110]);
  assert.equal(reloaded.state.design.form.height, 110);
});

test('reload lands on the newest step, also after undo', async () => {
  const db = await openDb();
  const s = await openTab(db);
  setHeight(s, 110);
  setHeight(s, 120);
  s.undo();
  await s.flush();
  const reloaded = await openTab(db);
  assert.equal(reloaded.state.design.form.height, 120);
  assert.equal(reloaded.state.historyIndex, 0);
});

test('corrupt records are skipped on load and cleaned up on the next save', async () => {
  const db = await openDb();
  const s = await openTab(db);
  setHeight(s, 110);
  await s.flush();
  await db.put('history', 'junk', 'not a step');
  await db.put('history', 'nodesign', { id: 'nodesign', time: 1 });
  await db.put('history', 'mismatch', { id: 'other', time: 1, design: {} });
  const loaded = await db.loadHistory();
  assert.deepEqual(loaded.steps.map((x) => x.design.form.height), [100, 110]);
  const reloaded = createStore({ design: base, history: loaded, db });
  await reloaded.flush();
  const keys = (await db.all('history')).length;
  assert.equal(keys, 3, 'two steps and the meta record');
});

test('steps an older build left out of the order come back', async () => {
  const db = await openDb();
  const step = (id, time, height) => ({ id, time, label: id, design: { form: { height } }, savedId: null, thumb: null });
  await db.put('history', 's1', step('s1', 1, 101));
  await db.put('history', 's2', step('s2', 2, 102));
  await db.put('history', 's3', step('s3', 3, 103));
  await db.put('history', 'meta', { order: ['s1', 's3'], pointer: 0 });
  const s = await openTab(db);
  assert.deepEqual(heights(s), [101, 102, 103]);
  assert.equal(s.state.design.form.height, 103);
});

test('a failed save keeps the steps for the next one', async () => {
  const db = await openDb();
  let fail = true;
  const flaky = { ...db, saveHistory: (save) => (fail ? Promise.resolve(false) : db.saveHistory(save)) };
  const s = createStore({ design: base, db: flaky });
  setHeight(s, 110);
  await s.flush();
  assert.equal((await db.loadHistory()), null);
  fail = false;
  await s.flush();
  assert.deepEqual((await db.loadHistory()).steps.map((x) => x.design.form.height), [100, 110]);
});

test('without a db the store still works and stays bounded', () => {
  const s = createStore({ design: base });
  for (let i = 1; i <= MAX_STEPS + 5; i += 1) setHeight(s, 100 + i);
  assert.equal(s.history().length, MAX_STEPS);
  assert.equal(s.state.design.form.height, 100 + MAX_STEPS + 5);
  s.undo();
  assert.equal(s.state.design.form.height, 100 + MAX_STEPS + 4);
});

test('planHistorySave: a clear writes this tab\'s list as the whole history', () => {
  const step = (id, time) => ({ id, time, label: id, design: { n: time } });
  const stored = [step('old', 1), step('theirs', 2), step('mine', 3)];
  const meta = { order: stored.map((s) => s.id), pointers: { tB: { id: 'theirs', at: 5 }, tA: { id: 'mine', at: 4 } } };
  const read = { meta, keys: stored.map((s) => s.id), records: new Map(stored.filter((s) => s.id !== 'mine').map((s) => [s.id, s])) };
  const plan = planHistorySave(read, { steps: [step('mine', 3)], dirty: [], pointer: 'mine', tab: 'tA', clear: true }, 9);
  assert.deepEqual(plan.result.order, ['mine']);
  assert.deepEqual(plan.result.added, [], 'another tab\'s steps are not taken in');
  assert.deepEqual(plan.deletes.sort(), ['old', 'theirs'], 'another tab\'s pointer is not kept');
  assert.deepEqual(plan.puts.map(([id]) => id), ['mine'], 'written again, as after a wipe');
  assert.deepEqual(plan.meta, { order: ['mine'], pointers: { tA: { id: 'mine', at: 9 } } });
});

test('clearing the history keeps only the pot at the pointer, in storage too', async () => {
  const db = await openDb();
  const a = await openTab(db);
  setHeight(a, 110);
  setHeight(a, 120);
  setHeight(a, 130);
  a.undo();   // the pot is the 120 step; 130 is above it
  await a.flush();
  const kept = a.currentStep().id;

  assert.equal(a.clearHistory(), 3);
  assert.deepEqual(heights(a), [120]);
  assert.equal(a.state.design.form.height, 120);
  assert.equal(a.state.historyId, kept);
  assert.equal(a.state.historyIndex, 0);
  assert.equal(a.canUndo(), false);
  assert.equal(a.canRedo(), false);
  assert.equal(a.clearHistory(), 0, 'a history of one step has nothing to clear');

  await a.flush();
  assert.deepEqual(await storedIds(db), [kept]);
  const reloaded = await openTab(db);
  assert.deepEqual(heights(reloaded), [120]);

  // Work goes on from the pot as before.
  setHeight(a, 140);
  assert.deepEqual(heights(a), [120, 140]);
  a.undo();
  assert.equal(a.state.design.form.height, 120);
});

test('clearing the history commits an open gesture first and keeps it', () => {
  const s = createStore({ design: base });
  setHeight(s, 110);
  s.change('Height 130', (d) => { d.form.height = 130; });
  assert.equal(s.clearHistory(), 2);
  assert.deepEqual(heights(s), [130]);
  assert.equal(s.history()[0].label, 'Height 130');
  assert.equal(s.state.design.form.height, 130);
});

test('a clear takes the other tab\'s steps from storage; that tab keeps the pot it shows', async () => {
  const db = await openDb();
  const [ca, cb] = channelPair();
  const a = await openTab(db, { channel: ca });
  await a.flush();
  const b = await openTab(db, { channel: cb });
  await edit(a, 110);
  await a.flush();
  await edit(b, 150);
  await b.flush();
  await tick(250);   // A takes in B's step
  assert.deepEqual(heights(a), [100, 110, 150]);

  a.clearHistory();
  await a.flush();
  await tick(400);   // B hears, saves, and writes its own pot back; A takes that in

  assert.equal(b.state.design.form.height, 150, 'B\'s pot does not move');
  assert.deepEqual(heights(b), [110, 150]);
  assert.deepEqual(heights(a), [110, 150]);
  assert.equal(a.state.design.form.height, 110);
  assert.equal(a.canUndo(), false, 'undo does not walk onto B\'s step');
  assert.deepEqual(await storedIds(db), [...ids(a)].sort());
});

test('a clear that failed to save is written by the next save, and the old steps stay gone', async () => {
  const db = await openDb();
  let fail = false;
  const flaky = { ...db, saveHistory: (save) => (fail ? Promise.resolve(false) : db.saveHistory(save)) };
  const s = createStore({ design: base, db: flaky });
  setHeight(s, 110);
  setHeight(s, 120);
  await s.flush();
  fail = true;
  s.clearHistory();
  await s.flush();
  assert.equal((await db.loadHistory()).steps.length, 3, 'not written yet');
  fail = false;
  setHeight(s, 130);
  await s.flush();
  assert.deepEqual((await db.loadHistory()).steps.map((x) => x.design.form.height), [120, 130]);
  assert.deepEqual(heights(s), [120, 130]);
});

test('a save that went out before a clear brings nothing back', async () => {
  const db = await openDb();
  const slow = { ...db, saveHistory: (save) => tick(20).then(() => db.saveHistory(save)) };
  const a = await openTab(slow);
  await a.flush();
  const b = await openTab(db);
  await edit(b, 150);
  await b.flush();   // stored: the start step and B's step, which A has not seen

  await edit(a, 110);
  const before = a.flush();   // would take in B's step
  a.clearHistory();
  await before;
  assert.deepEqual(heights(a), [110]);
  await a.flush();
  assert.deepEqual(heights(a), [110]);
  assert.deepEqual(await storedIds(db), ids(a));
});

test('a slow save from before a clear brings nothing back when it answers after the clear was saved', async () => {
  const db = await openDb();
  let release = null;
  const slow = { ...db, saveHistory: async (save) => {
    const saved = await db.saveHistory(save);
    if (release === null) await new Promise((resolve) => { release = resolve; });   // the first answer waits
    return saved;
  } };
  const b = await openTab(db);
  await b.flush();
  const a = await openTab(slow);
  await edit(b, 150);
  await b.flush();
  await edit(a, 110);
  const before = a.flush();   // its answer has B's step
  await tick();
  a.clearHistory();
  await a.flush();
  release();
  await before;
  assert.deepEqual(heights(a), [110]);
  assert.deepEqual(await storedIds(db), ids(a));
});

test('a clear that failed to save takes only the steps from before it, not what another tab made since', async () => {
  const db = await openDb();
  const [ca, cb] = channelPair();
  let fail = false;
  const flaky = { ...db, saveHistory: (save) => (fail ? Promise.resolve(false) : db.saveHistory(save)) };
  const a = await openTab(flaky, { channel: ca });
  await a.flush();
  const b = await openTab(db, { channel: cb });
  await edit(b, 140);
  await b.flush();
  await edit(a, 110);
  await a.flush();
  await tick();
  fail = true;
  a.clearHistory();
  await a.flush();
  fail = false;
  for (const height of [150, 160, 170]) await edit(b, height);
  await b.flush();
  await tick(400);   // A hears of B's steps and saves, its clear with it; B hears that and saves too

  assert.deepEqual(heights(a), [110, 150, 160, 170], 'the steps from before the clear are gone');
  assert.deepEqual(heights(b), [110, 150, 160, 170]);
  assert.deepEqual(await storedIds(db), [...ids(a)].sort());
  b.undo();
  assert.equal(b.state.design.form.height, 160, 'B still undoes its own work');
});

test('a second clear after one that failed still takes what the first took, also when the clock was set back', async (t) => {
  let now = 1_000_000;
  t.mock.method(Date, 'now', () => now);
  const db = await openDb();
  let fail = false;
  const flaky = { ...db, saveHistory: (save) => (fail ? Promise.resolve(false) : db.saveHistory(save)) };
  const a = await openTab(flaky);
  setHeight(a, 110);
  await a.flush();
  const b = await openTab(db);
  now = 1_500_000;
  setHeight(b, 150);
  await b.flush();
  now = 1_600_000;
  fail = true;
  a.clearHistory();
  await a.flush();
  fail = false;
  now = 1_200_000;
  setHeight(a, 120);
  a.clearHistory();
  await a.flush();
  assert.deepEqual(heights(a), [120]);
  assert.deepEqual(await storedIds(db), ids(a));
});

test('planHistorySave: a clear keeps another tab\'s steps from after it, and that tab\'s pointer on one', () => {
  const step = (id, time) => ({ id, time, design: { form: { height: 100 } } });
  const stored = [step('old', 1), step('theirs', 2), step('mine', 3), step('newer', 5)];
  const meta = { order: stored.map((s) => s.id), pointers: { tB: { id: 'newer', at: 5 }, tC: { id: 'theirs', at: 4 } } };
  const read = { meta, keys: stored.map((s) => s.id), records: new Map(stored.filter((s) => s.id !== 'mine').map((s) => [s.id, s])) };
  const plan = planHistorySave(read, { steps: [step('mine', 3)], dirty: [], pointer: 'mine', tab: 'tA', clear: true, clearedAt: 4 }, 9);
  assert.deepEqual(plan.meta, { order: ['mine', 'newer'], pointers: { tA: { id: 'mine', at: 9 }, tB: { id: 'newer', at: 5 } } });
  assert.deepEqual(plan.result.added.map((s) => s.id), ['newer']);
  assert.deepEqual(plan.deletes.sort(), ['old', 'theirs']);
});

test('the step drives the mode, and switching steps adds no history step', () => {
  const store = createStore({ design: base, label: 'Start' });
  assert.equal(store.state.view.step, 'shape');
  assert.equal(store.state.view.mode, 'design');
  const steps = store.history().length;
  store.setView({ step: 'print' });
  assert.equal(store.state.view.mode, 'print');
  // mode follows the step and can't be set on its own; an unknown step is ignored.
  store.setView({ mode: 'design' });
  assert.equal(store.state.view.mode, 'print');
  store.setView({ step: 'nowhere' });
  assert.equal(store.state.view.step, 'print');
  store.setView({ step: 'pattern' });
  assert.equal(store.state.view.mode, 'design');
  assert.equal(store.history().length, steps);
});

test('an editor session is one step, even when a control edits the design meanwhile', () => {
  const store = createStore({ design: base, label: 'Start' });
  const editor = { group: 'editor' };
  store.change('Edited pattern', (d) => { d.form.cells = '+'; }, editor);
  store.change('Edited pattern', (d) => { d.form.cells = '+-'; }, editor);
  // A control's edit first ends the session's gesture: two steps, each with its own label.
  store.apply('Height 120', (d) => { d.form.height = 120; });
  store.change('Edited pattern', (d) => { d.form.cells = '+-0'; }, editor);
  store.commit();
  assert.deepEqual(store.history().map((s) => s.label).reverse(), ['Start', 'Edited pattern', 'Height 120', 'Edited pattern']);
  assert.equal(store.state.design.form.cells, '+-0');
  // A control's half-done gesture is committed before a session's first edit too.
  store.change('Height 130', (d) => { d.form.height = 130; });
  store.change('Edited pattern', (d) => { d.form.cells = '0'; }, editor);
  store.commit();
  assert.deepEqual(store.history().slice(0, 2).map((s) => s.label), ['Edited pattern', 'Height 130']);
});

test('opening a design keeps an editor session as its own step; a control\'s half gesture is dropped as before', () => {
  const store = createStore({ design: base, label: 'Start' });
  store.change('Edited pattern', (d) => { d.form.cells = '+'; }, { group: 'editor' });
  store.open({ ...base, form: { height: 50 } }, 'Opened: Other');
  assert.deepEqual(store.history().map((s) => s.label).reverse(), ['Start', 'Edited pattern', 'Opened: Other']);
  store.change('Height 60', (d) => { d.form.height = 60; });
  store.open({ ...base, form: { height: 70 } }, 'Opened: Third');
  assert.deepEqual(store.history().slice(0, 2).map((s) => s.label), ['Opened: Third', 'Opened: Other']);
});

test('a step says who made it and which part it changed', async () => {
  const store = createStore({ design: base, label: 'Start' });
  assert.deepEqual(store.currentStep().by, { kind: 'person' });
  assert.deepEqual(store.currentStep().parts, []);
  setHeight(store, 120);
  const step = store.currentStep();
  assert.deepEqual(step.by, { kind: 'person' });
  assert.deepEqual(step.parts, ['shape']);
  assert.deepEqual(step.lines, [{ part: 'shape', lines: ['Height 100 → 120 mm'] }]);
  assert.deepEqual(step.corrections, []);
});
test('opening keeps the corrections and who opened', () => {
  const store = createStore({ design: base, label: 'Start' });
  const corrections = [{ path: 'form.height', asked: 5000, made: 3000, reason: 'at most 3000 mm' }];
  store.open({ form: { height: 3000 }, meta: { name: 'Tall' } }, 'Opened: Tall', { corrections, by: { kind: 'ai', name: 'Claude' } });
  assert.deepEqual(store.currentStep().corrections, corrections);
  assert.deepEqual(store.currentStep().by, { kind: 'ai', name: 'Claude' });
  assert.deepEqual(store.currentStep().parts, ['shape']);
});
test('the new fields survive storage, and older or odd records read as a person\'s', async () => {
  const db = await openDb();
  const a = await openTab(db);
  await edit(a, 130);
  await a.flush();
  const stored = (await db.all('history')).find((r) => r?.design?.form?.height === 130);
  assert.deepEqual(stored.parts, ['shape']);
  await db.put('history', 'old', { id: 'old', label: 'Old', time: 1, design: base });
  await db.put('history', 'odd', { id: 'odd', label: 'Odd', time: 2, design: base, by: { kind: 'robot' }, parts: 'shape', lines: null, corrections: 7 });
  const b = await openTab(db);
  for (const id of ['old', 'odd']) {
    const s = b.history().find((x) => x.id === id);
    assert.deepEqual([s.by, s.parts, s.lines, s.corrections], [{ kind: 'person' }, [], [], []], id);
  }
});

test('work in progress is one undo away from a design that was opened over it', () => {
  const store = createStore({ design: base, label: 'Start' });
  store.change('Height', (d) => { d.form.height = 140; });
  store.commit();
  store.open({ form: { height: 300 }, meta: { name: 'Linked' } }, 'Opened: Linked');
  assert.equal(store.state.design.form.height, 300);
  store.undo();
  assert.equal(store.state.design.form.height, 140);
});

test('a step whose words cannot be made still lands, and the state stays whole', () => {
  const store = createStore({ design: base, label: 'Start' });
  const before = store.history().length;
  // Corrections that cannot be copied are kept as none; the design still opens.
  const next = structuredClone(store.state.design);
  next.form.height += 10;
  const warn = console.warn;
  console.warn = () => {};
  try {
    store.open(next, 'Opened: tall', { corrections: [{ f: () => 1 }] });
    assert.equal(store.history().length, before + 1);
    assert.equal(store.state.design.form.height, next.form.height);
    assert.deepEqual(store.history().at(-1).corrections, []);

    // A meta nested ten thousand levels deep must not cost the step either.
    const deep = structuredClone(next);
    deep.form.height += 10;
    let meta = {};
    const top = meta;
    for (let i = 0; i < 10000; i += 1) { meta.a = {}; meta = meta.a; }
    deep.meta = { ...deep.meta, deep: top };
    let landed = true;
    try { store.open(deep, 'Opened: deep'); } catch { landed = false; }
    // Either it lands whole, or it throws before anything changed.
    if (landed) assert.equal(store.history().length, before + 2);
    else assert.equal(store.state.design.form.height, next.form.height);
    assert.equal(store.state.design.form.height, landed ? deep.form.height : next.form.height);
  } finally {
    console.warn = warn;
  }
});

// Co-design slice 3: another hand's work comes in as steps of its own.
const AI = { kind: 'ai', name: 'Claude' };
const TWIST = 'form.twist.degrees';
const pot = () => normaliseDesign(presets[0]);
const liveStore = () => createStore({ design: pot(), label: 'Start' });
const twist = (store) => store.state.design.form.twist.degrees;
const labels = (store) => store.history().map((s) => s.label).reverse();   // oldest first
function heard(store) {
  const seen = [];
  store.subscribe((_state, what) => seen.push([...what].sort().join('+')));
  return seen;
}

test('another hand\'s change shows at once and becomes a step when it is done', () => {
  const store = liveStore();
  const seen = heard(store);
  store.outside([{ path: TWIST, value: 30 }], { by: AI });
  assert.equal(twist(store), 30);
  assert.equal(store.history().length, 1);
  assert.deepEqual(seen, ['design+outside']);
  const step = store.outsideStep({ label: 'Twisted', by: AI, room: { step: 4, mine: false } });
  assert.deepEqual([step.label, step.by, step.parts, step.lines, step.room], ['Twisted', AI, ['shape'], [{ part: 'shape', lines: ['Twist 0 → 30°'] }], { step: 4, mine: false }]);
  assert.equal(store.currentStep(), step);
  assert.deepEqual(seen, ['design+outside', 'history+outside']);
  assert.equal(store.outsideStep({ label: 'Twisted', by: AI }), null);
  assert.equal(store.history().length, 2);
});
test('a change from outside that changes nothing does nothing', () => {
  const store = liveStore();
  const seen = heard(store);
  const design = store.state.design;
  store.outside([{ path: TWIST, value: 0 }], { by: AI });
  store.outside([], { by: AI });
  assert.equal(store.state.design, design);
  assert.deepEqual(seen, []);
  assert.equal(store.outsideStep({ label: 'x', by: AI }), null);
});
test('a rename from outside is no step, and the next step does not say it either (#53)', () => {
  const store = liveStore();
  const H = store.state.design.form.height;
  const height = [{ part: 'shape', lines: [`Height ${H} → ${H + 30} mm`] }];
  store.outside([{ path: 'meta.name', value: 'Tall bud vase' }], { by: AI });
  assert.equal(store.state.design.meta.name, 'Tall bud vase');
  assert.equal(store.outsideStep({ label: 'A name', by: AI }), null);
  store.apply('Height', (d) => setHeightOf(d, H + 30));
  assert.deepEqual([labels(store), store.currentStep().lines], [['Start', 'Height'], height]);
  // Nor after a design that differs only in its name is opened over the pot.
  const opened = liveStore();
  opened.open({ ...pot(), meta: { name: 'Another' } }, 'Opened: Another');
  opened.apply('Height', (d) => setHeightOf(d, H + 30));
  assert.deepEqual([labels(opened), opened.currentStep().lines], [['Start', 'Height'], height]);
  // A step that lands with a rename in it says its parts only.
  const both = liveStore();
  both.outside([{ path: 'meta.name', value: 'Tall bud vase' }, { path: TWIST, value: 30 }], { by: AI });
  assert.deepEqual(both.outsideStep({ label: 'A name and a twist', by: AI }).lines, [{ part: 'shape', lines: ['Twist 0 → 30°'] }]);
});
test('a drag goes on while another hand works: each lands in its own step (C70)', () => {
  const store = liveStore();
  const H = store.state.design.form.height;
  store.change('Height', (d) => setHeightOf(d, H + 20));
  store.outside([{ path: TWIST, value: 30 }], { by: AI });
  assert.deepEqual([store.state.design.form.height, twist(store)], [H + 20, 30]);
  store.change('Height', (d) => setHeightOf(d, H + 40));
  assert.deepEqual([store.state.design.form.height, twist(store)], [H + 40, 30]);
  const theirs = store.outsideStep({ label: 'Twisted', by: AI });
  assert.deepEqual([theirs.design.form.twist.degrees, theirs.design.form.height, theirs.by.kind], [30, H, 'ai']);
  // The drag is still open above it.
  assert.equal(store.state.design.form.height, H + 40);
  assert.equal(store.commit(), true);
  const mine = store.currentStep();
  assert.deepEqual([mine.by.kind, mine.parts, mine.label], ['person', ['shape'], 'Height']);
  assert.deepEqual(mine.lines, [{ part: 'shape', lines: [`Height ${H} → ${H + 40} mm`] }]);
  assert.deepEqual(labels(store), ['Start', 'Twisted', 'Height']);
});
test('on the same field the drag stays on top while it is open', () => {
  const store = liveStore();
  store.change('Twist', (d) => { d.form.twist.degrees = 10; });
  store.outside([{ path: TWIST, value: 30 }], { by: AI });
  assert.equal(twist(store), 10);
  store.outsideStep({ label: 'Twisted', by: AI });
  store.commit();
  assert.deepEqual(store.history().map((s) => s.design.form.twist.degrees).reverse(), [0, 30, 10]);
});
test('a step of the person\'s never holds another hand\'s change: waiting work becomes a step first', () => {
  const store = liveStore();
  const seen = heard(store);
  store.outside([{ path: TWIST, value: 30 }], { by: AI });
  assert.equal(store.apply('Hole', (d) => { d.base.hole.diameter = 20; }), true);
  assert.deepEqual(labels(store), ['Start', 'Changed', 'Hole']);
  const [mine, theirs] = store.history();
  assert.deepEqual([theirs.by, theirs.parts, mine.by.kind, mine.parts], [AI, ['shape'], 'person', ['base']]);
  assert.deepEqual(seen, ['design+outside', 'design', 'history+outside', 'history']);
});
test('waiting work becomes a step before a design is opened, undone, redone or restored over it', () => {
  for (const act of [
    (store) => store.open({ ...pot(), meta: { name: 'Another' }, form: { ...pot().form, height: 123 } }, 'Opened: Another'),
    (store) => store.undo(),
    (store, first) => store.restore(first),
  ]) {
    const store = liveStore();
    const first = store.currentStep().id;
    store.apply('Hole', (d) => { d.base.hole.diameter = 20; });
    store.outside([{ path: TWIST, value: 30 }], { by: AI });
    act(store, first);
    const theirs = store.history().find((s) => s.label === 'Changed');
    assert.deepEqual([theirs?.by, theirs?.design.form.twist.degrees, theirs?.design.base.hole.diameter], [AI, 30, 20]);
  }
});
test('undo stops at the floor', () => {
  const store = liveStore();
  store.apply('Hole', (d) => { d.base.hole.diameter = 20; });
  const floor = store.currentStep().id;
  store.apply('Twist', (d) => { d.form.twist.degrees = 10; });
  store.setFloor(floor);
  assert.equal(store.canUndo(), true);
  store.undo();
  assert.equal(store.currentStep().id, floor);
  assert.equal(store.canUndo(), false);
  store.undo();
  assert.equal(store.currentStep().id, floor);
  assert.equal(store.canRedo(), true);
  store.setFloor(null);
  assert.equal(store.canUndo(), true);
  store.undo();
  assert.equal(store.currentStep().label, 'Start');
  // A floor that is no step of this history holds nothing back.
  store.redo();
  store.setFloor('gone');
  assert.equal(store.canUndo(), true);
});
test('the room\'s correction of this browser\'s own work is taken in without a step', () => {
  const store = liveStore();
  store.apply('Twist', (d) => { d.form.twist.degrees = 10; });
  const seen = heard(store);
  assert.equal(store.absorb([{ path: TWIST, value: 12 }]), true);
  assert.deepEqual([twist(store), store.currentStep().design.form.twist.degrees, store.history().length], [12, 12, 2]);
  assert.deepEqual(seen, ['design']);
  assert.equal(store.absorb([{ path: TWIST, value: 12 }]), false);
  assert.deepEqual(seen, ['design']);
  // Not while a drag is open: the drag is the person's hand on the pot.
  store.change('Twist', (d) => { d.form.twist.degrees = 20; });
  assert.equal(store.absorb([{ path: TWIST, value: 5 }]), false);
  assert.equal(twist(store), 20);
});
test('a step keeps the room\'s own step it came from, through storage too', async () => {
  const db = await openDb();
  const store = createStore({ design: pot(), db, label: 'Start' });
  store.outside([{ path: TWIST, value: 30 }], { by: AI });
  store.outsideStep({ label: 'Twisted', by: AI, room: { step: 4, mine: false }, corrections: [{ path: 'form.height', text: 'Asked Height 5000 mm, made 3000 mm: at most 3000 mm' }] });
  await store.flush();
  const again = createStore({ design: pot(), history: await db.loadHistory(), db });
  const step = again.currentStep();
  assert.deepEqual([step.room, step.by, step.corrections], [{ step: 4, mine: false }, AI, [{ path: 'form.height', text: 'Asked Height 5000 mm, made 3000 mm: at most 3000 mm' }]]);
  assert.equal(again.history().at(-1).room, undefined);
});

// Two tabs of one profile in one room (slice 3's open check, tried in slice 4): every step
// reaches the other tab twice, through the room and through the shared history. A tab keeps
// the room's copy and skips the other's, so each step is listed once in each tab.
test('two tabs in one room list each step once', async () => {
  const db = await openDb();
  const [ca, cb] = channelPair();
  const a = await openTab(db, { channel: ca });
  await a.flush();
  const b = await openTab(db, { channel: cb });
  a.setRoomMark({ room: 'R1', hand: 'hA' });
  b.setRoomMark({ room: 'R1', hand: 'hB' });
  const guest = { kind: 'guest' };

  await edit(a, 140);
  b.outside([{ path: 'form.height', value: 140 }], { by: guest, label: 'Height 140' });
  b.outsideStep({ label: 'Height 140', by: guest, room: { step: 2, mine: false } });
  await tick();
  await edit(b, 150);
  a.outside([{ path: 'form.height', value: 150 }], { by: guest, label: 'Height 150' });
  a.outsideStep({ label: 'Height 150', by: guest, room: { step: 3, mine: false } });
  await a.flush();
  await b.flush();
  await tick(250);
  await a.flush();
  await b.flush();

  const labels = (store) => store.history().map((s) => `${s.by.kind}:${s.label}`).reverse();
  assert.deepEqual(labels(a), ['person:Start', 'person:Height 140', 'guest:Height 150']);
  assert.deepEqual(labels(b), ['person:Start', 'guest:Height 140', 'person:Height 150']);

  // A reload of A, back in the room with its own hand, lists them once as well.
  const again = await openTab(db);
  again.setRoomMark({ room: 'R1', hand: 'hA' });
  assert.deepEqual(labels(again), ['person:Start', 'person:Height 140', 'guest:Height 150']);
  // A tab that was never in the room sees every tab's steps, as before.
  const other = await openTab(db);
  assert.equal(other.history().length, 5);
});

// Found by the final review of slice 4: only the steps made while this tab was in the room came
// to it through the room. Steps from before it joined, and after it left, still show.
test('a tab hides only the copies of steps made while it was in the room', async () => {
  const db = await openDb();
  const [ca, cb] = channelPair();
  const a = await openTab(db, { channel: ca });
  await a.flush();
  const b = await openTab(db, { channel: cb });
  const guest = { kind: 'guest' };
  a.setRoomMark({ room: 'R1', hand: 'hA' });
  await edit(a, 120);               // before B joins: only the shared history brings it to B
  await a.flush();
  await tick(250);
  b.setRoomMark({ room: 'R1', hand: 'hB' });
  const labels = (store) => store.history().map((s) => `${s.by.kind}:${s.label}`).reverse();
  assert.deepEqual(labels(b), ['person:Start', 'person:Height 120'], 'joining keeps what came before');

  await edit(a, 140);               // while both are in: the room brings it to B as a guest step
  b.outside([{ path: 'form.height', value: 140 }], { by: guest, label: 'Height 140' });
  b.outsideStep({ label: 'Height 140', by: guest, room: { step: 3, mine: false } });
  await b.flush();
  b.setRoomMark(null);              // B stops co-design
  await tick(5);
  await edit(a, 160);               // after B left: only the shared history brings it to B
  await a.flush();
  await tick(250);
  await b.flush();
  assert.deepEqual(labels(b), ['person:Start', 'person:Height 120', 'guest:Height 140', 'person:Height 160']);
});
