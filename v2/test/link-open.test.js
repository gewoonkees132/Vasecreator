import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openFromHash, LINK_FAILED } from '../ui/link-open.js';
import { unpackDesign } from '../store/link.js';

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
