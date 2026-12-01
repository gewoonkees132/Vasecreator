// The app's side of a room (store/room-sync.js) against the room's real rules
// in memory, and the socket shell (store/room-client.js) against a fake socket.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectRoom, PING_MS, RECONNECT_MS, roomUrl } from '../store/room-client.js';
import { SEND_EVERY_MS, createRoomSync } from '../store/room-sync.js';
import { createStore } from '../store/store.js';
import { DESIGN_VERSION, normaliseDesign, setHeight } from '../core/design.js';
import { PROTOCOL_VERSION, fieldsBetween } from '../core/wire.js';
import { QUIET_MS } from '../server/room.js';
import { memorySockets } from './support/memory-sockets.js';
import { library, presets } from './support/fixtures.js';

const TWIST = 'form.twist.degrees';
const pot = () => normaliseDesign(presets[0]);
const twistOf = (design) => design.form.twist.degrees;
const labels = (store) => store.history().map((s) => s.label).reverse();   // oldest first
const makers = (store) => store.history().map((s) => s.by.kind).reverse();
const same = (a, b) => assert.deepEqual(fieldsBetween(a, b), []);

// A room one browser started with its pot, joined and quiet.
function started() {
  const room = memorySockets({ library });
  const me = room.browser({ design: pot() });
  me.connect({ starts: true });
  room.deliver();
  return { room, me };
}

function joined(room) {
  const other = room.browser({ design: presets[1], hooks: { first: (design, { by }) => other.store.open(design, 'Opened: pot', { by }) } });
  other.connect();
  room.deliver();
  return other;
}

test('the hello carries both versions, and a welcome makes the room live', () => {
  const { room, me } = started();
  assert.deepEqual(me.sent[0], { t: 'hello', protocol: PROTOCOL_VERSION, version: DESIGN_VERSION, hand: me.hand, design: me.store.state.design });
  assert.deepEqual([me.sync.status, me.sync.seq, me.sync.ai, me.sync.working, me.sync.joined], ['live', 1, false, null, true]);
  assert.equal(room.state.steps[0].summary, 'Started in the app');
  assert.equal(me.store.history().length, 1);
  assert.deepEqual(me.events, [{ t: 'status' }]);
});
test('a person\'s change reaches the room as a person\'s step, and stays one step here', () => {
  const { room, me } = started();
  me.store.apply('Twist', (d) => { d.form.twist.degrees = 30; });
  room.deliver();
  assert.equal(twistOf(room.design), 30);
  const step = room.state.steps.at(-1);
  assert.deepEqual([step.by.kind, step.summary, step.open], ['person', 'Twist', false]);
  assert.deepEqual(labels(me.store), ['Start', 'Twist']);
  assert.equal(me.sync.seq, room.state.seq);
  assert.deepEqual(me.sent.filter((m) => m.t === 'set'), [{ t: 'set', fields: [{ path: TWIST, value: 30 }], label: 'Twist', done: true }]);
});
test('a joined link opens the room\'s pot through the first hook, marked with who made its last step', () => {
  const { room, me } = started();
  room.ai('change', { partial: { form: { twist: { degrees: 30 } } }, summary: 'A twist', done: true });
  room.deliver();
  const other = joined(room);
  same(other.store.state.design, room.design);
  assert.deepEqual(other.store.currentStep().by, { kind: 'ai', name: 'Claude' });
  assert.equal(other.sync.ai, true);
  assert.equal(other.sent.length, 1);   // nothing but the hello: the pot is the room's
  assert.equal(me.sync.ai, true);
});
test('an AI\'s change shows as it arrives and becomes one marked step when the burst closes', () => {
  const { room, me } = started();
  room.ai('change', { partial: { form: { twist: { degrees: 30 } } }, summary: 'A twist' });
  room.ai('change', { partial: { base: { hole: { diameter: 20 } } }, summary: 'A twist and a hole' });
  room.deliver();
  assert.deepEqual([twistOf(me.store.state.design), me.store.state.design.base.hole.diameter], [30, 20]);
  assert.equal(me.store.history().length, 1);
  assert.deepEqual(me.sync.working, { by: { kind: 'ai', name: 'Claude' }, summary: 'A twist and a hole' });
  assert.deepEqual(me.events.map((e) => e.t), ['status', 'status', 'working', 'working']);

  room.pass(QUIET_MS + 1);
  room.deliver();
  const step = me.store.currentStep();
  assert.deepEqual([step.label, step.by, step.parts, step.room], ['A twist and a hole', { kind: 'ai', name: 'Claude' }, ['shape', 'base'], { step: 2, mine: false }]);
  assert.equal(me.store.history().length, 2);
  assert.equal(me.sync.working, null);
  const closed = me.events.filter((e) => e.t === 'closed');
  assert.deepEqual(closed.map((e) => [e.step.id, e.mine, e.step.summary]), [[2, false, 'A twist and a hole']]);
  // Nothing of the AI's work went back to the room as this person's.
  assert.equal(me.sent.filter((m) => m.t === 'set').length, 0);
  same(me.store.state.design, room.design);
});
test('an AI\'s correction is kept on its step', () => {
  const { room, me } = started();
  room.ai('change', { partial: { form: { height: 5000 } }, summary: 'As tall as it goes', done: true });
  room.deliver();
  assert.deepEqual(me.store.currentStep().corrections, [{ path: 'form.height', text: 'Asked Height 5000 mm, made 3000 mm: at most 3000 mm' }]);
});
test('two browsers: one drags, the other gets one step marked guest and the same pot', () => {
  const { room, me } = started();
  const other = joined(room);
  const H = me.store.state.design.form.height;
  for (const add of [10, 20, 30]) {
    me.store.change('Height', (d) => setHeight(d, H + add));
    room.pass(SEND_EVERY_MS);
    room.deliver();
  }
  assert.equal(other.store.state.design.form.height, H + 30);
  assert.equal(other.store.history().length, 2);   // Start and the pot it opened: the drag is no step yet
  me.store.commit();
  room.deliver();
  assert.deepEqual([labels(other.store), makers(other.store)], [['Start', 'Opened: pot', 'Height'], ['person', 'guest', 'guest']]);
  assert.deepEqual(labels(me.store), ['Start', 'Height']);
  same(other.store.state.design, me.store.state.design);
  same(room.design, me.store.state.design);
  const mine = room.state.steps.at(-1);
  assert.deepEqual([mine.summary, mine.open, room.state.steps.length], ['Height', false, 2]);
});
test('a drag is sent at most every quarter second, and its end at once', () => {
  const { room, me } = started();
  const sets = () => me.sent.filter((m) => m.t === 'set');
  for (let i = 1; i <= 5; i++) {
    me.store.change('Twist', (d) => { d.form.twist.degrees = i; });
    room.deliver();
  }
  assert.deepEqual(sets().map((m) => [m.fields[0].value, m.done]), [[1, false]]);
  room.pass(SEND_EVERY_MS);
  room.deliver();
  assert.deepEqual(sets().map((m) => [m.fields[0].value, m.done]), [[1, false], [5, false]]);
  me.store.change('Twist', (d) => { d.form.twist.degrees = 6; });
  me.store.commit();
  room.deliver();
  assert.deepEqual(sets().at(-1), { t: 'set', fields: [{ path: TWIST, value: 6 }], label: 'Twist', done: true });
  assert.equal(room.state.steps.length, 2);
  assert.equal(room.state.steps[1].open, false);
});
test('a drag that ends where the room already is still closes its step there', () => {
  const { room, me } = started();
  me.store.change('Twist', (d) => { d.form.twist.degrees = 5; });
  room.deliver();
  assert.equal(room.state.steps.at(-1).open, true);
  me.store.commit();
  room.deliver();
  assert.equal(room.state.steps.at(-1).open, false);
  assert.deepEqual(me.sent.at(-1), { t: 'set', fields: [], label: 'Twist', done: true });
});
test('the person\'s step in the middle of an AI\'s burst splits it, here and in the room (C70)', () => {
  const { room, me } = started();
  room.ai('change', { partial: { form: { twist: { degrees: 30 } } }, summary: 'A twist' });
  room.deliver();
  me.store.apply('Hole', (d) => { d.base.hole.diameter = 20; });
  room.deliver();
  room.ai('change', { partial: { form: { twist: { degrees: 60 } } }, summary: 'More twist', done: true });
  room.deliver();
  assert.deepEqual([labels(me.store), makers(me.store)], [['Start', 'A twist', 'Hole', 'More twist'], ['person', 'ai', 'person', 'ai']]);
  const mine = me.store.history().find((s) => s.label === 'Hole');
  assert.deepEqual(mine.lines, [{ part: 'base', lines: ['Hole 0 → 20 mm'] }]);
  assert.deepEqual(room.state.steps.map((s) => s.by.kind), ['person', 'ai', 'person', 'ai']);
  same(me.store.state.design, room.design);
});
test('both set the same field in the same instant: everyone ends with the same value', () => {
  const { room, me } = started();
  const other = joined(room);
  me.store.apply('Twist', (d) => { d.form.twist.degrees = 10; });
  other.store.apply('Twist', (d) => { d.form.twist.degrees = 80; });
  room.ai('change', { partial: { form: { twist: { degrees: 45 } } }, summary: 'A twist', done: true });
  while (room.deliver()) room.pass(SEND_EVERY_MS);
  const value = twistOf(room.design);
  assert.equal(value, 80);   // the last to arrive
  assert.deepEqual([twistOf(me.store.state.design), twistOf(other.store.state.design)], [value, value]);
  same(me.store.state.design, room.design);
  same(other.store.state.design, room.design);
});
test('on different fields both hands win', () => {
  const { room, me } = started();
  me.store.apply('Twist', (d) => { d.form.twist.degrees = 10; });
  room.ai('change', { partial: { base: { hole: { diameter: 20 } } }, summary: 'A hole', done: true });
  room.deliver();
  assert.deepEqual([twistOf(room.design), room.design.base.hole.diameter], [10, 20]);
  same(me.store.state.design, room.design);
});
test('offline: the person\'s changes go up and the missed ones come down, none lost or doubled', () => {
  const { room, me } = started();
  me.disconnect();
  me.store.apply('Twist', (d) => { d.form.twist.degrees = 10; });
  me.store.apply('Hole', (d) => { d.base.hole.diameter = 20; });
  room.ai('change', { partial: { form: { plan: { footprint: 'rectangle' } } }, summary: 'Squared it', done: true });
  room.deliver();
  assert.equal(room.design.form.twist.degrees, 0);
  assert.deepEqual(labels(me.store), ['Start', 'Twist', 'Hole']);

  me.connect();
  assert.deepEqual(me.sent.at(-1), { t: 'hello', protocol: PROTOCOL_VERSION, version: DESIGN_VERSION, hand: me.hand, seen: 1 });
  room.deliver();
  assert.deepEqual([labels(me.store), makers(me.store)], [['Start', 'Twist', 'Hole', 'Squared it'], ['person', 'person', 'person', 'ai']]);
  assert.deepEqual(me.store.currentStep().room, { step: 2, mine: false });
  assert.deepEqual([twistOf(room.design), room.design.base.hole.diameter, room.design.form.plan.footprint], [10, 20, 'rectangle']);
  same(me.store.state.design, room.design);
  assert.deepEqual(room.state.steps.map((s) => s.by.kind), ['person', 'ai', 'person']);
  // Once more: nothing new comes down and nothing goes up.
  const sent = me.sent.length;
  me.disconnect();
  me.connect();
  room.deliver();
  assert.equal(me.store.history().length, 4);
  assert.equal(me.sent.length, sent + 1);
  assert.equal(room.state.steps.length, 3);
});
test('a change the room took but could not confirm before the line dropped is not doubled', () => {
  const { room, me } = started();
  me.store.apply('Twist', (d) => { d.form.twist.degrees = 10; });
  // The set reaches the room; the answer is lost with the connection.
  room.deliverToRoom();
  room.lose();
  me.disconnect();
  assert.equal(twistOf(room.design), 10);
  assert.equal(me.sync.seq, 1);
  me.connect();
  room.deliver();
  assert.equal(twistOf(room.design), 10);
  assert.equal(room.state.steps.length, 2);
  assert.deepEqual(labels(me.store), ['Start', 'Twist']);
  assert.equal(me.sent.filter((m) => m.t === 'set').length, 1);
  assert.equal(me.sync.seq, 2);
});
test('missed steps the room no longer holds arrive together as one step', () => {
  const { room, me } = started();
  me.disconnect();
  for (let i = 1; i <= 25; i++) room.ai('change', { partial: { form: { twist: { degrees: i } } }, summary: `Twist ${i}`, done: true });
  room.pass(61_000);
  room.ai('change', { partial: { base: { hole: { diameter: 20 } } }, summary: 'Still at it' });
  room.deliver();
  me.connect();
  room.deliver();
  // The room keeps the pots of its newest 20 bursts, the open one among them: the 19 closed ones each arrive
  // as their own step, the six before them inside the first, and the open one as "caught up".
  assert.deepEqual(labels(me.store), ['Start', ...Array.from({ length: 19 }, (_, i) => `Twist ${i + 7}`), 'Co-design: caught up']);
  assert.equal(me.store.history().at(-2).design.form.twist.degrees, 7);
  same(me.store.state.design, room.design);
  assert.deepEqual(me.sync.working, { by: { kind: 'ai', name: 'Claude' }, summary: 'Still at it' });
});
test('a missed message makes the app ask for the pot again, and that puts it right', () => {
  const { room, me } = started();
  room.ai('change', { partial: { form: { twist: { degrees: 30 } } }, summary: 'A twist', done: true });
  room.lose();
  room.ai('change', { partial: { base: { hole: { diameter: 20 } } }, summary: 'A hole', done: true });
  room.deliver();
  assert.ok(me.sent.some((m) => m.t === 'sync'));
  assert.equal(me.sent.filter((m) => m.t === 'sync').length, 1);
  same(me.store.state.design, room.design);
  assert.equal(me.sync.seq, room.state.seq);
  assert.equal(me.store.currentStep().by.kind, 'ai');
});
test('reload, gone, full and resting each stop the sending', () => {
  for (const status of ['reload', 'gone', 'full', 'resting']) {
    const { room, me } = started();
    me.sync.receive({ t: status });
    assert.equal(me.sync.status, status);
    assert.deepEqual(me.events.at(-1), { t: 'status' });
    const sent = me.sent.length;
    me.store.apply('Twist', (d) => { d.form.twist.degrees = 30; });
    room.pass(1000);
    assert.equal(me.sent.length, sent, status);
    assert.equal(twistOf(me.store.state.design), 30);   // designing goes on
  }
});
test('an old tab against a new server: it is told to reload and sends nothing', () => {
  const room = memorySockets({ library });
  const me = room.browser({ design: pot() });
  me.online = true;
  me.send({ ...me.sync.hello({ hand: me.hand, design: me.store.state.design }), protocol: 99 });
  room.deliver();
  assert.equal(me.sync.status, 'reload');
  assert.equal(room.state, null);
  // And a new tab against an old server reads the welcome's versions itself.
  const other = memorySockets({ library }).browser({ design: pot() });
  other.sync.receive({ t: 'welcome', protocol: 2, version: DESIGN_VERSION, seq: 1, design: pot(), ai: false, working: null, last: { kind: 'person' }, missed: [] });
  assert.equal(other.sync.status, 'reload');
});
test('undo in the top bar goes to the room as this person\'s change, labelled Undo', () => {
  const { room, me } = started();
  me.store.setFloor(me.store.currentStep().id);
  room.ai('change', { partial: { form: { twist: { degrees: 30 } } }, summary: 'A twist', done: true });
  room.deliver();
  me.store.undo();
  room.deliver();
  assert.deepEqual(me.sent.at(-1), { t: 'set', fields: [{ path: TWIST, value: 0 }], label: 'Undo', done: true });
  assert.equal(twistOf(room.design), 0);
  assert.deepEqual([room.state.steps.at(-1).by.kind, room.state.steps.at(-1).summary], ['person', 'Undo']);
  assert.equal(me.store.canUndo(), false);
  me.store.redo();
  room.deliver();
  assert.equal(me.sent.at(-1).label, 'Redo');
  assert.equal(twistOf(room.design), 30);
});
test('undo on a part of the AI\'s step comes back as a step of its own', () => {
  const { room, me } = started();
  const H = me.store.state.design.form.height;
  room.ai('change', { partial: { form: { height: H + 30 }, pattern: { drawing: 'lib:knit@1' } }, summary: 'Taller, knitted', done: true });
  room.deliver();
  const step = me.store.currentStep();
  me.sync.undo(step.room.step, ['shape']);
  assert.deepEqual(me.sent.at(-1), { t: 'undo', step: 2, parts: ['shape'] });
  room.deliver();
  assert.deepEqual(labels(me.store), ['Start', 'Taller, knitted', 'Undo: Shape']);
  const added = me.store.currentStep();
  assert.deepEqual([added.by.kind, added.design.form.height, Boolean(added.design.pattern)], ['person', H, true]);
  assert.deepEqual(me.events.filter((e) => e.t === 'undone'), [{ t: 'undone', step: 2, parts: ['shape'], kept: [] }]);
  same(me.store.state.design, room.design);
  assert.equal(me.sent.filter((m) => m.t === 'set').length, 0);
  // Too far back, or already done, is said in words by whoever listens.
  me.sync.undo(2, ['shape']);
  room.deliver();
  assert.deepEqual(me.events.at(-1), { t: 'undone', step: 2, parts: [], kept: [], why: 'done' });
});
test('the room asks for a picture and gets the app\'s own, or nothing', async () => {
  const room = memorySockets({ library });
  let picture = 'iVBORw0KGgoAAAANSUhEUg';
  const me = room.browser({ design: pot(), hooks: { picture: async () => picture } });
  me.connect({ starts: true });
  room.deliver();
  me.sync.receive({ t: 'picture?', id: 'p1' });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(me.sent.at(-1), { t: 'picture', id: 'p1', png: 'iVBORw0KGgoAAAANSUhEUg' });
  picture = null;
  const sent = me.sent.length;
  me.sync.receive({ t: 'picture?', id: 'p2' });
  await new Promise((resolve) => setTimeout(resolve, 0));
  // No picture is said at once (final review M8): the room need not wait out its three seconds.
  assert.deepEqual(me.sent.slice(sent), [{ t: 'picture', id: 'p2', png: null }]);
  picture = undefined;
  const failing = room.browser({ design: pot(), hooks: { picture: async () => { throw new Error('no renderer'); } } });
  failing.sync.receive({ t: 'picture?', id: 'p3' });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(failing.sent.at(-1), { t: 'picture', id: 'p3', png: null });
});
test('a message dropped for coming too fast is sent again a moment later', () => {
  const { room, me } = started();
  me.store.apply('Twist', (d) => { d.form.twist.degrees = 30; });
  room.lose();
  me.sync.receive({ t: 'slow' });
  room.pass(1000);
  room.deliver();
  assert.equal(twistOf(room.design), 30);
});
test('stop lets go of the store and clears the floor', () => {
  const { room, me } = started();
  me.store.apply('Hole', (d) => { d.base.hole.diameter = 20; });
  me.store.setFloor(me.store.currentStep().id);
  me.sync.stop();
  assert.equal(me.store.canUndo(), true);
  const sent = me.sent.length;
  me.store.apply('Twist', (d) => { d.form.twist.degrees = 30; });
  room.pass(1000);
  assert.equal(me.sent.length, sent);
});
test('a store that is in no room is not touched by any of this', () => {
  const store = createStore({ design: pot(), label: 'Start' });
  const sent = [];
  const sync = createRoomSync({ store, send: (m) => sent.push(m), now: () => 0 });
  store.apply('Twist', (d) => { d.form.twist.degrees = 30; });
  assert.deepEqual([sent, sync.status], [[], 'joining']);
});

// The socket shell.
class FakeSocket {
  static made = [];
  constructor(url) {
    this.url = url;
    this.sent = [];
    this.listeners = {};
    this.readyState = 0;
    FakeSocket.made.push(this);
  }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  emit(type, event = {}) { for (const fn of this.listeners[type] ?? []) fn(event); }
  send(text) {
    (this.raw ??= []).push(text);
    if (text !== 'ping') this.sent.push(JSON.parse(text));
  }
  close() { this.readyState = 3; this.closed = true; }
  open() { this.readyState = 1; this.emit('open'); }
  drop() { this.readyState = 3; this.emit('close', { code: 1006 }); }
}

function client() {
  FakeSocket.made = [];
  const store = createStore({ design: pot(), label: 'Start' });
  const timers = [];
  // The ping's own timers, apart from the waits before a new try.
  const beats = [];
  const sync = createRoomSync({ store, send: (m) => socket().send(JSON.stringify(m)), now: () => 0, setTimer: () => 0 });
  const socket = () => FakeSocket.made.at(-1);
  const states = [];
  const room = connectRoom({
    url: 'wss://example.test/v2/room/abc', sync, hello: () => ({ hand: 'b:AAAAAAAAAAAAAAAAAAAAAA', design: store.state.design }),
    WebSocketImpl: FakeSocket, setTimer: (fn, ms) => { (ms === PING_MS ? beats : timers).push({ fn, ms }); return timers.length; },
  });
  room.on(() => states.push(room.state));
  const welcome = { t: 'welcome', protocol: PROTOCOL_VERSION, version: DESIGN_VERSION, seq: 1, design: store.state.design, ai: false, working: null, last: { kind: 'person' }, missed: [] };
  return { store, sync, room, socket, timers, beats, states, welcome, fire: () => timers.shift().fn() };
}

test('the room\'s address is beside the app\'s own, as a socket', () => {
  assert.equal(roomUrl('https://vasecreator.com/v2/', 'k7m2'), 'wss://vasecreator.com/v2/room/k7m2');
  assert.equal(roomUrl('https://vasecreator.com/v2/index.html?x=1#with=k7m2', 'k7m2'), 'wss://vasecreator.com/v2/room/k7m2');
  assert.equal(roomUrl('http://localhost:8787/', 'k7m2'), 'ws://localhost:8787/room/k7m2');
});
test('the socket says hello with the pot when it opens, and passes messages on', () => {
  const c = client();
  assert.deepEqual([c.room.state, c.socket().url], ['connecting', 'wss://example.test/v2/room/abc']);
  c.socket().open();
  assert.equal(c.room.state, 'open');
  assert.deepEqual(Object.keys(c.socket().sent[0]).sort(), ['design', 'hand', 'protocol', 't', 'version']);
  c.socket().emit('message', { data: JSON.stringify(c.welcome) });
  assert.equal(c.sync.status, 'live');
  c.socket().emit('message', { data: 'not json' });
  c.socket().emit('message', { data: new ArrayBuffer(4) });
  assert.equal(c.sync.status, 'live');
});
test('a dropped socket is tried again after 1, 2, 5, 10 and then every 30 seconds', () => {
  const c = client();
  const delays = [];
  for (let i = 0; i < 6; i++) {
    c.socket().drop();
    assert.equal(c.room.state, 'offline');
    delays.push(c.timers[0].ms);
    c.fire();
    assert.equal(c.room.state, 'connecting');
  }
  assert.deepEqual(delays, RECONNECT_MS.concat(30_000).slice(0, 6));
  assert.deepEqual(delays, [1000, 2000, 5000, 10_000, 30_000, 30_000]);
  assert.equal(FakeSocket.made.length, 7);
});
test('once it has been live, a reconnect says what it has seen and not the pot, and the waits start over', () => {
  const c = client();
  c.socket().drop();
  c.fire();
  c.socket().drop();
  c.fire();
  c.socket().open();
  c.socket().emit('message', { data: JSON.stringify(c.welcome) });
  c.socket().drop();
  assert.equal(c.timers[0].ms, 1000);
  c.fire();
  c.socket().open();
  assert.deepEqual(c.socket().sent[0], { t: 'hello', protocol: PROTOCOL_VERSION, version: DESIGN_VERSION, hand: 'b:AAAAAAAAAAAAAAAAAAAAAA', seen: 1 });
  assert.equal(c.sync.status, 'joining');
});
test('gone, reload and full end it for good; so does close', () => {
  for (const t of ['gone', 'reload', 'full']) {
    const c = client();
    c.socket().open();
    c.socket().emit('message', { data: JSON.stringify({ t }) });
    c.socket().drop();
    assert.deepEqual([c.timers.length, c.room.state, c.sync.status], [0, 'offline', t]);
  }
  const c = client();
  c.socket().open();
  c.room.close();
  assert.equal(c.socket().closed, true);
  c.socket().drop();
  assert.equal(c.timers.length, 0);
});

// Found by the final review.
test('two tabs with one hand: a change by one is the other\'s to take, once, and nothing goes round', () => {
  const { room, me } = started();
  const other = room.browser({ design: me.store.state.design });
  other.hand = me.hand;
  other.connect();
  room.deliver();
  // A storm would never end inside deliver(): cut the lines when it starts.
  for (const b of [me, other]) {
    const push = b.sent.push.bind(b.sent);
    b.sent.push = (m) => {
      if (me.sent.length + other.sent.length > 40) me.online = other.online = false;
      return push(m);
    };
  }
  me.store.apply('Twist', (d) => { d.form.twist.degrees = 30; });
  room.deliver();
  assert.deepEqual([me.sent.filter((m) => m.t === 'set').length, other.sent.filter((m) => m.t === 'set').length], [1, 0]);
  assert.deepEqual([twistOf(room.design), twistOf(me.store.state.design), twistOf(other.store.state.design)], [30, 30, 30]);
  assert.equal(room.state.steps.length, 2);
  assert.deepEqual([labels(other.store), makers(other.store)], [['Start', 'Twist'], ['person', 'guest']]);
  assert.deepEqual(labels(me.store), ['Start', 'Twist']);
  // And the other way, a drag: still one step each side.
  other.store.change('Hole', (d) => { d.base.hole.diameter = 20; });
  room.pass(SEND_EVERY_MS);
  room.deliver();
  other.store.commit();
  room.deliver();
  assert.deepEqual([labels(me.store), makers(me.store)], [['Start', 'Twist', 'Hole'], ['person', 'person', 'guest']]);
  assert.equal(room.state.steps.length, 3);
  same(me.store.state.design, room.design);
  same(other.store.state.design, room.design);
});
test('a change the room took unconfirmed, and then the same field changed again offline: the newest goes up, as the person\'s', () => {
  const { room, me } = started();
  me.store.apply('Twist', (d) => { d.form.twist.degrees = 20; });
  room.deliverToRoom();
  room.lose();
  me.disconnect();
  me.store.apply('Twist', (d) => { d.form.twist.degrees = 50; });
  // Meanwhile an AI's step, whose pot holds this browser's own 20.
  room.ai('change', { partial: { base: { hole: { diameter: 20 } } }, summary: 'A hole', done: true });
  me.connect();
  room.deliver();
  assert.deepEqual([twistOf(room.design), twistOf(me.store.state.design)], [50, 50]);
  assert.deepEqual([labels(me.store), makers(me.store)], [['Start', 'Twist', 'Twist', 'A hole'], ['person', 'person', 'person', 'ai']]);
  assert.deepEqual(room.state.steps.map((s) => s.by.kind), ['person', 'person', 'ai', 'person']);
  same(me.store.state.design, room.design);
});
test('the line drops in the middle of a drag and comes back: the drag is one step of the person\'s, with no one else\'s', () => {
  const { room, me } = started();
  me.store.change('Twist', (d) => { d.form.twist.degrees = 20; });
  room.pass(SEND_EVERY_MS);
  room.deliverToRoom();
  assert.equal(twistOf(room.design), 20);
  room.lose();
  me.disconnect();
  me.store.change('Twist', (d) => { d.form.twist.degrees = 50; });
  me.connect();
  room.deliver();
  me.store.commit();
  room.pass(SEND_EVERY_MS);
  room.deliver();
  assert.deepEqual([twistOf(room.design), twistOf(me.store.state.design)], [50, 50]);
  assert.deepEqual([labels(me.store), makers(me.store)], [['Start', 'Twist'], ['person', 'person']]);
});
test('a line that stays open but carries nothing is found by a ping, and dialled again', () => {
  const c = client();
  c.socket().open();
  c.socket().emit('message', { data: JSON.stringify(c.welcome) });
  const beat = () => c.beats.shift().fn();
  const first = c.socket();
  beat();
  assert.equal(first.raw.at(-1), 'ping');
  // The room's own answer is no message for the sync, and keeps the line.
  first.emit('message', { data: 'pong' });
  beat();
  assert.deepEqual([c.room.state, first.closed, first.raw.filter((t) => t === 'ping').length], ['open', undefined, 2]);
  // Nothing came back by the next beat: the line is dead, whatever the socket says.
  beat();
  assert.deepEqual([c.room.state, first.closed], ['offline', true]);
  assert.equal(c.timers.at(-1).ms, RECONNECT_MS[0]);
  c.timers.pop().fn();
  assert.notEqual(c.socket(), first);
  c.socket().open();
  assert.equal(c.socket().sent[0].seen, 1);
  // The old socket's late close changes nothing.
  first.drop();
  assert.equal(c.room.state, 'open');
});

// A pot started from the app comes under the limit on new pots (C107, final review M4).
test('the room\'s address asks to start a room only when told to', () => {
  assert.equal(roomUrl('https://vasecreator.com/v2/', 'k7m2', { start: true }), 'wss://vasecreator.com/v2/room/k7m2?start=1');
  assert.equal(roomUrl('https://vasecreator.com/v2/?x=1#with=k7m2', 'k7m2', { start: true }), 'wss://vasecreator.com/v2/room/k7m2?start=1');
  assert.equal(roomUrl('https://vasecreator.com/v2/', 'k7m2', { start: false }), 'wss://vasecreator.com/v2/room/k7m2');
  assert.equal(roomUrl('https://vasecreator.com/v2/', 'k7m2', {}), 'wss://vasecreator.com/v2/room/k7m2');
});
test('the socket asks to start exactly while its hello carries the pot', () => {
  FakeSocket.made = [];
  const store = createStore({ design: pot(), label: 'Start' });
  const timers = [];
  const socket = () => FakeSocket.made.at(-1);
  const sync = createRoomSync({ store, send: (m) => socket().send(JSON.stringify(m)), now: () => 0, setTimer: () => 0 });
  let design = store.state.design;
  connectRoom({
    url: ({ start }) => roomUrl('https://example.test/v2/', 'abc', { start }), sync,
    hello: () => ({ hand: 'b:AAAAAAAAAAAAAAAAAAAAAA', design }),
    WebSocketImpl: FakeSocket, setTimer: (fn, ms) => { if (ms !== PING_MS) timers.push(fn); return timers.length; },
  });
  assert.equal(socket().url, 'wss://example.test/v2/room/abc?start=1');
  socket().drop();
  timers.shift()();
  assert.equal(socket().url, 'wss://example.test/v2/room/abc?start=1', 'a try before the welcome still starts');
  socket().open();
  assert.ok(socket().sent[0].design);
  const welcome = { t: 'welcome', protocol: PROTOCOL_VERSION, version: DESIGN_VERSION, seq: 1, design: store.state.design, ai: false, working: null, last: { kind: 'person' }, missed: [] };
  socket().emit('message', { data: JSON.stringify(welcome) });
  socket().drop();
  timers.shift()();
  assert.equal(socket().url, 'wss://example.test/v2/room/abc', 'after the welcome it only joins');
  socket().open();
  assert.equal('design' in socket().sent[0], false);
  // A page that joins a link sends no pot, so it never asks to start.
  FakeSocket.made = [];
  design = undefined;
  const sync2 = createRoomSync({ store, send: () => {}, now: () => 0, setTimer: () => 0 });
  connectRoom({ url: ({ start }) => roomUrl('https://example.test/v2/', 'abc', { start }), sync: sync2, hello: () => ({ hand: 'b:AAAAAAAAAAAAAAAAAAAAAA', design }), WebSocketImpl: FakeSocket, setTimer: () => 0 });
  assert.equal(socket().url, 'wss://example.test/v2/room/abc');
});
