// The room's Durable Object without Cloudflare (final review M9): its logic lives in
// server/room-host.js, driven here through a fake ctx (storage as a Map, the sockets, the alarm).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoomHost } from '../server/room-host.js';
import { PROTOCOL_VERSION, QUIET_MS, ROOM_LIFETIME_MS } from '../server/room.js';
import { START_HEADER } from '../server/sockets.js';
import { DESIGN_VERSION } from '../core/design.js';
import { library, presets } from './support/fixtures.js';

const T0 = 1_000_000_000;
const AI = { hand: 'ai:claude', by: { kind: 'ai', name: 'Claude' } };
const hand = (n) => `b:${String(n).padStart(22, 'A')}`;

class FakeSocket {
  constructor() { this.sent = []; this.closed = null; this.attachment = null; }
  send(text) { this.sent.push(JSON.parse(text)); }
  close(code, reason) { this.closed = { code, reason }; }
  serializeAttachment(value) { this.attachment = structuredClone(value); }
  deserializeAttachment() { return structuredClone(this.attachment); }
  said(t) { return this.sent.filter((m) => m.t === t); }
}

function fakeCtx() {
  const data = new Map();
  let alarm = null;
  const sockets = [];
  return {
    sockets,
    get alarm() { return alarm; },
    storage: {
      async get(key) { return structuredClone(data.get(key)); },
      async put(key, value) { data.set(key, structuredClone(value)); },
      async deleteAll() { data.clear(); alarm = null; },
      async getAlarm() { return alarm; },
      async setAlarm(at) { alarm = at; },
      data,
    },
    getWebSockets: () => sockets.filter((ws) => !ws.closed),
    acceptWebSocket: (ws) => sockets.push(ws),
  };
}

function room({ maxStateChars } = {}) {
  const ctx = fakeCtx();
  let now = T0;
  const host = createRoomHost(ctx, {}, {
    library,
    now: () => now,
    pair: () => [new FakeSocket(), new FakeSocket()],
    upgrade: (client) => ({ status: 101, client }),
    ...(maxStateChars ? { maxStateChars } : {}),
  });
  // A browser's socket as the Worker passes it on, with or without the mark to start.
  async function browser({ start = false } = {}) {
    const headers = new Headers({ Upgrade: 'websocket' });
    if (start) headers.set(START_HEADER, '1');
    await host.fetch(new Request('https://room.test/room/x', { headers }));
    return ctx.sockets.at(-1);
  }
  const say = (ws, message) => host.webSocketMessage(ws, JSON.stringify(message));
  const hello = (ws, n, more = {}) => say(ws, { t: 'hello', protocol: PROTOCOL_VERSION, version: DESIGN_VERSION, hand: hand(n), ...more });
  return { ctx, host, browser, say, hello, at: (ms) => { now = ms; } };
}

test('a hello with a pot starts the room and welcomes the browser', async () => {
  const r = room();
  const ws = await r.browser({ start: true });
  assert.deepEqual(ws.attachment, { mayStart: true });
  await r.hello(ws, 1, { design: presets[0] });
  const [welcome] = ws.said('welcome');
  assert.equal(welcome.seq, 1);
  assert.equal(welcome.design.meta.name, presets[0].meta.name);
  assert.deepEqual(ws.attachment, { hand: hand(1) });
  assert.ok(r.ctx.storage.data.has('room'));
});

test('a hello with a pot but without the Worker\'s mark starts nothing', async () => {
  const r = room();
  const ws = await r.browser();
  await r.hello(ws, 1, { design: presets[0] });
  assert.deepEqual(ws.sent.map((m) => m.t), ['resting']);
  assert.equal(r.ctx.storage.data.has('room'), false);
});

test('a second browser hears the first one\'s change', async () => {
  const r = room();
  const one = await r.browser({ start: true });
  await r.hello(one, 1, { design: presets[0] });
  const two = await r.browser();
  await r.hello(two, 2);
  assert.equal(two.said('welcome').length, 1);
  await r.say(one, { t: 'set', fields: [{ path: 'form.twist.degrees', value: 30 }], label: 'Twist', done: true });
  const [heard] = two.said('change');
  assert.deepEqual([heard.mine, heard.fields], [false, [{ path: 'form.twist.degrees', value: 30 }]]);
  assert.equal(one.said('change')[0].mine, true);
});

test('a state too big to keep answers resting and leaves the room as it was', async () => {
  // The net set just above the started room's own size: the first step that keeps a design passes it.
  const probe = room();
  const first = await probe.browser({ start: true });
  await probe.hello(first, 1, { design: presets[0] });
  const size = JSON.stringify(probe.ctx.storage.data.get('room')).length;
  const r = room({ maxStateChars: size + 200 });
  const ws = await r.browser({ start: true });
  await r.hello(ws, 1, { design: presets[0] });
  const before = structuredClone(r.ctx.storage.data.get('room'));
  await r.say(ws, { t: 'set', fields: [{ path: 'form.twist.degrees', value: 30 }], label: 'Twist', done: true });
  assert.deepEqual(ws.sent.at(-1), { t: 'resting' });
  assert.deepEqual(r.ctx.storage.data.get('room'), before);
  assert.deepEqual(await r.host.run('change', { ...AI, partial: { form: { twist: { degrees: 40 } } }, summary: 'More', done: true }), { error: 'too-big' });
  assert.deepEqual(r.ctx.storage.data.get('room'), before);
});

test('the alarm closes a quiet burst, and every browser hears it', async () => {
  const r = room();
  const ws = await r.browser({ start: true });
  await r.hello(ws, 1, { design: presets[0] });
  await r.host.run('join', { ...AI });
  r.at(T0 + 1000);
  await r.host.run('change', { ...AI, partial: { form: { twist: { degrees: 20 } } }, summary: 'A twist', done: false });
  assert.ok(r.ctx.alarm !== null && r.ctx.alarm <= T0 + 1000 + QUIET_MS + 1000, String(r.ctx.alarm));
  assert.equal(ws.said('closed').length, 0);
  r.at(T0 + 1000 + QUIET_MS + 1);
  await r.host.alarm();
  const [closed] = ws.said('closed');
  assert.deepEqual([closed.step.by.kind, closed.step.summary], ['ai', 'A twist']);
});

test('thirty days after the last change the alarm deletes the room and says gone', async () => {
  const r = room();
  const ws = await r.browser({ start: true });
  await r.hello(ws, 1, { design: presets[0] });
  r.at(T0 + ROOM_LIFETIME_MS + 1);
  await r.host.alarm();
  assert.deepEqual(ws.sent.at(-1), { t: 'gone' });
  assert.equal(ws.closed?.code, 1008);
  assert.equal(r.ctx.storage.data.size, 0);
});

// Final review M8: a hidden tab's "no picture" ends the wait; another browser's picture still counts.
test('the pot picture: every browser saying no ends the wait at once; a picture from any wins', async () => {
  const r = room();
  const one = await r.browser({ start: true });
  await r.hello(one, 1, { design: presets[0] });
  const asked = r.host.pot();
  const [{ id }] = one.said('picture?');
  await r.say(one, { t: 'picture', id, png: null });
  const answer = await Promise.race([asked, new Promise((resolve) => setTimeout(() => resolve('waited'), 500))]);
  assert.equal(answer, null);
  const two = await r.browser();
  await r.hello(two, 2);
  const again = r.host.pot();
  const id2 = one.said('picture?').at(-1).id;
  await r.say(one, { t: 'picture', id: id2, png: null });
  await r.say(two, { t: 'picture', id: id2, png: 'iVBORw0KGgoAAAANSUhEUg' });
  assert.deepEqual(await again, { png: 'iVBORw0KGgoAAAANSUhEUg' });
});
