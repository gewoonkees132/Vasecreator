// The Pattern's drawing (core/patterns.js): bitmap recipes, the quick fills
// and what counts as a valid recipe. The analytic shapes and soft grids of
// the Detailed morph went with it (D63).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bitmapValues, fillBitmap, makeBitmap, readRecipe, recipeFault, validateRecipe } from '../core/patterns.js';

test('a bitmap reads its cells as numbers, row-major from the bottom row', () => {
  const recipe = { kind: 'bitmap', columns: 3, rows: 2, cells: '+0--0+' };
  assert.deepEqual(Array.from(bitmapValues(recipe)), [1, 0, -1, -1, 0, 1]);
  // Cached per recipe object.
  assert.equal(bitmapValues(recipe), bitmapValues(recipe));
});

test('makeBitmap rounds numbers to out, flat or in', () => {
  assert.deepEqual(makeBitmap(4, 1, [0.9, 0.4, -0.4, -0.9]), { kind: 'bitmap', columns: 4, rows: 1, cells: '+00-' });
});

test('a brick fill shifts every other row by half a repeat', () => {
  const recipe = fillBitmap([1, -1, 1], 'brick');
  validateRecipe(recipe);
  // An odd row doubles its cells, so the half repeat is whole.
  assert.deepEqual([recipe.columns, recipe.rows, recipe.cells], [6, 2, '++--++-++++-']);
  const v = bitmapValues(recipe);
  for (let c = 0; c < 6; c++) assert.equal(v[c], v[6 + ((c + 3) % 6)], `column ${c}`);
  assert.equal(fillBitmap([1, -1], 'brick').cells, '+--+');
});

test('the other fills lay a row out as stripes, a diagonal or a checker', () => {
  assert.deepEqual(fillBitmap([1, 0, -1], 'stripes'), { kind: 'bitmap', columns: 3, rows: 1, cells: '+0-' });
  // Each row one cell further round, so an out cell climbs to the left.
  assert.equal(fillBitmap([1, 0, -1], 'diagonal').cells, '+0-0-+-+0');
  assert.equal(fillBitmap([1, 0, -1], 'checker').cells, '+0--0+');
});

test('invalid recipes are rejected: only a bitmap draws', () => {
  assert.throws(() => validateRecipe(null), TypeError);
  assert.throws(() => validateRecipe({ kind: 'shape', shape: 'flutes' }), RangeError, 'the analytic shapes are gone (D63)');
  assert.throws(() => validateRecipe({ kind: 'plain' }), RangeError);
  assert.throws(() => validateRecipe({ kind: 'motif', cells: [1, -1] }), RangeError, 'the motif kind is gone (D45)');
  assert.throws(() => validateRecipe({ kind: 'bitmap', columns: 2, rows: 1, cells: '+' }), RangeError);
  assert.throws(() => validateRecipe({ kind: 'bitmap', columns: 2, rows: 1, cells: '+x' }), RangeError);
  assert.throws(() => validateRecipe({ kind: 'bitmap', columns: 0, rows: 1, cells: '' }), RangeError);
  assert.throws(() => validateRecipe({ kind: 'bitmap', columns: 65, rows: 1, cells: '+'.repeat(65) }), RangeError);
  assert.doesNotThrow(() => validateRecipe({ kind: 'bitmap', columns: 64, rows: 64, cells: '0'.repeat(4096) }));
  assert.throws(() => validateRecipe({ kind: 'image' }), RangeError);
});
test('a drawing written as rows, top row first, is kept as cells, bottom row first (#8)', () => {
  const sent = { kind: 'bitmap', rows: ['+0', '0-', '--'] };
  assert.equal(recipeFault(sent), null);
  assert.deepEqual(readRecipe(sent).recipe, { kind: 'bitmap', columns: 2, rows: 3, cells: '--0-+0' });
  // The kept form comes back as it is, and validateRecipe takes only that form.
  const kept = { kind: 'bitmap', columns: 2, rows: 1, cells: '+-', edges: 'soft' };
  assert.equal(readRecipe(kept).recipe, kept);
  assert.throws(() => validateRecipe(sent), RangeError);
  // columns and cells may come along when they agree.
  assert.equal(recipeFault({ kind: 'bitmap', columns: 2, cells: '--0-+0', rows: ['+0', '0-', '--'] }), null);
});
test('a drawing that cannot be read says why (#8)', () => {
  const fault = (recipe) => recipeFault({ kind: 'bitmap', ...recipe });
  assert.equal(fault({ rows: ['+0+-0+', '0+0-0+', '+0+-0', '++++++'] }), 'row 3 has 5 cells, the others have 6');
  // The length most rows have is the drawing's, also when the first row is the one off it.
  assert.equal(fault({ rows: ['+0+', '0+', '+0', '0+'] }), 'row 1 has 3 cells, the others have 2');
  assert.equal(fault({ rows: ['+0', '0+0'] }), 'row 1 has 2 cells, row 2 has 3: every row needs the same number');
  assert.equal(fault({ rows: ['+0', '0x'] }), 'only + 0 - are cells: row 2 has "x"');
  assert.equal(fault({ rows: ['+ 0'] }), 'only + 0 - are cells: row 1 has " "');
  assert.equal(fault({ rows: [] }), 'rows is an empty list: write one string per row, top row first');
  assert.equal(fault({ rows: ['', ''] }), 'the rows are empty strings: write one character per cell');
  assert.equal(fault({ rows: ['+'.repeat(65)] }), 'at most 64 cells a side: the rows have 65 cells');
  assert.equal(fault({ rows: Array(65).fill('+') }), 'at most 64 cells a side: rows has 65 rows');
  assert.equal(fault({ rows: ['+0', 7] }), 'row 2 is not a string of + 0 -');
  assert.equal(fault({ rows: ['+0'], columns: 3 }), 'columns is 3, but the rows have 2 cells: leave columns out');
  assert.equal(fault({ rows: ['+0'], cells: '0+' }), 'rows and cells say different things: send rows alone');
  assert.equal(fault({ columns: 4, rows: 4, cells: '++000++000+++00' }), 'cells has 15 characters, but columns × rows is 4 × 4 = 16');
  assert.equal(fault({ columns: 2, rows: 1, cells: '+x' }), 'only + 0 - are cells: cells has "x" at character 2');
  assert.equal(fault({ columns: 65, rows: 1, cells: '+'.repeat(65) }), 'at most 64 cells a side: columns is 65');
  assert.equal(fault({ rows: 2, cells: '++' }), 'columns is missing: a whole number from 1 to 64');
  assert.equal(fault({ columns: 1.5, rows: 2, cells: '++' }), 'columns must be a whole number from 1 to 64');
  assert.equal(recipeFault({ kind: 'image' }), 'recipe.kind must be "bitmap"');
  assert.equal(recipeFault('++--'), 'recipe must be an object: { "kind": "bitmap", "rows": [...] }');
  // validateRecipe throws the same words.
  assert.throws(() => validateRecipe({ kind: 'bitmap', columns: 2, rows: 1, cells: '+x' }), { message: 'only + 0 - are cells: cells has "x" at character 2' });
});
