import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openFromHash, LINK_FAILED } from '../ui/link-open.js';
import { unpackDesign } from '../store/link.js';
import { WORDS } from '../ui/codesign-words.js';

const run = async (hash) => {
  const calls = [];
  const result = await openFromHash(hash, {
    unpack: unpackDesign,
    open: (design, name, corrections) => calls.push(['open', design.form.height, name, corrections.length]),
    say: (text) => calls.push(['say', text]),
    clear: () => calls.push(['clear']),
  });
  return [result, calls];
};
const hashOf = (json) => `#design=${encodeURIComponent(JSON.stringify(json))}`;

test('a design link opens, corrected, and leaves the address bar', async () => {
  assert.deepEqual(await run(hashOf({ schema: 'vasecreator/design', meta: { name: 'Tall' }, form: { height: 2000 } })),
    ['opened', [['open', 1000, 'Tall', 1], ['clear']]]);
  assert.deepEqual(await run(hashOf({ form: { height: 120 } })), ['opened', [['open', 120, 'Design from a link', 0], ['clear']]]);
});
test('what is not a design, or newer than this app, leaves the last design open', async () => {
  for (const json of [{ hello: 1 }, { schema: 'vasecreator/design', version: 99, form: {} }, { schema: 'other', form: {} }]) {
    assert.deepEqual(await run(hashOf(json)), ['failed', [['say', LINK_FAILED], ['clear']]], JSON.stringify(json));
  }
  assert.deepEqual(await run('#design=z.!!!!'), ['failed', [['say', LINK_FAILED], ['clear']]]);
});
test('no link and co-design links do nothing here', async () => {
  for (const hash of ['', '#', '#with=k7m2fq9xd0a1b2c3', '#other']) assert.deepEqual(await run(hash), ['none', []], hash);
});

test('an address bar that cannot be cleared does not undo an open', async () => {
  const opened = [];
  const result = await openFromHash(hashOf({ form: { height: 120 } }), {
    unpack: unpackDesign, open: (d) => opened.push(d.form.height), say: () => {}, clear: () => { throw new Error('no'); },
  });
  assert.deepEqual([result, opened], ['opened', [120]]);
});

test('an open that throws gives no "could not be read" note, and clears', async () => {
  const calls = [];
  const warn = console.warn;
  console.warn = () => {};
  try {
    const result = await openFromHash(hashOf({ form: { height: 120 } }), {
      unpack: unpackDesign, open: () => { throw new Error('half open'); }, say: (t) => calls.push(['say', t]), clear: () => calls.push(['clear']),
    });
    assert.deepEqual([result, calls], ['failed', [['clear']]]);
  } finally {
    console.warn = warn;
  }
});

// Co-design slice 3: a link that opens the pot live.
const ROOM = 'k7m2fq9xd0a1b2c3d4e5f6';
const runWith = async (hash, join) => {
  const calls = [];
  const result = await openFromHash(hash, {
    unpack: unpackDesign,
    open: () => calls.push(['open']),
    say: (text) => calls.push(['say', text]),
    clear: () => calls.push(['clear']),
    join: join && (async (room) => { calls.push(['join', room]); return join(room); }),
  });
  return [result, calls];
};

test('a co-design link joins its pot and leaves the address bar', async () => {
  assert.deepEqual(await runWith(`#with=${ROOM}`, () => 'joined'), ['joined', [['join', ROOM], ['clear']]]);
  assert.deepEqual(await runWith(`#with=${ROOM}.`, () => 'joined'), ['joined', [['join', ROOM], ['clear']]]);
});
test('a co-design link that has ended, or cannot be reached, says so and leaves the last design open', async () => {
  assert.deepEqual(await runWith(`#with=${ROOM}`, () => 'gone'), ['failed', [['join', ROOM], ['say', WORDS.gone], ['clear']]]);
  assert.deepEqual(await runWith(`#with=${ROOM}`, () => 'unavailable'), ['failed', [['join', ROOM], ['say', WORDS.unavailable], ['clear']]]);
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.deepEqual(await runWith(`#with=${ROOM}`, () => { throw new Error('no socket here'); }), ['failed', [['join', ROOM], ['say', WORDS.unavailable], ['clear']]]);
  } finally {
    console.warn = warn;
  }
});
test('without the app\'s co-design a co-design link does nothing, as before', async () => {
  assert.deepEqual(await runWith(`#with=${ROOM}`, null), ['none', []]);
});

// Final review M7: a link overtaken by a later one says nothing; the later one does the rest.
test('a co-design link overtaken by another says nothing and leaves the address bar to it', async () => {
  assert.deepEqual(await runWith(`#with=${ROOM}`, () => ({ superseded: true })), ['superseded', [['join', ROOM]]]);
});
