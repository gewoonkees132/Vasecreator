import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HAND_RE, MAX_MESSAGE_CHARS, MAX_PICTURE_CHARS, MAX_SOCKETS, PICTURE_WAIT_MS, SOCKET_MESSAGES_PER_MINUTE,
  START_HEADER, createBucket, forSocket, mayStart, readMessage, undone, versionsMatch, welcome,
} from '../server/sockets.js';
import { PROTOCOL_VERSION, runOp } from '../server/room.js';
import { DESIGN_VERSION } from '../core/design.js';
import { library, presets } from './support/fixtures.js';

const HAND = 'b:AAAAAAAAAAAAAAAAAAAAAA';
const OTHER = 'b:BBBBBBBBBBBBBBBBBBBBBB';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).toString('base64');
const hello = (over = {}) => ({ t: 'hello', protocol: PROTOCOL_VERSION, version: DESIGN_VERSION, hand: HAND, ...over });
const read = (message) => readMessage(JSON.stringify(message));

test('the numbers', () => {
  assert.deepEqual([MAX_MESSAGE_CHARS, MAX_SOCKETS, SOCKET_MESSAGES_PER_MINUTE, PICTURE_WAIT_MS, MAX_PICTURE_CHARS], [256 * 1024, 8, 240, 3000, 400 * 1024]);
  assert.ok(HAND_RE.test(HAND));
  assert.ok(!HAND_RE.test('ai:Claude') && !HAND_RE.test(`${HAND}x`) && !HAND_RE.test('b:short'));
});
test('what is no message reads as nothing', () => {
  for (const text of ['x', '', '[]', 'null', '7', '"hello"', '{"t":"nope"}', '{}', '{"t":"__proto__"}', '{"t":"toString"}']) assert.equal(readMessage(text), null, text);
  assert.equal(readMessage(undefined), null);
  assert.equal(readMessage(new ArrayBuffer(8)), null);
  for (const message of [
    hello({ hand: 'ai:Claude' }), hello({ hand: 7 }), hello({ protocol: '1' }), hello({ version: null }), hello({ design: 'x' }), hello({ design: [] }),
    hello({ seen: -1 }), hello({ seen: 1.5 }), hello({ seen: '3' }),
    { t: 'set', fields: [{ path: 'form.__proto__.x', value: 1 }], label: 'x', done: true },
    { t: 'set', fields: 'x', label: 'x', done: true },
    { t: 'set', label: 'x', done: true },
    { t: 'undo' }, { t: 'undo', step: '2' }, { t: 'undo', step: 2.5 }, { t: 'undo', step: 2, parts: 'shape' }, { t: 'undo', step: 2, parts: ['nose'] },
    { t: 'picture', id: 'a', png: Buffer.from('hello').toString('base64') },
    { t: 'picture', id: 'a', png: `${PNG}!` },
    { t: 'picture', id: 'a' }, { t: 'picture', id: 7, png: PNG }, { t: 'picture', id: 'x'.repeat(41), png: PNG },
  ]) assert.equal(read(message), null, JSON.stringify(message).slice(0, 70));
});
test('a design nested deeper than any design is not read', () => {
  let deep = { end: 1 };
  for (let i = 0; i < 40; i++) deep = { a: deep };
  assert.equal(read(hello({ design: { schema: 'vasecreator/design', form: deep } })), null);
});
test('a message too long to be one is not read', () => {
  const long = JSON.stringify({ t: 'set', fields: [{ path: 'meta.description', value: 'x'.repeat(MAX_MESSAGE_CHARS) }], label: '', done: true });
  assert.ok(long.length > MAX_MESSAGE_CHARS);
  assert.equal(readMessage(long), null);
  assert.equal(readMessage(`{"t":"sync","pad":"${'x'.repeat(MAX_MESSAGE_CHARS)}"}`), null);
  // A picture may be longer than any other message, and no longer than a picture.
  const big = `${PNG.slice(0, 12)}${'A'.repeat(MAX_MESSAGE_CHARS)}`;
  assert.equal(read({ t: 'picture', id: 'p1', png: big }).png.length, big.length);
  assert.equal(read({ t: 'picture', id: 'p1', png: `${PNG.slice(0, 12)}${'A'.repeat(MAX_PICTURE_CHARS)}` }), null);
});
test('each of the five messages reads, without what it does not hold', () => {
  assert.deepEqual(read(hello()), hello());
  assert.deepEqual(read(hello({ design: presets[0], seen: 4, extra: 1 })), hello({ design: presets[0], seen: 4 }));
  assert.deepEqual(read({ t: 'set', fields: [{ path: 'form.height', value: 200, hand: 'x' }], label: 'Height', done: true, hand: 'ai:x' }),
    { t: 'set', fields: [{ path: 'form.height', value: 200 }], label: 'Height', done: true });
  assert.deepEqual(read({ t: 'set', fields: [], done: 'yes' }), { t: 'set', fields: [], label: '', done: false });
  assert.equal(read({ t: 'set', fields: [], label: 'x'.repeat(500), done: false }).label.length, 200);
  assert.deepEqual(read({ t: 'undo', step: 3, by: 'x' }), { t: 'undo', step: 3 });
  assert.deepEqual(read({ t: 'undo', step: 3, parts: ['shape', 'pattern'] }), { t: 'undo', step: 3, parts: ['shape', 'pattern'] });
  assert.deepEqual(read({ t: 'picture', id: 'p-1', png: PNG, more: 1 }), { t: 'picture', id: 'p-1', png: PNG });
  assert.deepEqual(read({ t: 'sync', seen: 9 }), { t: 'sync' });
});
test('versions match only when both do', () => {
  assert.equal(versionsMatch(hello()), true);
  assert.equal(versionsMatch(hello({ protocol: 2 })), false);
  assert.equal(versionsMatch(hello({ version: DESIGN_VERSION + 1 })), false);
  assert.equal(versionsMatch(hello({ version: DESIGN_VERSION - 1 })), false, 'a page from before the version 7 range in layers (#20) reloads');
});
test('the welcome is the join answer a browser needs, with both versions', () => {
  const env = { now: 1_000_000, library };
  const s = runOp(null, 'start', { hand: HAND, by: { kind: 'person' }, json: presets[0], label: 'Started in the app' }, env).state;
  const answer = runOp(s, 'join', { hand: HAND, by: { kind: 'person' }, seen: 0 }, env).answer;
  const w = welcome(answer);
  assert.deepEqual(Object.keys(w).sort(), ['ai', 'design', 'last', 'missed', 'protocol', 'seq', 't', 'version', 'working']);
  assert.deepEqual([w.t, w.protocol, w.version, w.seq, w.ai, w.working, w.last, w.missed], ['welcome', PROTOCOL_VERSION, DESIGN_VERSION, 1, false, null, { kind: 'person' }, []]);
  assert.equal(w.design, answer.design);
});
test('an event goes to a socket marked mine or not, and never with a hand', () => {
  const change = { t: 'change', seq: 2, hand: HAND, step: { id: 2, by: { kind: 'person' }, kind: 'burst', summary: 'Twist', open: false }, fields: [], corrections: [] };
  const { hand: gone, ...rest } = change;
  assert.equal(gone, HAND);
  assert.deepEqual(forSocket(change, HAND), { ...rest, mine: true });
  assert.equal(forSocket(change, OTHER).mine, false);
  assert.equal('hand' in forSocket(change, HAND), false);
  assert.equal(change.hand, HAND);
  const closed = { t: 'closed', step: { id: 2, hand: HAND, by: { kind: 'person' }, kind: 'burst', summary: 'Twist', parts: [], lines: [], corrections: [] } };
  const mine = forSocket(closed, HAND);
  assert.deepEqual([mine.mine, 'hand' in mine.step, forSocket(closed, OTHER).mine, closed.step.hand], [true, false, false, HAND]);
  assert.deepEqual(forSocket({ t: 'ai' }, HAND), { t: 'ai' });
  assert.ok(!JSON.stringify([forSocket(change, OTHER), forSocket(closed, OTHER)]).includes(HAND));
});
test('the answer to an undo, for the socket that asked', () => {
  assert.deepEqual(undone(4, { seq: 9, step: 4, parts: ['shape'], undone: false, kept: ['Twist'] }), { t: 'undone', step: 4, parts: ['shape'], kept: ['Twist'] });
  assert.deepEqual(undone(4, { nothing: true, why: 'too-old', step: 4 }), { t: 'undone', step: 4, parts: [], kept: [], nothing: true, why: 'too-old' });
  assert.deepEqual(undone(4, { error: 'no-step' }), { t: 'undone', step: 4, parts: [], kept: [], nothing: true, why: 'too-old' });
});
test('a bucket lets a limit through and fills again in time', () => {
  const bucket = createBucket(3, 1000);
  assert.deepEqual([bucket.take(0), bucket.take(0), bucket.take(0), bucket.take(0)], [true, true, true, false]);
  assert.equal(bucket.take(100), false);
  assert.equal(bucket.take(1000), true);
  // It never holds more than the limit, however long it was left alone.
  const idle = createBucket(2, 1000);
  assert.deepEqual([idle.take(60_000), idle.take(60_000), idle.take(60_000)], [true, true, false]);
});

// C107, final review M4: only the Worker's mark lets a socket start a room.
test('a socket may start a room only with the Worker\'s mark', () => {
  const headers = (v) => ({ get: (name) => (name.toLowerCase() === START_HEADER.toLowerCase() ? v : null) });
  assert.equal(START_HEADER, 'X-Vasecreator-Start');
  assert.equal(mayStart(headers('1')), true);
  assert.equal(mayStart(headers('0')), false);
  assert.equal(mayStart(headers(null)), false);
  assert.equal(mayStart(headers(' 1')), false);
});

// Final review M8: a browser that has no picture says so.
test('a picture message may say there is no picture', () => {
  assert.deepEqual(readMessage(JSON.stringify({ t: 'picture', id: 'p1', png: null })), { t: 'picture', id: 'p1', png: null });
  assert.equal(readMessage(JSON.stringify({ t: 'picture', id: 'p1' })), null);
  assert.equal(readMessage(JSON.stringify({ t: 'picture', id: 'p1', png: false })), null);
});
