// The co-design session (ui/codesign-session.js): what the Co-design card,
// the notice and main.js see of a room. Against a fake socket; the rules of
// the conversation itself are in test/room-sync.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONNECT_WAIT_MS, HAND_KEY, ROOM_KEY, createCodesign } from '../ui/codesign-session.js';
import { WORDS } from '../ui/codesign-words.js';
import { createStore } from '../store/store.js';
import { DESIGN_VERSION, normaliseDesign } from '../core/design.js';
import { PROTOCOL_VERSION, fieldsBetween } from '../core/wire.js';
import { HAND_RE } from '../server/sockets.js';
import { presets } from './support/fixtures.js';
import { hashText } from '../core/raster.js';

const pot = () => normaliseDesign(presets[0]);
const AI = { kind: 'ai', name: 'Claude' };

class FakeSocket {
  static made = [];
  constructor(url) {
    this.url = url;
    this.sent = [];
    this.listeners = {};
    FakeSocket.made.push(this);
  }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  emit(type, event = {}) { for (const fn of this.listeners[type] ?? []) fn(event); }
  send(text) { this.sent.push(JSON.parse(text)); }
  close() { this.closed = true; }
  open() { this.emit('open'); }
  drop() { this.emit('close', { code: 1006 }); }
  say(message) { this.emit('message', { data: JSON.stringify(message) }); }
}

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), map };
}

function session({ storage = memoryStorage(), design = pot() } = {}) {
  FakeSocket.made = [];
  const store = createStore({ design, label: 'Start' });
  const said = [];
  const opened = [];
  const timers = [];
  const codesign = createCodesign({
    store,
    openDesign(d, name, { by }) {
      opened.push([name, by]);
      store.open(d, `Opened: ${name}`, { by });
    },
    say: (text) => said.push(text),
    base: 'https://vasecreator.com/v2/',
    storage,
    WebSocketImpl: FakeSocket,
    setTimer: (fn, ms) => { const t = { fn, ms }; timers.push(t); return t; },
    now: () => 0,
  });
  const events = [];
  codesign.subscribe((event) => events.push(event.t));
  const socket = () => FakeSocket.made.at(-1);
  const welcome = (over = {}) => ({ t: 'welcome', protocol: PROTOCOL_VERSION, version: DESIGN_VERSION, seq: 1, design: store.state.design, ai: false, working: null, last: { kind: 'person' }, missed: [], ...over });
  const fire = (ms) => { for (const t of timers.splice(0).filter((x) => x.ms === ms || (timers.push(x), false))) t.fn(); };
  return { store, codesign, said, opened, events, socket, welcome, storage, timers, fire };
}

test('off until asked: no socket, nothing stored, nothing said', () => {
  const s = session();
  assert.deepEqual(s.codesign.state, { room: null, link: null, status: 'off', working: false, whole: false, usesImage: false });
  assert.deepEqual([FakeSocket.made.length, s.storage.map.size, s.said], [0, 0, []]);
});
test('start: a new pot on the server, its link, and the wait for an AI', async () => {
  const s = session();
  const done = s.codesign.start();
  const { room, link, status } = s.codesign.state;
  assert.match(room, /^[A-Za-z0-9_-]{22}$/);
  assert.deepEqual([link, status, s.socket().url], [`https://vasecreator.com/v2/#with=${room}`, 'connecting', `wss://vasecreator.com/v2/room/${room}?start=1`]);
  s.socket().open();
  const hello = s.socket().sent[0];
  assert.deepEqual([hello.t, hello.protocol, hello.version, fieldsBetween(hello.design, s.store.state.design)], ['hello', PROTOCOL_VERSION, DESIGN_VERSION, []]);
  assert.match(hello.hand, HAND_RE);
  s.socket().say(s.welcome());
  assert.equal(await done, 'started');
  assert.equal(s.codesign.state.status, 'waiting');
  s.socket().say({ t: 'ai' });
  assert.equal(s.codesign.state.status, 'joined');
  // The tab remembers its pot and its hand over a reload (C87, C88); undo stops at the step it started from.
  assert.equal(JSON.parse(s.storage.getItem(ROOM_KEY)).room, room);
  assert.equal(s.storage.getItem(HAND_KEY), hello.hand);
  assert.equal(s.store.canUndo(), false);
  assert.equal(s.opened.length, 0);
});
test('start without a server: not available, and the app as it was', async () => {
  const s = session();
  const done = s.codesign.start();
  s.socket().drop();
  assert.equal(await done, 'unavailable');
  assert.deepEqual(s.codesign.state, { room: null, link: null, status: 'unavailable', working: false, whole: false, usesImage: false });
  assert.deepEqual([s.storage.getItem(ROOM_KEY), s.timers.filter((t) => t.ms !== CONNECT_WAIT_MS).length], [null, 0]);
  s.store.apply('Twist', (d) => { d.form.twist.degrees = 30; });
  assert.equal(s.store.canUndo(), true);
  // A socket that opens and then says nothing is not available either.
  const again = s.codesign.start();
  s.socket().open();
  s.fire(CONNECT_WAIT_MS);
  assert.equal(await again, 'unavailable');
  assert.equal(s.socket().closed, true);
});
test('a second start while one is on is the same one', async () => {
  const s = session();
  const first = s.codesign.start();
  const room = s.codesign.state.room;
  const second = s.codesign.start();
  assert.equal(FakeSocket.made.length, 1);
  s.socket().open();
  s.socket().say(s.welcome());
  assert.deepEqual([await first, await second, s.codesign.state.room], ['started', 'started', room]);
});
test('join: the room\'s pot opens with who made its last step, drawn whole until the person\'s first change (C98)', async () => {
  const s = session({ design: normaliseDesign(presets[1]) });
  const done = s.codesign.join('k7m2fq9xd0a1b2c3d4e5f6');
  // A link joins a room that is there: it never asks to start one (C107).
  assert.equal(s.socket().url, 'wss://vasecreator.com/v2/room/k7m2fq9xd0a1b2c3d4e5f6');
  s.socket().open();
  assert.equal(s.socket().sent[0].design, undefined);
  s.socket().say(s.welcome({ design: pot(), ai: true, last: AI }));
  assert.equal(await done, 'joined');
  assert.deepEqual(s.opened, [[pot().meta.name, AI]]);
  assert.deepEqual([s.codesign.state.status, s.codesign.state.whole, s.codesign.state.link], ['joined', true, 'https://vasecreator.com/v2/#with=k7m2fq9xd0a1b2c3d4e5f6']);
  assert.deepEqual(s.store.currentStep().by, AI);
  assert.equal(s.store.canUndo(), false);   // never back into the pot that was open before
  s.store.apply('Twist', (d) => { d.form.twist.degrees = 30; });
  assert.equal(s.codesign.state.whole, false);
  assert.equal(s.store.canUndo(), true);
});
test('join: a link that has ended, and a server that is not there', async () => {
  const gone = session();
  const a = gone.codesign.join('k7m2fq9xd0a1b2c3d4e5f6');
  gone.socket().open();
  gone.socket().say({ t: 'gone' });
  assert.equal(await a, 'gone');
  assert.deepEqual([gone.codesign.state.room, gone.codesign.state.status, gone.storage.getItem(ROOM_KEY), gone.opened.length], [null, 'gone', null, 0]);
  const down = session();
  const b = down.codesign.join('k7m2fq9xd0a1b2c3d4e5f6');
  down.socket().drop();
  assert.equal(await b, 'unavailable');
  assert.equal(down.codesign.state.status, 'unavailable');
});
test('a reload comes back to its pot without a new step when nothing changed meanwhile', async () => {
  const before = session();
  const started = before.codesign.start();
  before.socket().open();
  before.socket().say(before.welcome());
  await started;
  before.codesign.pageHidden();
  const s = session({ storage: before.storage, design: before.store.state.design });
  const steps = s.store.history().length;
  assert.equal(await Promise.race([s.codesign.resume(), Promise.resolve('pending')]), 'pending');
  assert.equal(s.codesign.state.room, before.codesign.state.room);
  s.socket().open();
  assert.equal(s.socket().sent[0].hand, before.socket().sent[0].hand);
  s.socket().say(s.welcome({ ai: true, last: AI }));
  assert.deepEqual([s.store.history().length, s.opened.length, s.codesign.state.status, s.codesign.state.whole], [steps, 0, 'joined', false]);
  // Nothing remembered: resume does nothing.
  const fresh = session();
  assert.equal(await fresh.codesign.resume(), 'none');
  assert.equal(FakeSocket.made.length, 0);
  // What is remembered but is no room is forgotten.
  const odd = session({ storage: memoryStorage({ [ROOM_KEY]: '{"room":"<script>"}' }) });
  assert.equal(await odd.codesign.resume(), 'none');
  assert.equal(odd.storage.getItem(ROOM_KEY), null);
});
test('the status follows the line: lost while it is down, back when it is up', async () => {
  const s = session();
  const done = s.codesign.start();
  s.socket().open();
  s.socket().say(s.welcome({ ai: true }));
  await done;
  s.socket().drop();
  assert.equal(s.codesign.state.status, 'lost');
  const asTheRoomHasIt = s.store.state.design;
  s.store.apply('Twist', (d) => { d.form.twist.degrees = 30; });   // designing goes on
  s.fire(1000);
  assert.equal(s.codesign.state.status, 'lost');
  s.socket().open();
  assert.deepEqual([s.socket().sent[0].seen, s.socket().sent[0].design], [1, undefined]);
  s.socket().say(s.welcome({ ai: true, design: asTheRoomHasIt }));
  assert.equal(s.codesign.state.status, 'joined');
  assert.deepEqual(s.socket().sent.at(-1), { t: 'set', fields: [{ path: 'form.twist.degrees', value: 30 }], label: 'Twist', done: true });
  for (const t of ['resting', 'reload']) {
    s.socket().say({ t });
    assert.equal(s.codesign.state.status, t);
    if (t === 'resting') s.socket().say(s.welcome({ ai: true, seq: 2, design: s.store.state.design }));
  }
});
test('stop leaves the pot and its history here, forgets the link and frees undo', async () => {
  const s = session();
  const done = s.codesign.start();
  s.socket().open();
  s.socket().say(s.welcome());
  await done;
  s.store.apply('Twist', (d) => { d.form.twist.degrees = 30; });
  const steps = s.store.history().length;
  s.codesign.stop();
  assert.deepEqual(s.codesign.state, { room: null, link: null, status: 'off', working: false, whole: false, usesImage: false });
  assert.deepEqual([s.socket().closed, s.storage.getItem(ROOM_KEY), s.store.history().length, s.said], [true, null, steps, []]);
  s.store.undo();
  s.store.undo();
  assert.equal(s.store.currentStep().label, 'Start');
  const sent = s.socket().sent.length;
  s.store.apply('Hole', (d) => { d.base.hole.diameter = 20; });
  assert.equal(s.socket().sent.length, sent);
});
test('opening another design leaves co-design and says so (spec §7.9)', async () => {
  const s = session();
  const done = s.codesign.start();
  s.socket().open();
  s.socket().say(s.welcome());
  await done;
  s.codesign.stop('left');
  assert.deepEqual([s.said, s.codesign.state.status], [[WORDS.left], 'off']);
  // Not in co-design: nothing to leave, nothing to say.
  s.codesign.stop('left');
  assert.equal(s.said.length, 1);
});
test('the AI at work, its step and an undo reach whoever listens; the pot is drawn whole meanwhile', async () => {
  const s = session();
  const done = s.codesign.start();
  s.socket().open();
  s.socket().say(s.welcome());
  await done;
  s.events.length = 0;
  const step = { id: 2, by: AI, kind: 'burst', summary: 'A twist', open: true };
  s.socket().say({ t: 'ai' });
  s.socket().say({ t: 'change', seq: 2, mine: false, step, fields: [{ path: 'form.twist.degrees', value: 30 }], corrections: [] });
  assert.deepEqual([s.codesign.state.working, s.store.state.design.form.twist.degrees], [true, 30]);
  s.codesign.showWhole(true);
  assert.equal(s.codesign.state.whole, true);
  s.socket().say({ t: 'closed', mine: false, step: { id: 2, by: AI, kind: 'burst', summary: 'A twist', parts: ['shape'], lines: [{ part: 'shape', lines: ['Twist 0 → 30°'] }], corrections: [] } });
  assert.equal(s.codesign.state.working, false);
  assert.ok(s.events.includes('closed') && s.events.includes('state'));
  s.codesign.undo(2, ['shape']);
  assert.deepEqual(s.socket().sent.at(-1), { t: 'undo', step: 2, parts: ['shape'] });
  s.socket().say({ t: 'undone', step: 2, parts: ['shape'], kept: [] });
  assert.equal(s.events.at(-1), 'undone');
  s.codesign.showWhole(false);
  assert.equal(s.codesign.state.whole, false);
});
test('a pot with an image says so, and the page going away closes the line', async () => {
  const design = pot();
  design.assets = { ...design.assets, 'img:0123456789abcdef': { kind: 'image', name: 'x' } };
  const s = session({ design });
  assert.equal(s.codesign.state.usesImage, true);
  const done = s.codesign.start();
  s.socket().open();
  s.socket().say(s.welcome());
  await done;
  s.codesign.pageHidden();
  assert.equal(s.socket().closed, true);
  // The pot is still remembered: the next page load comes back to it.
  assert.notEqual(s.storage.getItem(ROOM_KEY), null);
});

// Found by the final review.
const ROOM = 'k7m2fq9xd0a1b2c3d4e5f6';
const HAND = `b:${'A'.repeat(22)}`;
test('a reload while the server cannot be reached stays in co-design and keeps trying', async () => {
  const s = session({ storage: memoryStorage({ [ROOM_KEY]: JSON.stringify({ room: ROOM, floor: null }), [HAND_KEY]: HAND }) });
  const done = s.codesign.resume();
  s.socket().drop();
  assert.deepEqual([s.codesign.state.room, s.codesign.state.status], [ROOM, 'lost']);
  assert.notEqual(s.storage.getItem(ROOM_KEY), null);
  // Not there by the time a start would give up: still the tab's pot, and the wait is over for whoever asked.
  s.fire(CONNECT_WAIT_MS);
  assert.equal(await done, 'unavailable');
  assert.deepEqual([s.codesign.state.room, s.codesign.state.status], [ROOM, 'lost']);
  s.fire(1000);
  s.socket().open();
  assert.equal(s.socket().sent[0].hand, HAND);
  s.socket().say(s.welcome({ ai: true, last: AI }));
  assert.equal(s.codesign.state.status, 'joined');
  // A link that has ended ends it, as ever.
  const gone = session({ storage: memoryStorage({ [ROOM_KEY]: JSON.stringify({ room: ROOM, floor: null }) }) });
  const ended = gone.codesign.resume();
  gone.socket().drop();
  gone.fire(1000);
  gone.socket().open();
  gone.socket().say({ t: 'gone' });
  assert.equal(await ended, 'gone');
  assert.deepEqual([gone.codesign.state.room, gone.codesign.state.status, gone.storage.getItem(ROOM_KEY)], [null, 'gone', null]);
});
test('a copied tab gets a hand of its own; a reload keeps its hand', async () => {
  const before = session();
  const started = before.codesign.start();
  before.socket().open();
  before.socket().say(before.welcome());
  await started;
  const hand = before.socket().sent[0].hand;
  // "Duplicate tab" copies the tab's storage while the first tab lives on.
  const copy = session({ storage: memoryStorage(Object.fromEntries(before.storage.map)), design: before.store.state.design });
  copy.codesign.resume();
  copy.socket().open();
  assert.match(copy.socket().sent[0].hand, HAND_RE);
  assert.notEqual(copy.socket().sent[0].hand, hand);
  assert.equal(copy.storage.getItem(HAND_KEY), copy.socket().sent[0].hand);
  // A reload: the page goes away first.
  before.codesign.pageHidden();
  const again = session({ storage: before.storage, design: before.store.state.design });
  again.codesign.resume();
  again.socket().open();
  assert.equal(again.socket().sent[0].hand, hand);
  // And back from the browser's cache it is the same tab still.
  again.codesign.pageHidden();
  again.codesign.pageShown();
  again.socket().open();
  assert.equal(again.socket().sent[0].hand, hand);
});

// Final review M3: the working note does not stay up over a line that is down.
test('a lost line takes the working note down; a welcome with the burst still open puts it back', async () => {
  const s = session();
  const done = s.codesign.start();
  s.socket().open();
  s.socket().say(s.welcome());
  await done;
  const step = { id: 2, by: AI, kind: 'burst', summary: 'A twist', open: true };
  s.socket().say({ t: 'ai' });
  s.socket().say({ t: 'change', seq: 2, mine: false, step, fields: [{ path: 'form.twist.degrees', value: 30 }], corrections: [] });
  assert.equal(s.codesign.state.working, true);
  s.events.length = 0;
  s.socket().drop();
  assert.deepEqual([s.codesign.state.status, s.codesign.state.working], ['lost', false]);
  assert.ok(s.events.includes('state'));
  s.fire(1000);
  s.socket().open();
  s.socket().say(s.welcome({ seq: 2, ai: true, working: { by: AI, summary: 'A twist' }, design: s.store.state.design }));
  assert.deepEqual([s.codesign.state.status, s.codesign.state.working], ['joined', true]);
});

// Final review M7: a join over a pending start or join settles the earlier promise.
test('a second join settles the first one, which was overtaken', async () => {
  const s = session();
  const first = s.codesign.join('k7m2fq9xd0a1b2c3d4e5f6');
  const second = s.codesign.join('z9y8x7w6v5u4t3s2r1q0p9');
  assert.deepEqual(await first, { superseded: true });
  s.socket().open();
  s.socket().say(s.welcome({ design: pot() }));
  assert.equal(await second, 'joined');
  const t = session();
  const started = t.codesign.start();
  const joined = t.codesign.join('k7m2fq9xd0a1b2c3d4e5f6');
  assert.deepEqual(await started, { superseded: true });
  t.socket().open();
  t.socket().say(t.welcome({ design: pot() }));
  assert.equal(await joined, 'joined');
});

// Two tabs of one profile in one room (slice 4): the steps a tab makes in a room carry the
// room, as a hash, and the tab's hand, so another tab of this browser can tell them apart.
test('steps made in a room carry its mark; steps after leaving do not', async () => {
  const s = session();
  const done = s.codesign.start();
  const room = /#with=(.+)$/.exec(s.codesign.state.link)[1];
  s.socket().open();
  s.socket().say(s.welcome());
  await done;
  s.store.apply('Twist', (d) => { d.form.twist.degrees = 20; });
  const mark = s.store.currentStep().mark;
  assert.deepEqual({ room: mark.room, hand: mark.hand }, { room: hashText(room), hand: s.storage.getItem(HAND_KEY) });
  assert.ok(Number.isFinite(mark.since), 'since when this tab is in the room');
  assert.ok(!JSON.stringify(mark).includes(room), 'the room\'s id is not kept in the history');
  s.codesign.stop();
  s.store.apply('Twist', (d) => { d.form.twist.degrees = 30; });
  assert.equal(s.store.currentStep().mark, undefined);
});

// Found by the final review of slice 4: Stop while a join waits is no later join. It settles the
// join as before ('unavailable'), so the link opener still clears the address bar.
test('Stop while a join or a start waits settles it as not available, not as overtaken', async () => {
  const s = session();
  const joining = s.codesign.join('k7m2fq9xd0a1b2c3d4e5f6');
  s.codesign.stop();
  assert.equal(await joining, 'unavailable');
  const t = session();
  const starting = t.codesign.start();
  t.codesign.stop('left');
  assert.equal(await starting, 'unavailable');
});
