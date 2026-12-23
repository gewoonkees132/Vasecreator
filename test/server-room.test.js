import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  KEEP_DESIGNS, MAX_CHANGES_PER_MINUTE, MAX_HANDS, MAX_STATE_CHARS, MAX_STEPS, MAX_STEP_CORRECTIONS, PROTOCOL_VERSION, QUIET_MS, ROOM_LIFETIME_MS,
  STATE_BUDGET_CHARS, STORED_VALUE_BYTES,
  cleanText, expired, nextAlarm, runOp, tick,
} from '../server/room.js';
import { normaliseDesign } from '../core/design.js';
import { library, presets } from './support/fixtures.js';

const env = (now = 1_000_000) => ({ now, library });
const AI = { hand: 'ai:claude', by: { kind: 'ai', name: 'Claude' } };
const OTHER = { hand: 'ai:other', by: { kind: 'ai', name: 'Other' } };
const start = () => runOp(null, 'start', { ...AI, json: presets[0], label: 'Started' }, env()).state;
const change = (s, who, partial, now, more = {}) => runOp(s, 'change', { ...who, partial, summary: 'x', done: false, ...more }, env(now));

test('a room starts from a design and answers with the pot', () => {
  const { state, answer } = runOp(null, 'start', { ...AI, json: { form: { height: 5000 } }, label: 'Started' }, env());
  assert.equal(answer.design.form.height, 3000);
  assert.deepEqual(answer.corrections.map((c) => c.path), ['form.height']);
  assert.equal(answer.protocol, PROTOCOL_VERSION);
  assert.deepEqual(state.steps.map((s) => s.kind), ['start']);
  assert.deepEqual(runOp(state, 'start', { ...AI, json: {} }, env()).answer, { error: 'exists' });
  assert.deepEqual(runOp(null, 'get', AI, env()), { state: null, answer: { error: 'no-room' }, events: [] });
});
test('changes close together are one burst; done or quiet starts the next', () => {
  let s = start();
  s = change(s, AI, { form: { twist: { degrees: 30 } } }, 1_001_000).state;
  s = change(s, AI, { form: { twist: { degrees: 60 } } }, 1_005_000, { summary: 'Twisted it', done: true }).state;
  assert.equal(s.steps.length, 2);
  assert.deepEqual([s.steps[1].summary, s.steps[1].open, s.steps[1].lines], ['Twisted it', false, [{ part: 'shape', lines: ['Twist 0 → 60°'] }]]);
  s = change(s, AI, { base: { hole: { diameter: 20 } } }, 1_006_000).state;
  s = change(s, AI, { base: { hole: { diameter: 30 } } }, 1_006_000 + QUIET_MS + 1).state;
  assert.equal(s.steps.length, 4);
});
test('another hand splits a burst (C70) and shows up once in since (C62)', () => {
  let s = start();
  s = change(s, AI, { form: { twist: { degrees: 30 } } }, 1_001_000).state;
  s = change(s, OTHER, { base: { hole: { diameter: 20 } } }, 1_002_000).state;
  s = change(s, AI, { form: { twist: { degrees: 40 } } }, 1_003_000).state;
  assert.deepEqual(s.steps.map((x) => x.hand), ['ai:claude', 'ai:claude', 'ai:other', 'ai:claude']);
  const first = runOp(s, 'get', AI, env(1_004_000));
  assert.deepEqual(first.answer.since.map((x) => [x.by.name, x.parts]), [['Other', ['base']]]);
  assert.deepEqual(runOp(first.state, 'get', AI, env(1_005_000)).answer.since, []);
});
test('undo takes back the AI\'s work, never another hand\'s (C69), and never the start (C81)', () => {
  let s = start();
  s = change(s, AI, { form: { twist: { degrees: 90 }, height: 200 } }, 1_001_000, { done: true }).state;
  s = change(s, OTHER, { form: { twist: { degrees: 45 } } }, 1_002_000).state;
  const u = runOp(s, 'undo', AI, env(1_003_000));
  assert.equal(u.answer.design.form.height, normaliseDesign(presets[0]).form.height);
  assert.equal(u.answer.design.form.twist.degrees, 45);
  assert.deepEqual(u.answer.kept, ['Twist']);
  assert.equal(runOp(u.state, 'undo', AI, env(1_004_000)).answer.nothing, true);
});
test('limits: too fast, old steps, kept designs', () => {
  let s = start();
  // From 1°: the preset's twist is 0, and a change to what is already there does not count.
  for (let i = 0; i < MAX_CHANGES_PER_MINUTE; i++) s = change(s, AI, { form: { twist: { degrees: i + 1 } } }, 1_001_000 + i, { done: true }).state;
  assert.deepEqual(change(s, AI, { form: { twist: { degrees: 99 } } }, 1_002_000).answer, { error: 'too-fast' });
  let t = start();
  for (let i = 0; i < MAX_STEPS + 5; i++) t = change(t, AI, { form: { twist: { degrees: i % 90 } } }, 1_000_000 + i * 61_000, { done: true }).state;
  assert.equal(t.steps.length, MAX_STEPS);
  assert.equal(t.steps[0].kind, 'start');
  assert.equal(t.steps.filter((x) => x.before).length, KEEP_DESIGNS);
});
test('words an AI sends are one short plain line', () => {
  assert.equal(cleanText('Line one\nline two\u0007', 80), 'Line one line two');
  assert.equal(cleanText('a'.repeat(200), 80).length, 80);
  assert.equal(cleanText(42, 80), '');
});
test('an uploaded image does not travel; the Morph shows as missing (C57)', () => {
  const d = normaliseDesign(presets[0]);
  // The shape of an image asset (ARCHITECTURE.md, Phase 2 contracts), and a design file's embedded pixels.
  const json = {
    ...d,
    form: { ...d.form, morph: { map: 'img:0123456789abcdef' } },
    assets: { 'img:0123456789abcdef': { kind: 'image', name: 'photo', hash: '0123456789abcdef', width: 1, height: 1 } },
    images: { '0123456789abcdef': { width: 1, height: 1, data: 'AA==' } },
  };
  const { state, answer } = runOp(null, 'start', { ...AI, json, label: 'Started' }, env());
  assert.equal(answer.design.assets?.['img:0123456789abcdef'], undefined);
  assert.ok(answer.warnings.some((w) => w.id === 'missingImage'));
  assert.doesNotMatch(JSON.stringify(state), /AA==|photo/);
  const later = change(state, AI, { assets: { 'img:0123456789abcdef': json.assets['img:0123456789abcdef'] } }, 1_001_000);
  assert.doesNotMatch(JSON.stringify(later.state), /photo/);
});
test('pictures and the end of a room', () => {
  const s = start();
  const pot = runOp(s, 'picture', { ...AI, kind: 'pot' }, env()).answer;
  assert.equal(pot.pictures[0].kind, 'three-quarter');
  assert.equal(pot.pictures[0].asked, 'pot');
  assert.match(pot.pictures[0].note, /three-quarter view/);
  assert.equal(pot.pictures[0].image.channels, 3);
  assert.deepEqual(pot.marks, []);
  assert.deepEqual(runOp(s, 'picture', { ...AI, kind: 'pattern' }, env()).answer, { error: 'no-pattern' });
  assert.equal(expired(s, s.touched + ROOM_LIFETIME_MS - 1), false);
  assert.equal(expired(s, s.touched + ROOM_LIFETIME_MS), true);
});

// Beyond the brief's own tests: what the Durable Object and the tools lean on.

test('an op never changes the state it was given', () => {
  let s = start();
  s = change(s, AI, { form: { twist: { degrees: 30 } } }, 1_001_000).state;
  const frozen = structuredClone(s);
  change(s, AI, { form: { twist: { degrees: 60 } } }, 1_002_000);
  change(s, OTHER, { base: { hole: { diameter: 20 } } }, 1_002_000);
  runOp(s, 'get', OTHER, env(1_003_000));
  runOp(s, 'join', OTHER, env(1_003_000));
  runOp(s, 'undo', AI, env(1_003_000));
  assert.deepEqual(s, frozen);
  assert.throws(() => change(s, AI, 'twist', 1_004_000), TypeError);
  assert.deepEqual(s, frozen);
});
test('a change that changes nothing adds no step, and the pot carries its size and the sequence', () => {
  const s = start();
  const same = change(s, AI, { form: { twist: { degrees: 0 } } }, 1_001_000);
  assert.deepEqual(same.answer.applied, []);
  assert.equal(same.state.steps.length, 1);
  assert.deepEqual(same.state.recent, []);
  const c = change(s, AI, { form: { twist: { degrees: 30 } } }, 1_001_000);
  assert.deepEqual(c.answer.applied, [{ part: 'shape', lines: ['Twist 0 → 30°'] }]);
  assert.deepEqual(c.answer.burst, { open: true });
  assert.equal(c.answer.seq, same.answer.seq + 1);
  assert.equal(c.answer.size.heightMm, 170);
  assert.equal(c.state.touched, 1_001_000);
});
test('a new name alone is said in applied, in its step and in since; a change that makes no difference says nothing (#53)', () => {
  const s = runOp(start(), 'join', OTHER, env()).state;
  const named = change(s, AI, { meta: { name: 'Tall bud vase' } }, 1_001_000, { summary: 'A name', done: true });
  const said = [{ part: null, lines: ['Name: Tall bud vase'] }];
  assert.deepEqual(named.answer.applied, said);
  assert.deepEqual([named.state.steps.at(-1).parts, named.state.steps.at(-1).lines], [[], said]);
  assert.deepEqual(runOp(named.state, 'get', OTHER, env(1_002_000)).answer.since.map((x) => x.lines), [said]);
  for (const name of ['Tall bud vase', ' Tall bud vase ']) {
    const again = change(named.state, AI, { meta: { name } }, 1_003_000);
    assert.deepEqual([again.answer.applied, again.state.steps.length], [[], named.state.steps.length], name);
  }
  assert.deepEqual(change(named.state, AI, { meta: { description: 'For one stem' } }, 1_003_000).answer.applied, [{ part: null, lines: ['Description changed'] }]);
  assert.deepEqual(runOp(named.state, 'undo', AI, env(1_004_000)).answer.undone, [{ part: null, lines: ['Name: Classic vase'] }]);
});
test('a pattern picture is the drawing; undo reads the way back; since puts corrections in words', () => {
  let s = start();
  s = change(s, OTHER, { pattern: { drawing: 'lib:knit@1', depthMm: 99 } }, 1_001_000, { summary: 'Knit\non it' }).state;
  const pic = runOp(s, 'picture', { ...AI, kind: 'pattern' }, env(1_002_000)).answer;
  assert.equal(pic.pictures[0].kind, 'pattern');
  assert.ok(pic.pictures[0].image.data instanceof Uint8Array);
  const seen = runOp(s, 'get', AI, env(1_003_000)).answer.since;
  assert.equal(seen.length, 1);
  assert.equal(seen[0].summary, 'Knit on it');
  assert.equal(seen[0].agoSeconds, 2);
  assert.match(seen[0].corrections[0], /^Asked /);
  s = change(s, AI, { form: { twist: { degrees: 30 } } }, 1_004_000).state;
  const u = runOp(s, 'undo', AI, env(1_005_000));
  assert.deepEqual(u.answer.undone, [{ part: 'shape', lines: ['Twist 30 → 0°'] }]);
  assert.deepEqual(u.state.steps.map((x) => [x.kind, x.undone]), [['start', false], ['burst', false], ['burst', true], ['undo', false]]);
  assert.equal(u.state.steps.at(-1).summary, 'Undo');
});

test('a room stays small however much an AI sends: a step keeps its corrections bounded, the answer keeps them whole', () => {
  let s = start();
  let last;
  for (let i = 0; i < 100; i++) {
    const partial = { form: { twist: { degrees: (i % 90) + 1 } }, junk: 'x'.repeat(100_000), base: { a: { b: { c: { d: { e: { f: 'y'.repeat(100_000) } } } } } } };
    last = change(s, AI, partial, 1_001_000 + i * 5_000);
    s = last.state;
  }
  assert.equal(s.steps.length, 2);
  assert.equal(s.steps[1].corrections.length, MAX_STEP_CORRECTIONS);
  assert.ok(JSON.stringify(s).length < 20_000, `room is ${JSON.stringify(s).length} characters`);
  assert.equal(last.answer.corrections.find((c) => c.path === 'junk').asked.length, 100_000);
  const fresh = runOp(runOp(start(), 'join', OTHER, env()).state, 'change', { ...AI, partial: { form: { twist: { degrees: 5 } }, junk: 'x'.repeat(100_000) }, summary: 'x', done: true }, env(1_001_000));
  const words = runOp(fresh.state, 'get', OTHER, env(1_002_000)).answer.since[0].corrections;
  assert.equal(typeof words[0], 'string');
  assert.ok(words[0].startsWith('Asked junk') && words[0].length <= 200);
});
test('an undo that takes nothing back is still a step the others see', () => {
  let s = runOp(start(), 'join', OTHER, env()).state;
  s = change(s, AI, { form: { twist: { degrees: 90 } } }, 1_001_000, { done: true }).state;
  s = change(s, OTHER, { form: { twist: { degrees: 45 } } }, 1_002_000).state;
  s = runOp(s, 'get', OTHER, env(1_003_000)).state;
  const u = runOp(s, 'undo', AI, env(1_004_000));
  assert.deepEqual([u.answer.undone, u.answer.kept], [[], ['Twist']]);
  assert.deepEqual(u.state.steps.at(-1).kind, 'undo');
  assert.deepEqual(runOp(u.state, 'get', OTHER, env(1_005_000)).answer.since.map((x) => x.summary), ['Undo']);
});
test('a name updates on every op, a change that changes nothing too', () => {
  const s = start();
  const renamed = change(s, { hand: AI.hand, by: { kind: 'ai', name: 'Claude 2' } }, { form: { twist: { degrees: 0 } } }, 1_001_000);
  assert.equal(renamed.state.hands[AI.hand].by.name, 'Claude 2');
  const pic = runOp(s, 'picture', { hand: AI.hand, by: { kind: 'ai', name: 'Claude 3' }, kind: 'side' }, env());
  assert.equal(pic.state.hands[AI.hand].by.name, 'Claude 3');
});
test('a hand may be called anything, and a room remembers a bounded number of them', () => {
  let s = start();
  s = runOp(s, 'join', { hand: 'constructor' }, env()).state;
  assert.deepEqual(s.hands.constructor, { by: { kind: 'guest' }, seen: s.seq });
  assert.deepEqual(runOp(s, 'get', { hand: 'toString' }, env()).answer.since, []);
  s = change(s, AI, { form: { twist: { degrees: 10 } } }, 1_001_000).state; // the AI mid-burst, and it looked longest ago
  for (let i = 0; i < MAX_HANDS + 6; i++) s = runOp(s, 'join', { hand: `guest:${i}` }, env(1_002_000)).state;
  assert.equal(Object.keys(s.hands).length, MAX_HANDS);
  assert.ok(Object.hasOwn(s.hands, AI.hand));
  assert.ok(Object.hasOwn(s.hands, `guest:${MAX_HANDS + 5}`));
  assert.ok(!Object.hasOwn(s.hands, 'constructor'));
});
test('of meta a room keeps what a link keeps: the name and a short description', () => {
  const big = 'n'.repeat(200_000);
  const json = { ...presets[0], meta: { name: 'Tall one', description: big, notes: big, id: 'abc', created: 1 } };
  const { state } = runOp(null, 'start', { ...AI, json, label: 'Started' }, env());
  assert.deepEqual(Object.keys(state.design.meta), ['name', 'description']);
  assert.equal(state.design.meta.name, 'Tall one');
  assert.equal(state.design.meta.description.length, 500);
  const later = change(state, AI, { meta: { notes: big, description: big }, form: { twist: { degrees: 10 } } }, 1_001_000).state;
  assert.equal(later.design.meta.notes, undefined);
  assert.ok(JSON.stringify(later).length < 20_000, `room is ${JSON.stringify(later).length} characters`);
});

// The final review's cases.

test('a by without a name keeps the name the hand has; a hand with no by at all is a guest', () => {
  const s = start();
  const got = runOp(s, 'get', { hand: AI.hand, by: { kind: 'ai' } }, env(1_001_000));
  assert.deepEqual(got.state.hands[AI.hand].by, { kind: 'ai', name: 'Claude' });
  assert.equal(got.state, s);   // nothing changed, so nothing to store
  const fresh = runOp(s, 'get', { hand: 'ai:new', by: { kind: 'ai' } }, env(1_001_000));
  assert.deepEqual(fresh.state.hands['ai:new'].by, { kind: 'ai' });
  assert.deepEqual(runOp(s, 'get', { hand: 'ai:none' }, env(1_001_000)).state.hands['ai:none'].by, { kind: 'guest' });
});
test('a room with many large drawings stays small enough to store, and the newest change can still be undone', () => {
  const d = normaliseDesign(presets[0]);
  const assets = {};
  for (let i = 0; i < 32; i++) {
    const cells = Array.from({ length: 64 * 64 }, (_, j) => '+0-'[(i + j * (i + 7)) % 3]).join('');
    assets[`user:big${i}`] = { kind: 'recipe', name: `Big ${i}`, recipe: { kind: 'bitmap', columns: 64, rows: 64, cells } };
  }
  let s = runOp(null, 'start', { ...AI, json: { ...d, assets }, label: 'Started' }, env()).state;
  assert.equal(Object.keys(s.design.assets).length, 32);
  const budget = STATE_BUDGET_CHARS;
  assert.ok(budget < MAX_STATE_CHARS);
  for (let i = 1; i <= 30; i++) {
    s = change(s, AI, { form: { twist: { degrees: i } } }, 1_000_000 + i * 61_000, { done: true }).state;
    assert.ok(JSON.stringify(s).length <= budget, `after change ${i}: ${JSON.stringify(s).length}`);
  }
  assert.ok(s.steps.at(-1).before && s.steps.at(-1).after);
  const u = runOp(s, 'undo', AI, env(1_000_000 + 31 * 61_000));
  assert.equal(u.answer.nothing, undefined);
  assert.equal(u.answer.design.form.twist.degrees, 29);
  assert.ok(JSON.stringify(u.state).length <= budget);
});
test('an undo that cannot be done says why', () => {
  let s = start();
  assert.deepEqual([runOp(s, 'undo', AI, env(1_000_500)).answer.nothing, runOp(s, 'undo', AI, env(1_000_500)).answer.why], [true, 'none']);
  for (let i = 0; i < KEEP_DESIGNS + 1; i++) s = change(s, AI, { form: { twist: { degrees: i + 1 } } }, 1_001_000 + i, { done: true }).state;
  for (let i = 0; i < KEEP_DESIGNS; i++) {
    const u = runOp(s, 'undo', AI, env(1_002_000 + i));
    assert.equal(u.answer.nothing, undefined, `undo ${i}`);
    s = u.state;
  }
  const last = runOp(s, 'undo', AI, env(1_003_000));
  assert.deepEqual([last.answer.nothing, last.answer.why], [true, 'too-old']);
});

// Slice 3: a second hand, a person's.
const ME = { hand: 'b:AAAAAAAAAAAAAAAAAAAAAA', by: { kind: 'person' } };
const YOU = { hand: 'b:BBBBBBBBBBBBBBBBBBBBBB', by: { kind: 'person' } };
const TWIST = 'form.twist.degrees';
const set = (s, who, fields, now, more = {}) => runOp(s, 'set', { ...who, fields, label: 'Twist', done: true, ...more }, env(now));
const kinds = (events) => events.map((e) => (e.t === 'closed' ? `closed ${e.step.id}` : e.t === 'change' ? `change ${e.step.id}` : e.t));

test('a person\'s change is a closed step that holds what it made, and says so', () => {
  const s = start();
  const r = set(s, ME, [{ path: TWIST, value: 30 }], 1_001_000);
  assert.deepEqual(r.answer, { seq: s.seq + 1, same: false });
  const step = r.state.steps.at(-1);
  assert.deepEqual([step.open, step.by.kind, step.summary, Boolean(step.after), step.before], [false, 'person', 'Twist', true, undefined]);
  assert.equal(r.state.design.form.twist.degrees, 30);
  assert.deepEqual(kinds(r.events), [`change ${step.id}`, `closed ${step.id}`]);
  const [changed, closed] = r.events;
  assert.deepEqual(changed.fields, [{ path: TWIST, value: 30 }]);
  assert.deepEqual([changed.seq, changed.hand, changed.step.open, changed.step.kind, changed.corrections], [s.seq + 1, ME.hand, false, 'burst', []]);
  assert.deepEqual([closed.step.hand, closed.step.parts, closed.step.lines, closed.step.after], [ME.hand, ['shape'], [{ part: 'shape', lines: ['Twist 0 → 30°'] }], undefined]);
});
test('a drag is one step: changes while it moves, closed when it ends', () => {
  let s = start();
  const events = [];
  for (const [i, done] of [false, false, false, true].entries()) {
    const r = set(s, ME, [{ path: TWIST, value: 10 * (i + 1) }], 1_001_000 + 250 * i, { done });
    s = r.state;
    events.push(...r.events);
  }
  assert.equal(s.steps.length, 2);
  assert.deepEqual(kinds(events), ['change 2', 'change 2', 'change 2', 'change 2', 'closed 2']);
  assert.deepEqual(s.steps[1].lines, [{ part: 'shape', lines: ['Twist 0 → 40°'] }]);
});
test('a change that is no list of fields is refused and the room stays as it was', () => {
  const s = start();
  for (const fields of ['x', [{ path: 'form.__proto__.x', value: 1 }], [{ path: 'assets.img:abc', value: {} }]]) {
    const r = set(s, ME, fields, 1_001_000);
    assert.deepEqual(r.answer, { error: 'bad-fields' });
    assert.equal(r.state, s);
    assert.deepEqual(r.events, []);
  }
  assert.equal({}.x, undefined);
});
test('a person\'s changes are not counted against the AI\'s rate, and one that changes nothing is the same', () => {
  let s = start();
  for (let i = 0; i < 40; i++) {
    const r = set(s, ME, [{ path: TWIST, value: i + 1 }], 1_001_000 + i);
    assert.equal(r.answer.same, false, `set ${i}`);
    s = r.state;
  }
  const same = set(s, ME, [{ path: TWIST, value: 40 }], 1_002_000);
  assert.deepEqual([same.answer, same.events, same.state.steps.length], [{ seq: s.seq, same: true }, [], s.steps.length]);
  // done on a change that changes nothing still ends the hand's open drag.
  const open = set(s, ME, [{ path: TWIST, value: 50 }], 1_003_000, { done: false });
  const ended = set(open.state, ME, [], 1_003_100);
  assert.deepEqual([ended.answer.same, kinds(ended.events), ended.state.steps.at(-1).open, ended.state.steps.at(-1).before], [true, [`closed ${open.state.steps.at(-1).id}`], false, undefined]);
});
test('a person\'s step in the middle of an AI\'s burst splits it (C70)', () => {
  let s = start();
  s = change(s, AI, { form: { twist: { degrees: 30 } } }, 1_001_000).state;
  const mine = set(s, ME, [{ path: 'base.hole.diameter', value: 20 }], 1_002_000);
  const again = change(mine.state, AI, { form: { twist: { degrees: 40 } } }, 1_003_000);
  assert.deepEqual(again.state.steps.map((x) => [x.by.kind, x.open]), [['ai', false], ['ai', false], ['person', false], ['ai', true]]);
  assert.deepEqual(kinds(mine.events), ['closed 2', 'change 3', 'closed 3']);
  assert.deepEqual(kinds(again.events), ['change 4']);
  assert.deepEqual([again.events[0].step.open, again.events[0].fields], [true, [{ path: TWIST, value: 40 }]]);
  // Two hands on different fields both win.
  assert.deepEqual([again.state.design.form.twist.degrees, again.state.design.base.hole.diameter], [40, 20]);
});
test('a quiet burst closes on the tick, and the alarm is set for it', () => {
  const s = change(start(), AI, { form: { twist: { degrees: 30 } } }, 1_001_000).state;
  assert.equal(nextAlarm(s), 1_001_000 + QUIET_MS + 1);
  const early = tick(s, 1_001_000 + 9_000);
  assert.equal(early.state, s);
  assert.deepEqual(early.events, []);
  const late = tick(s, 1_001_000 + QUIET_MS + 1);
  assert.deepEqual(kinds(late.events), ['closed 2']);
  assert.deepEqual([late.state.steps[1].open, Boolean(late.state.steps[1].before), late.state.touched], [false, true, s.touched]);
  assert.equal(s.steps[1].open, true);
  assert.equal(nextAlarm(late.state), late.state.touched + ROOM_LIFETIME_MS);
});
test('undo on a part takes back that part, and the Pattern\'s range follows the height (C45)', () => {
  let s = start();
  const H = s.design.form.height;
  s = change(s, AI, { form: { height: H + 30 }, pattern: { drawing: 'lib:knit@1' } }, 1_001_000, { done: true }).state;
  assert.equal(s.design.form.height, H + 30);
  const burst = s.steps.at(-1).id;
  const shape = runOp(s, 'undoStep', { ...ME, step: burst, parts: ['shape'] }, env(1_002_000));
  const d = shape.state.design;
  assert.equal(d.form.height, H);
  assert.deepEqual(d.form.profile.knots, start().design.form.profile.knots);
  assert.ok(d.pattern && d.pattern.toLayer <= Math.round(H / d.layers.layerHeightMm) && d.pattern.fromLayer >= 1 && d.pattern.toLayer >= d.pattern.fromLayer);
  const target = shape.state.steps.find((x) => x.id === burst);
  assert.deepEqual([target.undoneParts, target.undone], [['shape'], false]);
  const added = shape.state.steps.at(-1);
  assert.deepEqual([added.kind, added.summary, added.by.kind, added.open, added.parts], ['undo', 'Undo: Shape', 'person', false, ['shape', 'pattern']]);   // the range was re-fitted, and the step says so
  assert.deepEqual(shape.answer, { seq: s.seq + 1, step: burst, parts: ['shape'], undone: false, kept: [] });
  assert.deepEqual(kinds(shape.events), [`change ${added.id}`, `closed ${added.id}`]);

  const pattern = runOp(shape.state, 'undoStep', { ...ME, step: burst, parts: ['pattern'] }, env(1_003_000));
  assert.equal(pattern.state.design.pattern, null);
  assert.equal(pattern.state.steps.find((x) => x.id === burst).undone, true);
  assert.equal(pattern.state.steps.at(-1).summary, 'Undo: Pattern');
  const more = runOp(pattern.state, 'undoStep', { ...ME, step: burst }, env(1_004_000));
  assert.deepEqual(more.answer, { nothing: true, why: 'done', step: burst });
  assert.equal(more.state, pattern.state);
  // The AI's own undo has nothing left of that burst to take back.
  assert.equal(runOp(pattern.state, 'undo', AI, env(1_005_000)).answer.why, 'none');
});
test('the AI\'s layer height keeps the Pattern where it is, and so does undoing it alone (C45, #44)', () => {
  let s = start();
  s = change(s, AI, { pattern: { drawing: 'lib:knit@1', fromLayer: 10, toLayer: 25 } }, 1_001_000, { done: true }).state;
  s = change(s, AI, { layers: { layerHeightMm: 2.5 } }, 1_002_000, { done: true }).state;
  // Layers 10 to 25 at 5 mm and 19 to 50 at 2.5 mm both cover 45–125 mm.
  assert.deepEqual([s.design.pattern.fromLayer, s.design.pattern.toLayer], [19, 50]);
  const burst = s.steps.at(-1);
  assert.deepEqual(burst.parts, ['pattern', 'layers']);
  const u = runOp(s, 'undoStep', { ...ME, step: burst.id, parts: ['layers'] }, env(1_003_000));
  const d = u.state.design;
  assert.deepEqual([d.layers.layerHeightMm, d.pattern.fromLayer, d.pattern.toLayer], [5, 10, 25]);
  assert.deepEqual(u.state.steps.at(-1).parts, ['pattern', 'layers']);   // the range was re-fitted, and the step says so
});
test('undo of the Pattern and then of the layer height puts the Pattern back where it was before the step', () => {
  const range = (d) => [d.layers.layerHeightMm, d.pattern.fromLayer, d.pattern.toLayer];
  const begin = change(start(), AI, { pattern: { drawing: 'lib:knit@1', fromLayer: 10, toLayer: 25 } }, 1_001_000, { done: true }).state;
  assert.deepEqual(range(begin.design), [5, 10, 25]);   // 45–125 mm
  const undo = (s, step, part, now, who = ME) => runOp(s, 'undoStep', { ...who, step, parts: [part] }, env(now));
  // At 10 mm the pot has too few layers for 25 of them, so the undone Pattern is cut short until the layer height is back.
  for (const layerHeightMm of [2.5, 10]) {
    const s = change(begin, AI, { layers: { layerHeightMm } }, 1_002_000, { done: true }).state;
    const { id } = s.steps.at(-1);
    const pattern = undo(s, id, 'pattern', 1_003_000);
    const layers = undo(pattern.state, id, 'layers', 1_004_000);
    assert.deepEqual(range(layers.state.design), [5, 10, 25], `${layerHeightMm} mm`);
    assert.deepEqual([layers.answer.undone, layers.answer.kept], [true, []]);
    assert.deepEqual(layers.state.design, begin.design);
    // The AI's own undo of what is left does the same.
    assert.deepEqual(runOp(pattern.state, 'undo', AI, env(1_004_000)).state.design, begin.design, `${layerHeightMm} mm, the AI's undo`);
  }
  // A new height moves a Pattern that ran to the top.
  const s = change(begin, AI, { form: { height: 100 } }, 1_002_000, { done: true }).state;
  const { id } = s.steps.at(-1);
  assert.notDeepEqual(range(s.design), [5, 10, 25]);
  assert.deepEqual(undo(undo(s, id, 'pattern', 1_003_000).state, id, 'shape', 1_004_000).state.design, begin.design);
});
test('a Pattern moved by hand between the two undos keeps the place the hand gave it (C45)', () => {
  let s = change(start(), AI, { pattern: { drawing: 'lib:knit@1', fromLayer: 10, toLayer: 25 } }, 1_001_000, { done: true }).state;
  s = change(s, AI, { layers: { layerHeightMm: 2.5 } }, 1_002_000, { done: true }).state;
  const { id } = s.steps.at(-1);
  s = runOp(s, 'undoStep', { ...ME, step: id, parts: ['pattern'] }, env(1_003_000)).state;
  // By hand to layers 21 to 60 of 2.5 mm: 50–150 mm.
  s = set(s, ME, [{ path: 'pattern.fromLayer', value: 21 }, { path: 'pattern.toLayer', value: 60 }], 1_004_000).state;
  const d = runOp(s, 'undoStep', { ...ME, step: id, parts: ['layers'] }, env(1_005_000)).state.design;
  assert.deepEqual([d.layers.layerHeightMm, d.pattern.fromLayer, d.pattern.toLayer], [5, 11, 30]);
  // Moved before the first undo, onto the very layers it had before the step: 22.5–62.5 mm, and still the hand's.
  let t = change(start(), AI, { pattern: { drawing: 'lib:knit@1', fromLayer: 10, toLayer: 25 } }, 1_001_000, { done: true }).state;
  t = change(t, AI, { layers: { layerHeightMm: 2.5 } }, 1_002_000, { done: true }).state;
  t = set(t, ME, [{ path: 'pattern.fromLayer', value: 10 }, { path: 'pattern.toLayer', value: 25 }], 1_003_000).state;
  for (const [i, part] of ['pattern', 'layers'].entries()) t = runOp(t, 'undoStep', { ...ME, step: id, parts: [part] }, env(1_004_000 + i)).state;
  assert.deepEqual([t.design.layers.layerHeightMm, t.design.pattern.fromLayer, t.design.pattern.toLayer], [5, 6, 13]);
});
test('every undo order of a step puts the pot back as it was before it', () => {
  const orders = (parts) => (parts.length < 2 ? [parts] : parts.flatMap((p) => orders(parts.filter((x) => x !== p)).map((rest) => [p, ...rest])));
  // 45–125 mm on a pot of 170 mm.
  const begin = change(start(), AI, { form: { height: 170 }, layers: { layerHeightMm: 5 }, pattern: { drawing: 'lib:knit@1', fromLayer: 10, toLayer: 25 } }, 1_001_000, { done: true }).state;
  assert.deepEqual([begin.design.pattern.fromLayer, begin.design.pattern.toLayer], [10, 25]);
  const range = { fromLayer: 10, toLayer: 25 };
  const steps = [
    { layers: { layerHeightMm: 10 } },
    { layers: { layerHeightMm: 2.5 } },
    { form: { height: 100 } },
    { form: { height: 100 }, layers: { layerHeightMm: 10 } },
    // The AI repeats From and To itself, or one of them.
    { layers: { layerHeightMm: 2.5 }, pattern: range },
    { layers: { layerHeightMm: 10 }, pattern: range },
    { form: { height: 150 }, layers: { layerHeightMm: 2.5 }, pattern: range },
    { layers: { layerHeightMm: 2.5 }, pattern: { fromLayer: 10 } },
    { layers: { layerHeightMm: 2.5 }, pattern: { toLayer: 25 } },
    { pattern: null, layers: { layerHeightMm: 2.5 } },
  ];
  for (const partial of steps) {
    const made = change(begin, AI, partial, 1_002_000, { done: true }).state;
    const { id, parts } = made.steps.at(-1);
    for (const order of orders(parts)) {
      const said = `${JSON.stringify(partial)}: ${order.join(', ')}`;
      let s = made;
      for (const [i, part] of order.entries()) {
        const u = runOp(s, 'undoStep', { ...ME, step: id, parts: [part] }, env(1_003_000 + i));
        assert.deepEqual(u.answer.kept, [], said);
        s = u.state;
        // The AI's own undo of what is left does the same.
        if (i < order.length - 1) assert.deepEqual(runOp(s, 'undo', AI, env(1_004_000)).state.design, begin.design, `${said}, the AI's undo after ${part}`);
      }
      assert.deepEqual(s.design, begin.design, said);
    }
  }
});
test('undo of the layer height and the Pattern, in either order, leaves an end that a hand moved and puts the other back', () => {
  const begin = change(start(), AI, { pattern: { drawing: 'lib:knit@1', fromLayer: 10, toLayer: 25 } }, 1_001_000, { done: true }).state;
  const made = change(begin, AI, { layers: { layerHeightMm: 10 } }, 1_002_000, { done: true }).state;
  const { id } = made.steps.at(-1);
  const from = (s, value, now) => set(s, ME, [{ path: 'pattern.fromLayer', value }], now).state;
  const undo = (s, part, now) => runOp(s, 'undoStep', { ...ME, step: id, parts: [part] }, env(now));
  const ends = (u) => [u.state.design.pattern.fromLayer, u.state.design.pattern.toLayer, u.answer.kept];
  // Before both undos, to layer 3 of 10 mm: 20 mm, the start of layer 5 of 5 mm.
  const moved = from(made, 3, 1_003_000);
  assert.deepEqual(ends(undo(undo(moved, 'layers', 1_004_000).state, 'pattern', 1_005_000)), [5, 25, ['From']]);
  const pattern = undo(moved, 'pattern', 1_004_000);
  assert.deepEqual(pattern.answer.kept, ['From']);
  assert.deepEqual(ends(undo(pattern.state, 'layers', 1_005_000)), [5, 25, []]);
  // To moved to 70 mm, below From's old layer on 10 mm layers: the undone From stops at it, and is back with the layers.
  const low = set(made, ME, [{ path: 'pattern.toLayer', value: 7 }], 1_003_000).state;
  const stopped = undo(low, 'pattern', 1_004_000);
  assert.deepEqual(ends(stopped), [7, 7, ['To']]);
  assert.deepEqual(ends(undo(stopped.state, 'layers', 1_005_000)), [10, 14, []]);
  assert.deepEqual(ends(undo(undo(low, 'layers', 1_004_000).state, 'pattern', 1_005_000)), [10, 14, ['To']]);
  // Between the two.
  assert.deepEqual(ends(undo(from(undo(made, 'layers', 1_003_000).state, 3, 1_004_000), 'pattern', 1_005_000)), [3, 25, ['From']]);
  assert.deepEqual(ends(undo(from(undo(made, 'pattern', 1_003_000).state, 3, 1_004_000), 'layers', 1_005_000)), [5, 25, []]);
  // On thinner layers with From and To repeated, moved to 50–150 mm: that place stays.
  let s = change(begin, AI, { layers: { layerHeightMm: 2.5 }, pattern: { fromLayer: 10, toLayer: 25 } }, 1_002_000, { done: true }).state;
  // The Pattern undone on 2.5 mm layers stands at 22.5–62.5 mm; To moved to 40 mm is under From's old 45 mm, so From keeps its place.
  const thin = change(begin, AI, { layers: { layerHeightMm: 2.5 } }, 1_002_000, { done: true }).state;
  const near = set(undo(thin, 'pattern', 1_003_000).state, ME, [{ path: 'pattern.toLayer', value: 16 }], 1_004_000).state;
  assert.deepEqual(ends(undo(near, 'layers', 1_005_000)), [6, 8, []]);
  // Only From moved, to 15 mm: To is still the step's, so it goes back.
  assert.deepEqual(ends(undo(from(s, 7, 1_003_000), 'layers', 1_004_000)), [4, 25, []]);
  s = set(s, ME, [{ path: 'pattern.fromLayer', value: 21 }, { path: 'pattern.toLayer', value: 60 }], 1_003_000).state;
  assert.deepEqual(ends(undo(s, 'layers', 1_004_000)), [11, 30, []]);
});
test('undo names the ends of the Pattern that a hand moved, the same in every order, and only those the step set (C69)', () => {
  const step = (fromLayer, layerHeightMm) => {
    const begin = change(start(), AI, { form: { height: 170 }, layers: { layerHeightMm: 5 }, pattern: { drawing: 'lib:knit@1', fromLayer, toLayer: 25 } }, 1_001_000, { done: true }).state;
    return change(begin, AI, { layers: { layerHeightMm } }, 1_002_000, { done: true }).state;
  };
  const move = (s, end, value, now) => set(s, ME, [{ path: `pattern.${end}`, value }], now).state;
  const undo = (s, part, now) => runOp(s, 'undoStep', { ...ME, step: 3, parts: [part] }, env(now));
  // What each of the two undos names, with `between` done to the pot after the first.
  const named = (s, order, between = (x) => x) => {
    const first = undo(s, order[0], 1_004_000);
    return [first.answer.kept, undo(between(first.state), order[1], 1_006_000).answer.kept];
  };
  const LP = ['layers', 'pattern'];
  const PL = ['pattern', 'layers'];
  // 10 mm layers leave a From on layer 1 there: the step set only To, so a From moved by hand is not named.
  const foot = move(step(1, 10), 'fromLayer', 3, 1_003_000);
  assert.deepEqual([named(foot, LP), named(foot, PL)], [[[], []], [[], []]]);
  const later = (s) => move(s, 'fromLayer', 3, 1_005_000);
  assert.deepEqual([named(step(1, 10), LP, later), named(step(1, 10), PL, later)], [[[], []], [[], []]]);
  // A From and a To that the step did set: the one a hand moves between the undos is named, the other goes back.
  const top = (s) => move(s, 'toLayer', 30, 1_005_000);
  assert.deepEqual(named(step(10, 10), LP, top), [[], ['To']]);
  // On exactly its old number, 10, in other layers: another place on the pot, so it is named too.
  const same = move(step(10, 2.5), 'fromLayer', 10, 1_003_000);
  assert.deepEqual([named(same, LP), named(same, PL)], [[[], ['From']], [['From'], []]]);
  // After a step that left the layers alone its old number is its old place: it is back, and not named.
  const range = move(change(step(10, 5.5), AI, { pattern: { fromLayer: 3 } }, 1_002_500, { done: true }).state, 'fromLayer', step(10, 5.5).design.pattern.fromLayer, 1_003_000);
  assert.deepEqual(runOp(range, 'undoStep', { ...ME, step: 4, parts: ['pattern'] }, env(1_004_000)).answer.kept, []);
});
test('undo of a whole step, without parts, takes every part back and names them', () => {
  let s = start();
  const before = s.design;
  s = change(s, AI, { form: { height: before.form.height + 30 }, pattern: { drawing: 'lib:knit@1' } }, 1_001_000, { done: true }).state;
  const u = runOp(s, 'undoStep', { ...ME, step: s.steps.at(-1).id }, env(1_002_000));
  assert.deepEqual(u.state.design, before);
  assert.equal(u.state.steps.at(-1).summary, 'Undo: Shape, Pattern');
  assert.equal(u.answer.undone, true);
});
test('undo on a part leaves a field the person changed since (C69)', () => {
  let s = start();
  s = change(s, AI, { form: { twist: { degrees: 90 } }, base: { hole: { diameter: 20 } } }, 1_001_000, { done: true }).state;
  const burst = s.steps.at(-1).id;
  s = set(s, ME, [{ path: TWIST, value: 45 }], 1_002_000).state;
  const u = runOp(s, 'undoStep', { ...ME, step: burst, parts: ['shape'] }, env(1_003_000));
  assert.equal(u.state.design.form.twist.degrees, 45);
  assert.equal(u.state.design.base.hole.diameter, 20);
  assert.deepEqual(u.answer.kept, ['Twist']);
});
test('undo of a step that is not there, or that let its designs go, says so', () => {
  let s = start();
  assert.deepEqual(runOp(s, 'undoStep', { ...ME, step: 99 }, env(1_001_000)).answer, { error: 'no-step' });
  assert.deepEqual(runOp(s, 'undoStep', { ...ME, step: 1 }, env(1_001_000)).answer, { error: 'no-step' });
  assert.deepEqual(runOp(s, 'undoStep', { ...ME, step: 'x' }, env(1_001_000)).answer, { error: 'no-step' });
  s = set(s, ME, [{ path: TWIST, value: 45 }], 1_002_000).state;
  // A person's step keeps no `before` once closed: only the AI's work comes with an undo.
  const u = runOp(s, 'undoStep', { ...YOU, step: 2 }, env(1_003_000));
  assert.deepEqual(u.answer, { nothing: true, why: 'too-old', step: 2 });
  assert.equal(u.state.steps.length, s.steps.length);
});
test('the room says whether a browser has the pot open and whether an AI has been', () => {
  const mine = runOp(null, 'start', { ...ME, json: presets[0], label: 'Started in the app' }, env());
  assert.deepEqual(mine.events, []);
  let s = mine.state;
  const before = runOp(s, 'join', ME, env(1_000_100));
  assert.deepEqual([before.answer.ai, before.answer.last, before.answer.working, before.answer.missed], [false, { kind: 'person' }, null, []]);
  assert.equal(runOp(s, 'get', ME, { ...env(1_000_100), browsers: 1 }).answer.openInBrowser, true);
  assert.equal(runOp(s, 'get', ME, env(1_000_100)).answer.openInBrowser, false);
  const first = runOp(s, 'join', AI, env(1_000_200));
  assert.deepEqual(first.events, [{ t: 'ai' }]);
  const second = change(first.state, AI, { form: { twist: { degrees: 30 } } }, 1_000_300, { summary: 'A twist' });
  assert.deepEqual(kinds(second.events), ['change 2']);
  assert.deepEqual(second.events[0].corrections, []);
  s = second.state;
  const after = runOp(s, 'join', ME, env(1_000_400));
  assert.deepEqual([after.answer.ai, after.answer.last, after.answer.working], [true, { kind: 'ai', name: 'Claude' }, { id: 2, by: { kind: 'ai', name: 'Claude' }, summary: 'A twist' }]);
  // A room an AI started knows an AI from the start.
  assert.deepEqual(runOp(null, 'start', { ...AI, json: presets[0] }, env()).events, [{ t: 'ai' }]);
});
test('an AI\'s correction travels with its change, in words', () => {
  const r = change(start(), AI, { form: { height: 5000 } }, 1_001_000);
  assert.deepEqual(r.events[0].corrections, ['Asked Height 5000 mm, made 3000 mm: at most 3000 mm']);
  const closed = tick(r.state, 1_020_000).events[0].step;
  assert.deepEqual(closed.corrections, [{ path: 'form.height', text: 'Asked Height 5000 mm, made 3000 mm: at most 3000 mm' }]);
});
test('a hand that was away gets the steps it missed, oldest first, never its own', () => {
  let s = runOp(null, 'start', { ...ME, json: presets[0], label: 'Started in the app' }, env()).state;
  const seen = s.seq;
  s = change(s, AI, { form: { twist: { degrees: 30 } } }, 1_001_000, { summary: 'A twist', done: true }).state;
  s = set(s, ME, [{ path: 'base.hole.diameter', value: 20 }], 1_002_000).state;
  s = change(s, AI, { form: { twist: { degrees: 60 } } }, 1_003_000, { summary: 'More twist', done: true }).state;
  s = change(s, AI, { form: { twist: { degrees: 70 } } }, 1_004_000, { summary: 'Still at it' }).state;
  const back = runOp(s, 'join', { ...ME, seen }, env(1_005_000)).answer;
  assert.deepEqual(back.missed.map((m) => [m.summary, m.by.kind, m.after.form.twist.degrees, m.parts]), [['A twist', 'ai', 30, ['shape']], ['More twist', 'ai', 60, ['shape']]]);
  assert.equal(back.missed[1].after.base.hole.diameter, 20);
  assert.deepEqual(runOp(s, 'join', ME, env(1_005_000)).answer.missed, []);
  assert.deepEqual(runOp(s, 'join', { ...ME, seen: s.seq }, env(1_005_000)).answer.missed, []);
  assert.equal(runOp(s, 'join', { ...ME, seen: 'x' }, env(1_005_000)).answer.missed.length, 0);
});
test('person steps keep what a missed step needs, a bounded number of them', () => {
  let s = start();
  for (let i = 0; i < KEEP_DESIGNS + 5; i++) s = set(s, ME, [{ path: TWIST, value: i + 1 }], 1_001_000 + i).state;
  assert.equal(s.steps.filter((x) => x.after).length, KEEP_DESIGNS);
  assert.equal(s.steps.filter((x) => x.before).length, 0);
});
test('a pot picture without a browser\'s own says why it is the three-quarter view', () => {
  const s = start();
  const note = (kind, e) => runOp(s, 'picture', { ...AI, kind }, e).answer.pictures[0].note;
  assert.equal(note('pot', env()), 'No browser has this pot open, so this is the three-quarter view Vasecreator draws itself.');
  assert.equal(note('pot', { ...env(), browsers: 1 }), 'The 3D picture could not be made just now, so this is the three-quarter view Vasecreator draws itself.');
  assert.equal(note('side', { ...env(), browsers: 1 }), undefined);
});
// Issue #23: several pictures in one op, each drawn from one preview, in the order asked.
test('several pictures in one op come in the order asked, each once, with the marks they show', () => {
  let s = start();
  const many = runOp(s, 'picture', { ...AI, kinds: ['wall', 'front', 'pattern', 'front', 'top'] }, env()).answer;
  assert.deepEqual(many.pictures.map((p) => p.kind), ['wall', 'front', 'pattern', 'top']);
  // Among others, a pot without a drawing gets a note in the pattern's place, not an error.
  assert.deepEqual(many.pictures[2], { kind: 'pattern', note: 'This pot has no Pattern yet.' });
  for (const p of [many.pictures[0], many.pictures[1], many.pictures[3]]) assert.equal(p.image.data.length, 3 * p.image.width * p.image.height);
  // Brick bond's mortar rows hang free of the bricks under them for more than three bead
  // widths: a bridge, a warning since D115 (Knit's bridges were a note before, and are short).
  s = change(s, OTHER, { pattern: { drawing: 'lib:brick-bond@1', depthMm: 4 } }, 1_001_000).state;
  const marked = runOp(s, 'picture', { ...AI, kinds: ['front', 'pattern'] }, env(1_002_000)).answer;
  assert.deepEqual(marked.pictures.map((p) => p.kind), ['front', 'pattern']);
  assert.deepEqual(marked.marks.map((m) => [m.id, m.severity, m.colour]), [['support', 'warning', 'orange']]);
  assert.match(marked.marks[0].message, /bridges/);
  for (const kinds of [[], ['photo'], ['front', 7]]) assert.throws(() => runOp(s, 'picture', { ...AI, kinds }, env()), TypeError);
});
test('a drag\'s name comes with its end, also when the end changes nothing', () => {
  const open = set(start(), ME, [{ path: TWIST, value: 50 }], 1_001_000, { label: '', done: false });
  const ended = runOp(open.state, 'set', { ...ME, fields: [], label: 'Twist', done: true }, env(1_001_300));
  assert.deepEqual([ended.state.steps.at(-1).summary, ended.events[0].step.summary], ['Twist', 'Twist']);
});

// Final review M1: the person's own steps must not push the AI's work out of reach.
test('a burst stays undoable through twenty steps by another hand', () => {
  let s = runOp(null, 'start', { ...ME, json: presets[0], label: 'Started in the app' }, env()).state;
  const hole = s.design.base.hole.diameter;
  s = change(s, AI, { base: { hole: { diameter: 24 } } }, 1_001_000, { summary: 'A hole', done: true }).state;
  for (let i = 0; i < KEEP_DESIGNS + 5; i++) s = set(s, ME, [{ path: TWIST, value: i + 1 }], 1_002_000 + i).state;
  const u = runOp(s, 'undo', AI, env(1_003_000));
  assert.equal(u.answer.nothing, undefined, u.answer.why);
  assert.equal(u.answer.design.base.hole.diameter, hole);
  assert.equal(u.answer.design.form.twist.degrees, KEEP_DESIGNS + 5);
  // Still within the budget, and the person's own steps keep no more than before.
  assert.ok(JSON.stringify(s).length <= STATE_BUDGET_CHARS);
  assert.equal(s.steps.filter((x) => x.by.kind === 'person' && x.after).length, KEEP_DESIGNS);
});

// Cloudflare's limit on one stored value (slice 4): the net must hold even in the shape whose
// V8 serialisation is largest for its JSON, an array of short floats (2.25 bytes a character).
test('the last net fits the stored value limit, in V8\'s serialisation', async () => {
  const { serialize } = await import('node:v8');
  const shapes = [
    Array.from({ length: 50_000 }, () => 0.5),
    Array.from({ length: 50_000 }, () => -0.5),
    { s: '中'.repeat(50_000) },
    Array.from({ length: 20_000 }, () => ({ a: 0.5 })),
    Array.from({ length: 50_000 }, () => []),
  ];
  const worst = Math.max(...shapes.map((x) => serialize(x).length / JSON.stringify(x).length));
  assert.ok(worst <= 2.3, String(worst));
  assert.ok(MAX_STATE_CHARS * worst + 'room'.length < STORED_VALUE_BYTES, `${MAX_STATE_CHARS * worst}`);
  assert.equal(STORED_VALUE_BYTES, 8_000_000);
});
