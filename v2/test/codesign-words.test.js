import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORDS, hasAi, noticeRows, partLetters, setupHelpHref, stepSpoken, stepWords, usesImage, whoOf } from '../ui/codesign-words.js';

const NOW = 10_000_000;
const AI = { kind: 'ai', name: 'Claude <b>' };
const step = (over = {}) => ({ id: 's1', label: 'Height 200', time: NOW - 120_000, by: { kind: 'person' }, parts: ['shape'], lines: [], corrections: [], ...over });

test('nothing a person reads says room, tool, MCP, JSON or session', () => {
  const texts = Object.values(WORDS).flat();
  assert.ok(texts.length > 30);
  for (const text of texts) {
    assert.equal(typeof text, 'string');
    assert.doesNotMatch(text, /\b(room|tool|MCP|JSON|session)s?\b/i, text);
    assert.doesNotMatch(text, /[<>]/, text);
  }
  assert.ok(Object.isFrozen(WORDS));
  // The one sentence that may name the server (spec §6.1).
  assert.match(WORDS.kept, /kept on Vasecreator's server/);
  assert.deepEqual(Object.entries(WORDS).filter(([, v]) => /server/i.test(String(v))).map(([k]) => k), ['kept']);
  assert.equal(WORDS.setupApps.length, 2);
});
test('who made a step, in a word', () => {
  assert.deepEqual([whoOf(AI), whoOf({ kind: 'guest' }), whoOf({ kind: 'person' }), whoOf(undefined)], ['AI', 'Guest', '', '']);
});
test('the words of a step: a person\'s read as today, another hand\'s say who and which parts', () => {
  assert.equal(stepWords(step(), NOW), 'Height 200 · 2 min');
  assert.equal(stepWords(step({ time: NOW }), NOW), 'Height 200 · now');
  assert.equal(stepWords(step({ by: AI, label: 'Neck narrower', parts: ['shape', 'pattern'] }), NOW), 'AI · Shape, Pattern · Neck narrower · 2 min');
  assert.equal(stepWords(step({ by: { kind: 'guest' }, label: 'Undo', parts: ['base'] }), NOW), 'Guest · Base · Undo · 2 min');
  assert.equal(stepWords(step({ by: AI, label: 'Renamed', parts: [] }), NOW), 'AI · Renamed · 2 min');
});
test('corrections follow as lines, the room\'s and the app\'s own alike', () => {
  const words = stepWords(step({
    by: AI, label: 'Taller', parts: ['shape'],
    corrections: [{ path: 'form.height', text: 'Asked Height 2000 mm, made 1000 mm: at most 1000 mm' }, { path: 'form.height', asked: 2000, made: 1000, reason: 'at most 1000 mm' }, null, { path: 'x' }],
  }), NOW);
  assert.deepEqual(words.split('\n'), [
    'AI · Shape · Taller · 2 min',
    'Asked Height 2000 mm, made 1000 mm: at most 1000 mm',
    'Asked Height 2000 mm, made 1000 mm: at most 1000 mm',
  ]);
});
test('the part letters, and whether a history holds an AI\'s step', () => {
  assert.equal(partLetters(step({ parts: ['shape', 'pattern'] })), 'S·P');
  assert.equal(partLetters(step({ parts: ['layers', 'base', 'print'] })), 'L·B·Pr');
  assert.equal(partLetters(step({ parts: [] })), '');
  assert.equal(partLetters({}), '');
  assert.equal(hasAi([]), false);
  assert.equal(hasAi([step(), step({ by: { kind: 'guest' } })]), false);
  assert.equal(hasAi([step(), step({ by: AI })]), true);
});
test('the notice has one row per part, in the journey\'s order, over the whole burst (C70)', () => {
  const rows = noticeRows([
    { id: 4, parts: ['shape'], lines: [{ part: 'shape', lines: ['Height 170 → 200 mm'] }], corrections: [{ path: 'form.height', text: 'Asked Height 2000 mm, made 1000 mm: at most 1000 mm' }] },
    { id: 6, parts: ['pattern', 'shape'], lines: [{ part: 'pattern', lines: ['Knit, 4 mm deep'] }, { part: 'shape', lines: ['Twist 0 → 30°', 'Height 170 → 200 mm'] }],
      corrections: [{ path: 'pattern.depthMm', text: 'Asked Depth 9 mm, made 5.33 mm: at most 5.33 mm' }, { path: 'size.width_mm', text: 'Asked size.width_mm 900, made 600: at most 600 mm' }] },
  ]);
  assert.deepEqual(rows, [
    { part: 'shape', name: 'Shape', lines: ['Height 170 → 200 mm', 'Twist 0 → 30°'], steps: [4, 6],
      corrections: ['Asked Height 2000 mm, made 1000 mm: at most 1000 mm', 'Asked size.width_mm 900, made 600: at most 600 mm'] },
    { part: 'pattern', name: 'Pattern', lines: ['Knit, 4 mm deep'], steps: [6], corrections: ['Asked Depth 9 mm, made 5.33 mm: at most 5.33 mm'] },
  ]);
  assert.deepEqual(noticeRows([]), []);
  assert.deepEqual(noticeRows([{ id: 1, parts: [], lines: [], corrections: [] }]), []);
});
test('a pot uses an image when its Morph is one or it carries one', () => {
  assert.equal(usesImage({ form: { morph: null }, assets: {} }), false);
  assert.equal(usesImage({ form: { morph: { map: 'lib:lobes@1' } } }), false);
  assert.equal(usesImage({ form: { morph: { map: 'img:0123456789abcdef' } }, assets: {} }), true);
  assert.equal(usesImage({ form: {}, assets: { 'img:0123456789abcdef': { kind: 'image' } } }), true);
  assert.equal(usesImage(null), false);
});

test('the set-up has no link out while discovery is off', () => {
  assert.equal(setupHelpHref(false), null);
});
test('and one to the page for people when it is on', () => {
  assert.equal(setupHelpHref(true), '/with-an-ai/');
  assert.equal(WORDS.setupMore, 'More help');
});

// Final review M6: with an AI step in the history, a person's step is read out as it always was.
test('a person\'s step is read out as it always was; another hand\'s says who', () => {
  const mine = { id: 's2', label: 'Twist', time: NOW - 120_000, parts: ['shape'], lines: [], corrections: [] };
  assert.equal(stepSpoken(mine, NOW), 'Twist, 2 min ago');
  assert.equal(stepSpoken({ ...mine, by: { kind: 'person' } }, NOW), 'Twist, 2 min ago');
  assert.equal(stepSpoken({ ...mine, time: NOW }, NOW), 'Twist, just now');
  assert.equal(stepSpoken({ ...mine, by: AI, label: 'Neck narrower' }, NOW), 'AI · Shape · Neck narrower · 2 min');
  assert.equal(stepSpoken({ ...mine, corrections: [{ path: 'form.height', text: 'Asked 2000, made 1000' }] }, NOW), 'Twist, 2 min ago. Asked 2000, made 1000');
  // The tooltip keeps the history's own short form.
  assert.equal(stepWords(mine, NOW), 'Twist · 2 min');
});
