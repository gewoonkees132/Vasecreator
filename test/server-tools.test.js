import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS, TOOL_NAMES, callTool, newRoomId } from '../server/tools.js';
import { EXAMPLES, SERVER_INSTRUCTIONS } from '../core/guide.js';
import { normaliseDesign } from '../core/design.js';
import { computePreview } from '../core/engine.js';
import { patternReadout } from '../core/layer-pattern.js';
import { potNumbers } from '../core/numbers.js';
import { readLinkHash } from '../core/link.js';
import { designLink, unpackDesign } from '../store/link.js';
import { memoryRooms } from './support/memory-rooms.js';
import { library, presets } from './support/fixtures.js';

const ctx = (over = {}) => ({ client: { name: 'claude-ai' }, rooms: memoryRooms({ library }), appUrl: 'https://preview.example/', presets, library, ...over });
const call = async (c, name, args) => { const r = await callTool(name, args, c); return { ...r, s: r.structuredContent }; };

test('the tools are the seven of spec §7.3, each with an object schema', () => {
  assert.deepEqual(TOOLS.map((t) => t.name), TOOL_NAMES);
  for (const t of TOOLS) assert.equal(t.inputSchema.type, 'object', t.name);
  assert.match(newRoomId(), /^[A-Za-z0-9_-]{22}$/);
});
test('from words to a link that opens the pot', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', { from: 'bud vase', your_name: 'Claude' });
  assert.equal(a.isError, undefined);
  const b = await call(c, 'change_design', { room: a.s.room, changes: { form: { twist: { degrees: 45 } } }, summary: 'A gentle twist', done: true });
  assert.deepEqual(b.s.applied, [{ part: 'shape', lines: ['Twist 0 → 45°'] }]);
  assert.equal(b.s.link, `https://preview.example/#with=${a.s.room}`);
  assert.deepEqual(readLinkHash(new URL(b.s.link).hash), { kind: 'with', room: a.s.room });
  assert.equal(JSON.parse(b.content[0].text).link, b.s.link);
});
test('a change of the name alone answers applied with the new name; one that makes no difference answers [] (#53)', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  const b = await call(c, 'change_design', { room: a.s.room, changes: { meta: { name: 'Tall bud vase' } }, summary: 'A name' });
  assert.deepEqual(b.s.applied, [{ part: null, lines: ['Name: Tall bud vase'] }]);
  const same = await call(c, 'change_design', { room: a.s.room, changes: { meta: { name: 'Tall bud vase' } }, summary: 'A name', done: true });
  assert.deepEqual(same.s.applied, []);
});
test('corrections come back as words', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  const b = await call(c, 'change_design', { room: a.s.room, changes: { form: { height: 5000 } }, summary: 'Taller' });
  assert.deepEqual(b.s.corrections, ['Asked Height 5000 mm, made 3000 mm: at most 3000 mm']);
});
// D124: a design from before #10 keeps no overhang limit in degrees, and nothing is said of it,
// as of a range in mm from before version 7; in a change to a pot now, it is not part of a design.
test('an old design\'s overhang limit in degrees is dropped without a word; a change that sends one is told', async () => {
  const old = { ...structuredClone(presets[0]), version: 6, rules: { overhangLimitDeg: 45, supportRatio: 0.5, curveRatio: 0.5 },
    pattern: { drawing: 'lib:knit@1', fromMm: 10, toMm: 160 } };
  const c = ctx();
  const started = await call(c, 'start_design', { design: old });
  assert.deepEqual(started.s.corrections, []);
  assert.equal(started.s.design.rules.restShare, 0.25);
  assert.ok(!('overhangLimitDeg' in started.s.design.rules));
  const joined = await call(c, 'join_design', { link: await designLink(old, 'https://preview.example/') });
  assert.deepEqual(joined.s.corrections, []);
  const changed = await call(c, 'change_design', { room: started.s.room, changes: { rules: { overhangLimitDeg: 30 } }, summary: 'Steeper' });
  assert.deepEqual(changed.s.corrections, ['Asked rules.overhangLimitDeg 30, made nothing: not part of a design']);
  const moved = await call(c, 'change_design', { room: started.s.room, changes: { pattern: { fromMm: 20 } }, summary: 'Higher' });
  assert.deepEqual(moved.s.corrections, ['Asked pattern.fromMm 20, made nothing: not part of a design'], 'as a range in mm is');
});
test('a picture is a PNG', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  const p = await call(c, 'get_picture', { room: a.s.room, kind: 'pot' });
  const img = p.content.find((x) => x.type === 'image');
  assert.equal(img.mimeType, 'image/png');
  assert.ok(img.data.startsWith('iVBORw0KGgo'));
  assert.equal(p.s.kind, 'three-quarter');
  // Without a kind, the front view, with what it shows and what its rulers measure.
  const front = await call(c, 'get_picture', { room: a.s.room });
  assert.equal(front.s.kind, 'front');
  assert.match(front.s.about, /front/);
  assert.match(front.s.rulers, /mm .* outside of the clay, as size in the answers does/);
  assert.equal(front.s.key, undefined);
  assert.equal(front.content.filter((x) => x.type === 'image').length, 1);
  // A colour PNG: truecolour in its header.
  assert.equal(Buffer.from(front.content[1].data, 'base64')[25], 2);
  // An AI that still asks for the side view gets one: a quarter turn from the front.
  const side = await call(c, 'get_picture', { room: a.s.room, kind: 'side' });
  assert.equal(side.s.kind, 'side');
  assert.match(side.s.about, /quarter turn/);
});
// Issue #23: several views in one call, so an AI does not spend four calls on four views.
test('get_picture with kinds answers every picture asked, in order, with one key and one word on the rulers', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  // Brick bond bridges for more than three bead widths: a warning since D115 (Knit's short bridges were a note).
  await call(c, 'change_design', { room: a.s.room, changes: { pattern: { drawing: 'lib:brick-bond@1', depthMm: 4 } }, summary: 'Brick bond' });
  const p = await call(c, 'get_picture', { room: a.s.room, kinds: ['front', 'side', 'top', 'three-quarter', 'wall', 'pattern', 'front'] });
  assert.equal(p.isError, undefined);
  assert.deepEqual(p.s.pictures.map((x) => x.kind), ['front', 'side', 'top', 'three-quarter', 'wall', 'pattern']);
  for (const x of p.s.pictures) assert.equal(typeof x.about, 'string');
  const images = p.content.filter((x) => x.type === 'image');
  assert.equal(images.length, 6);
  for (const img of images) assert.ok(img.data.startsWith('iVBORw0KGgo'));
  assert.match(p.s.rulers, /in mm/);
  assert.deepEqual(p.s.key.map((k) => [k.colour, k.severity, k.check]), [['orange', 'warning', 'support']]);
  assert.equal(JSON.parse(p.content[0].text).pictures.length, 6);
  // The drawing alone has no rulers; a pot without a Pattern says so in its place among others.
  const drawing = await call(c, 'get_picture', { room: a.s.room, kinds: ['pattern'] });
  assert.equal(drawing.s.rulers, undefined);
  const b = await call(c, 'start_design', {});
  const plain = await call(c, 'get_picture', { room: b.s.room, kinds: ['pattern', 'wall'] });
  assert.deepEqual(plain.s.pictures.map((x) => [x.kind, x.note]), [['pattern', 'This pot has no Pattern yet.'], ['wall', undefined]]);
  assert.equal(plain.content.filter((x) => x.type === 'image').length, 1);
  // kinds that are not pictures are a plain sentence, and the room is not reached.
  for (const kinds of [[], 'front', ['front', 'photo'], [7]]) {
    const r = await call(c, 'get_picture', { room: a.s.room, kinds });
    assert.equal(r.isError, true, JSON.stringify(kinds));
    assert.match(r.s.error, /^kinds is a list of pictures, each one of front, side, top, three-quarter, wall, pattern, pot\.$/);
  }
});
test('links pasted the way chat apps paste them', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  for (const link of [`https://x/#with=${a.s.room}.`, `#with=${a.s.room})`, a.s.room]) {
    assert.equal((await call(c, 'get_design', { room: link })).s.room, a.s.room, link);
  }
  const made = await designLink(normaliseDesign(a.s.design), 'https://preview.example/');
  const fromDesign = await call(c, 'join_design', { link: `${made}.` });
  assert.notEqual(fromDesign.s.room, a.s.room);
  assert.equal(normaliseDesign(await unpackDesign(readLinkHash(new URL(made).hash).value)).form.height, a.s.design.form.height);
  const ghost = await call(c, 'join_design', { link: '#with=AAAAAAAAAAAAAAAAAAAAAA' });
  assert.equal(ghost.isError, true);
  assert.match(ghost.s.error, /no pot behind that link/);
  assert.equal(c.rooms.states.has('AAAAAAAAAAAAAAAAAAAAAA'), false);
  assert.equal((await call(c, 'get_design', { room: 'not a room' })).isError, true);
});
test('bad changes and a resting server', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  assert.equal((await call(c, 'change_design', { room: a.s.room, changes: 'taller', summary: 'x' })).isError, true);
  assert.equal((await call(c, 'start_design', { design: { hello: 1 } })).isError, true);
  const down = ctx({ rooms: { run: async () => { throw new Error('Exceeded allowed'); } } });
  const r = await call(down, 'get_design', { room: a.s.room });
  assert.equal(r.isError, true);
  assert.match(r.s.error, /resting until 00:00 UTC/);
});
test('the AI is one hand across calls, and undo is its own', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  await call(c, 'change_design', { room: a.s.room, changes: { form: { twist: { degrees: 30 } } }, summary: 'Twist', done: true });
  const u = await call(c, 'undo_my_work', { room: a.s.room });
  assert.deepEqual(u.s.undone, [{ part: 'shape', lines: ['Twist 30 → 0°'] }]);
  const g = await call(c, 'get_guide', {});
  assert.equal(g.s.schema.$id, 'urn:vasecreator:design:8');
  const named = `${SERVER_INSTRUCTIONS} ${g.s.howToWork.join(' ')}`.match(/\b[a-z]+_[a-z_]+\b/g);
  for (const n of named) assert.ok(TOOL_NAMES.includes(n), n);   // the guide names no tool that does not exist
});

// Beyond the brief's own cases: the edges a chat will hit.

test('who is calling: the hand comes from the client, the name from your_name', async () => {
  const c = ctx({ client: { name: 'claude-ai', title: 'Claude' } });
  const a = await call(c, 'start_design', { name: '  My\nvase  ' });
  const state = c.rooms.states.get(a.s.room);
  assert.deepEqual(Object.keys(state.hands), ['ai:claude-ai']);
  assert.deepEqual(state.hands['ai:claude-ai'].by, { kind: 'ai', name: 'Claude' });
  assert.equal(a.s.design.meta.name, 'My vase');
  await call(c, 'get_design', { room: a.s.room, your_name: 'Claude Opus' });
  assert.equal(c.rooms.states.get(a.s.room).hands['ai:claude-ai'].by.name, 'Claude Opus');
  // No your_name on a later call: the name it gave stays.
  await call(c, 'get_design', { room: a.s.room });
  assert.equal(c.rooms.states.get(a.s.room).hands['ai:claude-ai'].by.name, 'Claude Opus');
});
test('an answer with a pot: design only where the brief puts it, and the link note', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', { from: 'Twisted column' });
  for (const key of ['room', 'link', 'linkNote', 'design', 'size', 'warnings', 'corrections']) assert.ok(key in a.s, key);
  assert.equal(a.s.linkNote, 'This link opens the pot live: the person sees every change you make from now on. It works until 30 days after the last change.');
  assert.match(a.s.room, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(a.content.length, 1);
  assert.deepEqual(JSON.parse(a.content[0].text), a.s);
  const b = await call(c, 'change_design', { room: a.s.room, changes: {}, size: { height_mm: 250 }, summary: 'Taller' });
  assert.equal('design' in b.s, false);
  assert.ok(Math.abs(b.s.size.heightMm - 250) < 1, String(b.s.size.heightMm));
  const u = await call(c, 'undo_my_work', { room: a.s.room });
  assert.equal('design' in u.s, false);
  assert.equal(u.s.link, a.s.link);
  const g = await call(c, 'get_design', { room: a.s.room });
  assert.ok('design' in g.s);
  assert.deepEqual(g.s.since, []);
});
test('start_design: presets by name, a whole design, or a plain sentence', async () => {
  const c = ctx();
  const unknown = await call(c, 'start_design', { from: 'Teapot' });
  assert.equal(unknown.isError, true);
  for (const p of presets) assert.ok(unknown.s.error.includes(p.meta.name), p.meta.name);
  const whole = await call(c, 'start_design', { design: { form: { height: 5000 } } });
  assert.equal(whole.s.design.form.height, 3000);
  assert.deepEqual(whole.s.corrections, ['Asked Height 5000 mm, made 3000 mm: at most 3000 mm']);
  const newer = await call(c, 'start_design', { design: { form: {}, version: 99 } });
  assert.equal(newer.isError, true);
  assert.equal(typeof newer.s.error, 'string');
  assert.equal(c.rooms.states.size, 1);
});
test('a resting server still hands over the link it already has', async () => {
  const down = ctx({ rooms: { run: async () => { throw new Error('Exceeded allowed: secret detail'); } } });
  const r = await call(down, 'start_design', { from: 'Bud vase' });
  assert.equal(r.isError, true);
  assert.match(r.s.error, /resting until 00:00 UTC/);
  assert.ok(r.s.link.startsWith('https://preview.example/#design=z.'));
  assert.equal(r.s.linkNote, 'This link opens a copy of the pot as it is now. After more changes, hand over the newer link.');
  assert.doesNotMatch(r.content[0].text, /secret detail|Exceeded/);
});
test('bad arguments are plain sentences, never the resting one', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  const bad = [
    ['change_design', { room: a.s.room, changes: [1, 2], summary: 'x' }],
    ['change_design', { room: a.s.room, changes: null, summary: 'x' }],
    ['change_design', { room: a.s.room, changes: { version: 99 }, summary: 'x' }],
    ['change_design', { room: a.s.room, changes: { schema: 'other' }, summary: 'x' }],
    ['change_design', { room: a.s.room, changes: {}, size: 'tall', summary: 'x' }],
    ['get_picture', { room: a.s.room, kind: 'photo' }],
    ['get_picture', { room: a.s.room, kind: 'pattern' }],
    ['join_design', { link: 'https://example.com/' }],
    ['join_design', { link: '#design=z.!!!' }],
    ['join_design', {}],
    ['get_design', { room: `#design=${'x'.repeat(30)}` }],
    ['get_design', {}],
  ];
  for (const [name, args] of bad) {
    const r = await call(c, name, args);
    assert.equal(r.isError, true, `${name} ${JSON.stringify(args)}`);
    assert.equal(typeof r.s.error, 'string');
    assert.doesNotMatch(r.s.error, /resting/, `${name} ${JSON.stringify(args)}`);
  }
  assert.equal((await call(c, 'get_picture', { room: a.s.room, kind: 'pattern' })).s.error, 'This pot has no Pattern yet.');
  assert.equal((await call(c, 'join_design', { link: 'https://example.com/' })).s.error, 'That link is not a Vasecreator link.');
  assert.equal((await call(c, 'get_design', { room: 'nope' })).s.error, 'That is not a room. Use the room from start_design or join_design.');
  // The room is as it was.
  assert.equal(c.rooms.states.get(a.s.room).seq, 1);
});
test('too fast, and a room that is gone', async () => {
  let t = 1_000_000;
  const c = ctx({ rooms: memoryRooms({ library, now: () => t }) });
  const a = await call(c, 'start_design', {});
  let last;
  for (let i = 1; i <= 31; i++) last = await call(c, 'change_design', { room: a.s.room, changes: { form: { twist: { degrees: i } } }, summary: 'x', done: true });
  assert.equal(last.s.error, 'Too many changes at once. Wait a minute, then go on.');
  t += 31 * 24 * 60 * 60 * 1000;
  const gone = await call(c, 'get_design', { room: a.s.room });
  assert.equal(gone.s.error, 'There is no pot behind that link. Rooms are deleted 30 days after their last change; start_design makes a new one.');
});
test('a pot too big to keep says so, and never asks to try again', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  const full = ctx({ rooms: { run: async () => ({ error: 'too-big' }) } });
  const r = await call(full, 'change_design', { room: a.s.room, changes: { form: { twist: { degrees: 5 } } }, summary: 'x' });
  assert.equal(r.isError, true);
  assert.equal(r.s.error, 'This pot has grown too big for Vasecreator to keep, so the last change was not kept.');
  assert.doesNotMatch(r.s.error, /resting|Try again/);
});
test('join_design with a room link joins that room, and the AI sees what others changed', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  const other = { ...c, client: { name: 'other-app', title: 'Other' } };
  const j = await call(other, 'join_design', { link: `Pot #1 is here: https://x/v2/#with=${a.s.room}".` });
  assert.equal(j.s.room, a.s.room);
  assert.ok('design' in j.s);
  await call(other, 'change_design', { room: a.s.room, changes: { form: { twist: { degrees: 20 } } }, summary: 'A twist', done: true });
  const g = await call(c, 'get_design', { room: a.s.room });
  assert.deepEqual(g.s.since.map((x) => [x.by.name, x.summary]), [['Other', 'A twist']]);
});
test('a room id is random and a collision tries again', async () => {
  assert.notEqual(newRoomId(), newRoomId());
  const ids = ['BBBBBBBBBBBBBBBBBBBBBB', 'BBBBBBBBBBBBBBBBBBBBBB', 'CCCCCCCCCCCCCCCCCCCCCC'];
  const c = ctx({ roomId: () => ids.shift() });
  assert.equal((await call(c, 'start_design', {})).s.room, 'BBBBBBBBBBBBBBBBBBBBBB');
  assert.equal((await call(c, 'start_design', {})).s.room, 'CCCCCCCCCCCCCCCCCCCCCC');
});
test('memory rooms keep the old state when an op throws, and never make a room for no-room', async () => {
  const rooms = memoryRooms({ library });
  const id = 'DDDDDDDDDDDDDDDDDDDDDD';
  await assert.rejects(rooms.run(id, 'start', { hand: 'ai:x', json: 'not a design' }), TypeError);
  assert.equal(rooms.states.has(id), false);
  assert.equal((await rooms.run(id, 'get', { hand: 'ai:x' })).error, 'no-room');
  assert.equal(rooms.states.has(id), false);
  await rooms.run(id, 'start', { hand: 'ai:x', json: presets[0] });
  const before = rooms.states.get(id);
  await assert.rejects(rooms.run(id, 'change', { hand: 'ai:x', partial: 'taller' }), TypeError);
  assert.equal(rooms.states.get(id), before);
});

// The final review's cases.

test('every worked example in the guide works through change_design as written', async () => {
  const c = ctx();
  for (const ex of EXAMPLES) {
    const a = await call(c, 'start_design', { from: ex.from });
    const b = await call(c, 'change_design', { room: a.s.room, changes: ex.changes, size: ex.size, summary: ex.ask.slice(0, 40) });
    assert.equal(b.isError, undefined, ex.ask);
    assert.deepEqual(b.s.corrections, [], ex.ask);
    assert.deepEqual(b.s.warnings, [], ex.ask);
    assert.ok(b.s.applied.length > 0, ex.ask);
  }
});
test('size takes only its three keys, and its corrections name them as sent', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  for (const size of [{ heightMm: 220 }, { height_mm: 220, widthMm: 110 }, { height: 220 }]) {
    const r = await call(c, 'change_design', { room: a.s.room, changes: {}, size, summary: 'x' });
    assert.equal(r.s.error, 'size takes height_mm, width_mm and depth_mm, each a number in mm.', JSON.stringify(size));
  }
  const tall = await call(c, 'change_design', { room: a.s.room, changes: {}, size: { height_mm: 5000 }, summary: 'x' });
  assert.deepEqual(tall.s.corrections, ['Asked size.height_mm 5000, made 3000: at most 3000 mm']);
});
test('every pot answer carries the controls\' numbers beside the outer size', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  const b = await call(c, 'change_design', { room: a.s.room, changes: {}, size: { height_mm: 220, width_mm: 110, depth_mm: 90 }, summary: 'x', done: true });
  assert.ok(Math.abs(b.s.controls.heightMm - 220) < 1e-6, String(b.s.controls.heightMm));
  assert.ok(Math.abs(b.s.controls.widthMm - 110) < 1e-6, String(b.s.controls.widthMm));
  assert.ok(Math.abs(b.s.controls.depthMm - 90) < 1e-6, String(b.s.controls.depthMm));
  assert.ok(b.s.size.widthMm > b.s.controls.widthMm);
  const answers = [
    a, b,
    await call(c, 'get_design', { room: a.s.room }),
    await call(c, 'join_design', { link: a.s.room }),
    await call(c, 'undo_my_work', { room: a.s.room }),
  ];
  for (const r of answers) assert.deepEqual(Object.keys(r.s.controls), ['heightMm', 'widthMm', 'depthMm']);
  const description = TOOLS.find((t) => t.name === 'change_design').description;
  assert.match(description, /centre line/);
  assert.doesNotMatch(description, /outer height/);
});
test('changes or a design nested past reason are a plain sentence, never the resting one', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  let deep = {};
  const top = deep;
  for (let i = 0; i < 10_000; i++) deep = deep.a = {};
  const changed = await call(c, 'change_design', { room: a.s.room, changes: { form: top }, summary: 'x' });
  assert.equal(changed.s.error, 'changes must be an object in the shape of the design schema (send {} to change only the size). get_guide has the schema.');
  const started = await call(c, 'start_design', { design: { form: top } });
  assert.equal(started.s.error, 'That is not a Vasecreator design. get_guide has the schema.');
  assert.equal(c.rooms.states.get(a.s.room).seq, 1);
});
test('an AI that never joined is an AI in the room, not a guest', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  const other = { ...c, client: { name: 'other-app', title: 'Other' } };
  await call(other, 'change_design', { room: a.s.room, changes: { form: { twist: { degrees: 20 } } }, summary: 'A twist', done: true });
  assert.equal(c.rooms.states.get(a.s.room).hands['ai:other-app'].by.kind, 'ai');
  const g = await call(c, 'get_design', { room: a.s.room });
  assert.equal(g.s.since[0].by.kind, 'ai');
});
test('a design link given as the room says to open it with join_design', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  a.s.link = await designLink(normaliseDesign(a.s.design), 'https://preview.example/');
  for (const name of ['get_design', 'get_picture', 'undo_my_work']) {
    const r = await call(c, name, { room: a.s.link });
    assert.equal(r.s.error, 'That is a design link, not a room. join_design opens it and gives you a room.', name);
  }
  const r = await call(c, 'change_design', { room: `Here: ${a.s.link}.`, changes: {}, summary: 'x' });
  assert.equal(r.s.error, 'That is a design link, not a room. join_design opens it and gives you a room.');
});
test('size and controls carry at most two decimals', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  const b = await call(c, 'change_design', { room: a.s.room, changes: {}, size: { width_mm: 100.123456 }, summary: 'Wider' });
  const numbers = [...Object.values(b.s.size), ...Object.values(b.s.controls)];
  assert.ok(numbers.length >= 6);
  for (const n of numbers) assert.equal(n, Math.round(n * 100) / 100);
});
test('an undo that cannot be done says why in a note', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  assert.equal((await call(c, 'undo_my_work', { room: a.s.room })).s.note, 'There is nothing of yours to undo.');
  for (let i = 0; i < 21; i++) await call(c, 'change_design', { room: a.s.room, changes: { form: { twist: { degrees: i + 1 } } }, summary: 'Twist', done: true });
  for (let i = 0; i < 20; i++) assert.equal((await call(c, 'undo_my_work', { room: a.s.room })).s.note, undefined);
  assert.equal((await call(c, 'undo_my_work', { room: a.s.room })).s.note, 'That work is too far back to undo. Change it back with change_design instead.');
});

// Slice 3: the link is live, a browser can draw the picture, and the limits are per pot.
const PNG_BASE64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]).toString('base64');

test('every answer with a pot hands over the co-design link, and that link joins the same room (C90)', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  const answers = [
    a,
    await call(c, 'change_design', { room: a.s.room, changes: { form: { twist: { degrees: 20 } } }, summary: 'Twist', done: true }),
    await call(c, 'get_design', { room: a.s.room }),
    await call(c, 'undo_my_work', { room: a.s.room }),
    await call(c, 'join_design', { link: a.s.link }),
  ];
  for (const r of answers) {
    assert.ok(r.s.link.endsWith(`#with=${r.s.room}`), r.s.link);
    assert.equal(r.s.room, a.s.room);
    assert.match(r.s.linkNote, /opens the pot live/);
  }
  assert.equal(c.rooms.states.size, 1);
});
test('get_picture pot is the browser\'s own picture when one has the pot open', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  const asked = [];
  c.rooms.pot = async (room) => { asked.push(room); return { png: PNG_BASE64 }; };
  const p = await call(c, 'get_picture', { room: `https://x/#with=${a.s.room}`, kind: 'pot' });
  assert.deepEqual(p.s, { room: a.s.room, kind: 'pot', about: 'The person\'s own 3D view, as their browser draws it.' });
  assert.deepEqual(p.content.find((x) => x.type === 'image'), { type: 'image', data: PNG_BASE64, mimeType: 'image/png' });
  assert.deepEqual(asked, [a.s.room]);
  // The views Vasecreator draws itself never ask a browser.
  await call(c, 'get_picture', { room: a.s.room, kinds: ['front', 'side', 'top', 'three-quarter', 'wall'] });
  assert.equal(asked.length, 1);
  // Among others, the browser's picture takes its place in the order asked.
  const both = await call(c, 'get_picture', { room: a.s.room, kinds: ['front', 'pot'] });
  assert.deepEqual(both.s.pictures.map((x) => x.kind), ['front', 'pot']);
  assert.equal(both.content.filter((x) => x.type === 'image')[1].data, PNG_BASE64);
  assert.equal(asked.length, 2);
});
test('get_picture pot falls back to the three-quarter view and says which and why', async () => {
  let open = 0;
  const rooms = memoryRooms({ library, browsers: () => open });
  const c = ctx({ rooms });
  const a = await call(c, 'start_design', {});
  const none = await call(c, 'get_picture', { room: a.s.room, kind: 'pot' });
  assert.equal(none.s.kind, 'three-quarter');
  assert.equal(none.s.note, 'No browser has this pot open, so this is the three-quarter view Vasecreator draws itself.');
  assert.ok(none.content.find((x) => x.type === 'image').data.startsWith('iVBORw0KGgo'));
  open = 1;
  const slow = await call(c, 'get_picture', { room: a.s.room, kind: 'pot' });
  assert.equal(slow.s.note, 'The 3D picture could not be made just now, so this is the three-quarter view Vasecreator draws itself.');
  // What a browser sent that is no picture is not passed on.
  c.rooms.pot = async () => ({ png: 7 });
  assert.equal((await call(c, 'get_picture', { room: a.s.room, kind: 'pot' })).s.kind, 'three-quarter');
  // A room that is not there is still a plain sentence.
  assert.match((await call(c, 'get_picture', { room: 'AAAAAAAAAAAAAAAAAAAAAA', kind: 'pot' })).s.error, /no pot behind that link/);
});
test('a pot over its limit is told to wait, and the room is not reached (C94)', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  const before = c.rooms.states.get(a.s.room);
  const asked = [];
  const limited = { ...c, limits: { room: async (room) => { asked.push(room); return false; }, start: async () => true } };
  const calls = [
    ['change_design', { room: a.s.room, changes: { form: { twist: { degrees: 20 } } }, summary: 'Twist' }],
    ['get_design', { room: a.s.room }],
    ['get_picture', { room: a.s.room }],
    ['undo_my_work', { room: a.s.room }],
    ['join_design', { link: a.s.link }],
  ];
  for (const [name, args] of calls) {
    const r = await call(limited, name, args);
    assert.equal(r.isError, true, name);
    assert.equal(r.s.error, 'Too many requests for this pot. Wait a minute, then go on.', name);
  }
  assert.deepEqual(asked, calls.map(() => a.s.room));
  assert.equal(c.rooms.states.get(a.s.room), before);
  // A bad argument is still its own sentence, and never counts against the pot.
  assert.equal((await call(limited, 'change_design', { room: a.s.room, changes: 'x', summary: 'x' })).s.error.startsWith('changes must be'), true);
  assert.equal(asked.length, calls.length);
  // New pots are another limit: this one lets them through.
  assert.equal((await call(limited, 'start_design', {})).isError, undefined);
});
test('too many new pots at once are told to wait, and no room is made (C94)', async () => {
  const c = ctx({ limits: { room: async () => true, start: async () => false } });
  const made = await designLink(normaliseDesign(presets[0]), 'https://preview.example/');
  for (const [name, args] of [['start_design', {}], ['join_design', { link: made }]]) {
    const r = await call(c, name, args);
    assert.equal(r.isError, true, name);
    assert.equal(r.s.error, 'Too many new pots at once. Wait a minute.', name);
  }
  assert.equal(c.rooms.states.size, 0);
  // A preset that does not exist is still its own sentence.
  assert.match((await call(c, 'start_design', { from: 'Teapot' })).s.error, /no preset called/);
});
test('a limit that cannot be asked does not stop a pot', async () => {
  const c = ctx({ limits: { room: async () => { throw new Error('binding gone'); }, start: async () => { throw new Error('binding gone'); } } });
  const a = await call(c, 'start_design', {});
  assert.equal(a.isError, undefined);
  assert.equal((await call(c, 'get_design', { room: a.s.room })).isError, undefined);
});
test('every answer with a pot carries the pot\'s own numbers, and its Pattern\'s grid (#8, #9)', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  const n = a.s.numbers;
  // The Classic vase: 170 mm at 5 mm layers on an 8 mm bead, no base.
  assert.deepEqual([n.beadWidthMm, n.layerHeightMm, n.layers, n.baseLayers, n.wallLayers], [8, 5, 34, 0, 34]);
  assert.deepEqual(n.limits, { leanMm: 6, leanDeg: 50.2, radiusMinMm: 16, patternDepthMaxMm: 5.33, spacingMm: { min: 4, max: 24 } });
  assert.equal(n.grid.layers, 34);
  assert.ok(Math.abs(n.grid.cellMm.round - 8) < 0.2, String(n.grid.cellMm.round));
  assert.match(n.grid.text, /^The whole wall at one point per bead width: \d+ points round × 34 wall layers; one cell is [\d.]+ mm round × 5 mm high$/);
  assert.equal(n.pattern, undefined);
  const b = await call(c, 'change_design', { room: a.s.room, changes: { pattern: { drawing: 'lib:knit@1' } }, summary: 'Knit' });
  const p = b.s.numbers.pattern;
  const now = await call(c, 'get_design', { room: a.s.room });
  assert.deepEqual(now.s.numbers.pattern, p, 'get_design carries them too');
  const readout = patternReadout(normaliseDesign(now.s.design), library);
  assert.deepEqual([p.pointsRound, p.layers, p.tilesRound, p.tileColumns, p.tileRows], [readout.nodes, readout.layers, readout.repeats, readout.columns, readout.rows]);
  assert.equal(p.cellMm.high, 5);
  assert.ok(p.cellMm.roundNarrowest <= p.cellMm.round && p.cellMm.round <= p.cellMm.roundWidest);
  assert.match(p.text, /^Wall layers 3 to 32: \d+ points round × \d+ layers; one cell is .* the tile \(\d+ × \d+ cells\) goes \d+ times round and [\d.]+ times up, from its bottom row on layer 3, the last time cut short at layer 32$/);
  // Its range: wall layers 3 to 32, from where layer 3 starts to where layer 32 ends, as the app shows it (D125).
  assert.deepEqual([p.fromLayer, p.toLayer, p.fromMm, p.toMm], [3, 32, 10, 160]);
  // The numbers follow the bead: a 12 mm bead leans further and draws deeper.
  const d = await call(c, 'change_design', { room: a.s.room, changes: { layers: { beadWidthMm: 12 } }, summary: 'Wider bead' });
  assert.deepEqual([d.s.numbers.limits.leanMm, d.s.numbers.limits.patternDepthMaxMm, d.s.numbers.limits.spacingMm.min], [9, 8, 6]);
  // The Classic vase has room for Knit's full depth: it is held back nowhere (D114).
  assert.equal(p.lessDeep, '');
});

// W45 and W46 of the words review: each grid says what it is, and the Pattern's where it lies and repeats.
test('numbers.grid and numbers.pattern say what grid they are, and the last time up is cut short only when it is (W45, W46)', () => {
  const d = normaliseDesign(presets.find((p) => p.meta.name === 'Classic vase'));
  assert.equal(potNumbers(d, library).grid.text, 'The whole wall at one point per bead width: 36 points round × 34 wall layers; one cell is 8.03 mm round × 5 mm high');
  d.pattern = normaliseDesign({ ...d, pattern: { drawing: 'lib:knit@1' } }).pattern;
  assert.equal(potNumbers(d, library).pattern.text,
    'Wall layers 3 to 32: 36 points round × 30 layers; one cell is 8.13 mm round on the average layer (5.31 to 10.83 mm) × 5 mm high; the tile (4 × 4 cells) goes 9 times round and 7.5 times up, from its bottom row on layer 3, the last time cut short at layer 32');
  // Whole times up: nothing is cut short.
  d.pattern.toLayer = 34;
  const whole = potNumbers(d, library).pattern;
  assert.equal(whole.tilesUp, 8);
  assert.match(whole.text, /^Wall layers 3 to 34: 36 points round × 32 layers; one cell is [\d.]+ mm round on the average layer \([\d.]+ to [\d.]+ mm\) × 5 mm high; the tile \(4 × 4 cells\) goes 9 times round and 8 times up, from its bottom row on layer 3$/);
});

test('numbers.pattern says where a Pattern holds back on a slim wall, as the panel does (D114)', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', { from: 'Bud vase' });
  const b = await call(c, 'change_design', { room: a.s.room, changes: { pattern: { drawing: 'lib:knit@1' } }, summary: 'Knit' });
  // Knit reaches 10.66 mm in; from 110 mm up the neck has less room than that above two bead widths.
  assert.equal(b.s.numbers.pattern.lessDeep, 'Less deep at 110–200 mm, where the wall is too slim for this depth');
  const now = await call(c, 'get_design', { room: a.s.room });
  assert.equal(now.s.numbers.pattern.lessDeep, computePreview(normaliseDesign(now.s.design), { library }).pattern.lessDeep);
  // Nothing in the answer says the wall is too narrow: the Pattern held back instead.
  assert.ok(!b.s.warnings.some((w) => w.id === 'narrow'), JSON.stringify(b.s.warnings));
  // Seed reaches 5.33 mm in, which the neck has room for.
  const seed = await call(c, 'change_design', { room: a.s.room, changes: { pattern: { drawing: 'lib:seed@1' } }, summary: 'Seed' });
  assert.equal(seed.s.numbers.pattern.lessDeep, '');
});

// The audit of 2026-12-04: every answer with a pot built the wall model twice, once for the preview's
// warnings and once more in potNumbers for lessDeep, the hold-back and all: on a 3 m pot of 0.2 mm
// layers 180 to 454 ms of a tool call. The room hands potNumbers the preview it has.
test('numbers.pattern.lessDeep comes from the preview the room has made, not from a second wall model (D114)', () => {
  const design = normaliseDesign({ ...structuredClone(presets.find((p) => p.meta.name === 'Bud vase')), pattern: null });
  design.pattern = normaliseDesign({ ...design, pattern: { drawing: 'lib:knit@1' } }).pattern;
  const preview = computePreview(design, { library });
  assert.equal(potNumbers(design, library, preview).pattern.lessDeep, preview.pattern.lessDeep);
  // What it reads is the preview's: given another, it says that one.
  const other = { ...preview, pattern: { ...preview.pattern, lessDeep: 'Less deep at 1–2 mm' } };
  assert.equal(potNumbers(design, library, other).pattern.lessDeep, 'Less deep at 1–2 mm');
  // Without a preview it works it out itself, as before.
  assert.equal(potNumbers(design, library).pattern.lessDeep, preview.pattern.lessDeep);
});

// D116, issue #21: a Morph of the AI's own, from get_guide alone. What this test writes comes
// from the guide's maps.how and maps.example: the id under map:, the kind "levels", rows top row
// first of digits 0 to 9, and form.morph.map naming the id in the same change_design call.
const BAND_ROWS = ['5555555555555555', '9999999999999999', '9999999999999999', '5555555555555555',
  '5555555555555555', '0000000000000000', '0000000000000000', '5555555555555555'];
test('an AI writes a Morph map of its own from the guide alone, and the pot takes its form (D116)', async () => {
  const c = ctx();
  const g = (await call(c, 'get_guide', {})).s;
  const how = g.maps.how.join(' ');
  for (const words of ['"map:"', '"levels"', 'form.morph.map', 'TOP row first', '0 is furthest in', '9 furthest out', 'At most 64', 'numbers.morphMap', 'angle 0']) {
    assert.ok(how.includes(words), words);
  }
  assert.deepEqual(Object.keys(g.maps.example.assets[g.maps.example.form.morph.map]), ['kind', 'name', 'rows']);
  const a = await call(c, 'start_design', {});
  // Before there is one, numbers.morphMap says what a map is drawn on: the whole pot, 170 mm up.
  assert.equal(a.s.numbers.morphMap.highMm, 170);
  assert.equal(a.s.numbers.morphMap.columns, undefined);
  assert.match(a.s.numbers.morphMap.text, /once round/);
  const image = (p) => p.content.find((x) => x.type === 'image').data;
  const before = image(await call(c, 'get_picture', { room: a.s.room, kind: 'front' }));
  const changes = { assets: { 'map:band': { kind: 'levels', name: 'Band', rows: BAND_ROWS } }, form: { morph: { map: 'map:band', strengthMm: 8 } } };
  const b = await call(c, 'change_design', { room: a.s.room, changes, summary: 'A band of my own', done: true });
  assert.equal(b.isError, undefined);
  assert.deepEqual(b.s.corrections, []);
  assert.deepEqual(b.s.applied, [{ part: 'shape', lines: ['Morph: Band'] }]);
  // The pot changed: its widest part, at 55 mm, lies in the 0s and is pulled in.
  assert.ok(b.s.size.widthMm < a.s.size.widthMm - 5, `${a.s.size.widthMm} → ${b.s.size.widthMm}`);
  const n = b.s.numbers.morphMap;
  assert.deepEqual([n.map, n.columns, n.rows, n.cellMm.high], ['map:band', 16, 8, 21.25]);
  assert.ok(Math.abs(n.cellMm.round - n.roundMm / 16) < 0.01, JSON.stringify(n));
  assert.match(n.text, /16 × 8/);
  const now = await call(c, 'get_design', { room: a.s.room });
  assert.deepEqual(now.s.design.assets['map:band'], { kind: 'levels', name: 'Band', rows: BAND_ROWS });
  assert.deepEqual(now.s.design.form.morph, { map: 'map:band', softnessMm: 24, strengthMm: 8, repeats: 1, blend: 0.8 });
  // The front view shows a different pot.
  assert.notEqual(image(await call(c, 'get_picture', { room: a.s.room, kind: 'front' })), before);
});

test('a refused Morph map says why through change_design, and no Morph comes of it (D116)', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  const cases = [
    [['0123', '0123', '012'], 'row 3 has 3 levels, the others have 4'],
    [['0123', '01a3'], 'only digits 0 to 9 are levels: row 2 has "a"'],
    [['0'.repeat(65)], 'at most 64 levels a side: the rows have 65 levels'],
    [Array.from({ length: 65 }, () => '09'), 'at most 64 levels a side: rows has 65 rows'],
  ];
  for (const [rows, why] of cases) {
    const changes = { assets: { 'map:m': { kind: 'levels', name: 'M', rows } }, form: { morph: { map: 'map:m' } } };
    const b = await call(c, 'change_design', { room: a.s.room, changes, summary: 'Mine' });
    assert.equal(b.s.corrections.length, 2, JSON.stringify(b.s.corrections));
    const map = b.s.corrections.find((t) => t.startsWith('Asked Drawings, maps and images map:m {"kind":"levels"'));
    assert.ok(map?.endsWith(`, made nothing: ${why}`), JSON.stringify(b.s.corrections));
    assert.ok(b.s.corrections.some((t) => /^Asked Morph \{.*"map":"map:m".*\}, made nothing: its map was refused, so the Morph went with it; the correction for Drawings, maps and images says why$/.test(t)),
      JSON.stringify(b.s.corrections));
    assert.deepEqual(b.s.applied, []);
  }
  const now = await call(c, 'get_design', { room: a.s.room });
  assert.equal(now.s.design.form.morph, undefined);
  assert.equal(now.s.design.assets, undefined);
  // On a pot whose Morph is a map of its own, a refused map in its place drops the Morph (guide,
  // maps; since #52 a refused drawing drops its Pattern the same way); the map it had stays in
  // assets to pick again.
  const band = { kind: 'levels', name: 'Band', rows: BAND_ROWS };
  await call(c, 'change_design', { room: a.s.room, changes: { assets: { 'map:band': band }, form: { morph: { map: 'map:band' } } }, summary: 'Band' });
  const bad = { assets: { 'map:bad': { kind: 'levels', name: 'Bad', rows: ['0123', '012'] } }, form: { morph: { map: 'map:bad' } } };
  const b = await call(c, 'change_design', { room: a.s.room, changes: bad, summary: 'Bad' });
  assert.ok(b.s.corrections.some((t) => t.endsWith('made nothing: row 1 has 4 levels, row 2 has 3: every row needs the same number')), JSON.stringify(b.s.corrections));
  assert.deepEqual(b.s.applied, [{ part: 'shape', lines: ['Morph removed'] }]);
  const after = await call(c, 'get_design', { room: a.s.room });
  assert.equal(after.s.design.form.morph, undefined);
  assert.deepEqual(after.s.design.assets, { 'map:band': band });
  // A refused map under the id of the map in use takes it and the Morph, and says so though
  // the change names no Morph (review round 1).
  await call(c, 'change_design', { room: a.s.room, changes: { form: { morph: { map: 'map:band' } } }, summary: 'Band again' });
  const same = await call(c, 'change_design', { room: a.s.room, changes: { assets: { 'map:band': { ...band, rows: ['0123', '012'] } } }, summary: 'Band, wrong' });
  assert.equal(same.s.corrections.length, 2, JSON.stringify(same.s.corrections));
  assert.ok(same.s.corrections.some((t) => /^Asked Morph \{.*"map":"map:band".*\}, made nothing: its map was refused, so the Morph went with it; the correction for Drawings, maps and images says why$/.test(t)),
    JSON.stringify(same.s.corrections));
  assert.deepEqual(same.s.applied, [{ part: 'shape', lines: ['Morph removed', 'Morph map removed'] }]);
  const gone = await call(c, 'get_design', { room: a.s.room });
  assert.equal(gone.s.design.form.morph, undefined);
  assert.equal(gone.s.design.assets, undefined);
});

// #52: a drawing sent again under the Pattern's own id and refused takes the Pattern with it, as a
// refused map its Morph; the AI hears of the Pattern though its change did not name it.
test('a refused drawing under the Pattern\'s own id removes the Pattern through change_design, and says so (#52)', async () => {
  const c = ctx();
  const a = await call(c, 'start_design', {});
  const tile = (rows) => ({ kind: 'recipe', name: 'Tile', recipe: { kind: 'bitmap', rows } });
  const own = await call(c, 'change_design', { room: a.s.room, changes: { assets: { 'user:tile': tile(['+-0', '0+-']) }, pattern: { drawing: 'user:tile' } }, summary: 'Tile' });
  assert.deepEqual(own.s.corrections, []);
  const b = await call(c, 'change_design', { room: a.s.room, changes: { assets: { 'user:tile': tile(['+-0', '0+']) } }, summary: 'Tile, wrong' });
  assert.equal(b.s.corrections.length, 2, JSON.stringify(b.s.corrections));
  assert.ok(b.s.corrections.some((t) => /^Asked Pattern \{"drawing":"user:tile",.*\}, made nothing: its drawing was refused, so the Pattern went with it; the correction for Drawings, maps and images says why$/.test(t)),
    JSON.stringify(b.s.corrections));
  assert.deepEqual(b.s.applied, [{ part: 'pattern', lines: ['Pattern removed'] }]);
  assert.ok(!b.s.warnings.some((w) => w.id === 'missingPattern'), JSON.stringify(b.s.warnings));
  const now = await call(c, 'get_design', { room: a.s.room });
  assert.equal(now.s.design.pattern, undefined);
  assert.equal(now.s.design.assets, undefined);
});

test('a Morph map of your own goes into a room and comes back whole, as a design and as a link (D116)', async () => {
  const design = structuredClone(presets[0]);
  design.assets = { 'map:band': { kind: 'levels', name: 'Band', rows: BAND_ROWS } };
  design.form.morph = { map: 'map:band', softnessMm: 12, strengthMm: 8, repeats: 1, blend: 1 };
  const c = ctx();
  const a = await call(c, 'start_design', { design });
  assert.deepEqual(a.s.corrections, []);
  const now = await call(c, 'get_design', { room: a.s.room });
  assert.deepEqual(now.s.design.assets, design.assets);
  assert.deepEqual(now.s.design.form.morph, design.form.morph);
  const joined = await call(c, 'join_design', { link: await designLink(normaliseDesign(design), 'https://preview.example/') });
  assert.deepEqual(joined.s.corrections, []);
  assert.deepEqual(joined.s.design.assets, design.assets);
  assert.deepEqual(joined.s.design.form.morph, design.form.morph);
  assert.deepEqual(joined.s.size, now.s.size);
});
