// The printer profile (core/printer.js): what a saved one becomes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRINTER_LIMITS, defaultPrinter, normalisePrinter } from '../core/printer.js';
import { leafPaths } from '../core/fields.js';
import { setAt, valueAt } from '../core/patch.js';

const usual = defaultPrinter();
const WORDS = { status: 'verified', 'machine.origin': 'centre', 'machine.firmware': 'klipper', 'extrusion.eMode': 'absolute' };
// The printer that one field set to `value` becomes, at that field.
const made = (path, value) => {
  const asked = defaultPrinter();
  setAt(asked, path, value);
  return valueAt(normalisePrinter(asked), path);
};

test('every field of a saved printer is kept', () => {
  const saved = defaultPrinter();
  for (const path of leafPaths(usual)) {
    if (path === 'schema' || path === 'version') continue;
    setAt(saved, path, WORDS[path] ?? PRINTER_LIMITS[path]?.max ?? `my ${path}`);
    assert.notEqual(valueAt(saved, path), valueAt(usual, path), path);
  }
  assert.deepEqual(normalisePrinter(saved), saved);
});

test('a number is held in its range, and what can\'t be read is the usual one', () => {
  for (const [path, { min, max }] of Object.entries(PRINTER_LIMITS)) {
    assert.equal(made(path, min - 1), min, path);
    assert.equal(made(path, max + 1), max, path);
    for (const odd of ['12', null, NaN, [5], {}]) assert.equal(made(path, odd), valueAt(usual, path), path);
  }
  // Loops are whole, and nothing else is.
  assert.equal(made('skirt.loops', 2.6), 3);
  assert.equal(made('end.liftMm', 7.25), 7.25);
  for (const path of Object.keys(WORDS)) assert.equal(made(path, 'plasma'), valueAt(usual, path), path);
  assert.equal(made('templates.refill', 5), usual.templates.refill);
  // An empty template is one; an empty name is not.
  assert.equal(made('templates.end', ''), '');
  assert.equal(made('name', ''), usual.name);
  for (const odd of [null, 'x', 5, [1]]) assert.deepEqual(normalisePrinter({ machine: odd, speeds: odd }), usual);
});

test('nothing saved is the usual printer, a field it does not have goes, and only a printer is read', () => {
  assert.deepEqual(normalisePrinter(null), usual);
  assert.deepEqual(normalisePrinter(undefined), usual);
  assert.deepEqual(normalisePrinter({ colour: 'red', machine: { wheels: 4 }, version: 9 }), usual);
  for (const odd of ['x', 5, [], { schema: 'vasecreator/design' }]) assert.throws(() => normalisePrinter(odd), TypeError);
});

test('the Print panel edits every field but the name and the status', () => {
  const code = readFileSync(new URL('../ui/print.js', import.meta.url), 'utf8');
  const edited = [...code.matchAll(/ path: '([\w.]+)'/g)].map(([, path]) => path);
  const others = ['schema', 'version', 'id', 'name', 'status'];
  assert.deepEqual(edited.sort(), leafPaths(usual).filter((path) => !others.includes(path)).sort());
});
