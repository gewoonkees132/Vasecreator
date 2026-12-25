// The Pattern's drawing: a bitmap recipe (D45, D48).
//
//   { "kind": "bitmap", "columns": 6, "rows": 2, "cells": "++--++-++++-" }
//
// A bitmap is a grid of in / flat / out cells. `cells` holds one character
// per cell: '+' out, '0' flat, '-' in. It is row-major with row 0 at the
// bottom of the tile, so the first row printed is the first row written. The
// Pattern (core/layer-pattern.js) reads the cells crisp, node for node.
//
// The analytic shapes, the soft grids and the images of the Detailed morph
// went with it (D63).

/** The most cells a bitmap has across or up (D48), and levels a Morph map of your own (D116). */
export const MAX_BITMAP_CELLS = 64;
const CELL_VALUES = { '+': 1, 0: 0, '-': -1 };

const parsed = new WeakMap();

/**
 * A bitmap's cells as numbers (+1, 0 or −1), row-major from the bottom row.
 * Cached per recipe object, so evaluating a tile never parses it again.
 * @param {{ columns: number, rows: number, cells: string }} recipe
 * @returns {Int8Array}
 */
export function bitmapValues(recipe) {
  let values = parsed.get(recipe);
  if (!values) {
    values = new Int8Array(recipe.columns * recipe.rows);
    for (let i = 0; i < values.length; i++) values[i] = CELL_VALUES[recipe.cells[i]] ?? 0;
    parsed.set(recipe, values);
  }
  return values;
}

/**
 * A bitmap recipe from numbers: over ½ is out, under −½ in, the rest flat.
 * @param {number} columns
 * @param {number} rows
 * @param {ArrayLike<number>} values row-major, bottom row first
 * @returns {{ kind: 'bitmap', columns: number, rows: number, cells: string }}
 */
export function makeBitmap(columns, rows, values) {
  let cells = '';
  for (let i = 0; i < columns * rows; i++) cells += values[i] > 0.5 ? '+' : values[i] < -0.5 ? '-' : '0';
  return { kind: 'bitmap', columns, rows, cells };
}

/**
 * One row of cells laid out over a whole tile, the quick fills (D45):
 * stripes (the row alone), diagonal (each row one cell further round), brick
 * (every other row half a row round; an odd row doubles its cells so the
 * half is whole) or checker (every other row inverted).
 * @param {number[]} row values from −1 to 1
 * @param {'stripes' | 'diagonal' | 'brick' | 'checker'} layout
 */
export function fillBitmap(row, layout) {
  const n = row.length;
  if (layout === 'diagonal') {
    const values = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) values.push(row[(c + r) % n]);
    return makeBitmap(n, n, values);
  }
  if (layout === 'brick') {
    const wide = n % 2 ? row.flatMap((v) => [v, v]) : row;
    const m = wide.length;
    return makeBitmap(m, 2, [...wide, ...wide.map((_, c) => wide[(c + m / 2) % m])]);
  }
  if (layout === 'checker') return makeBitmap(n, 2, [...row, ...row.map((v) => -v)]);
  return makeBitmap(n, 1, row);
}

const isRecipeObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const quoted = (ch) => JSON.stringify(ch);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
// A drawing's words for rowsFault.
const CELLS = { cell: 'cell', marks: '+ 0 -', other: /[^+0-]/, row: 'string', mark: 'character' };

/**
 * Why a grid written as rows can't be read, in words an AI can act on, or
 * null. `rows` is a list of strings, top row first, as the grid looks on the
 * pot; row numbers count from the top, as written. A drawing (#8) and a Morph
 * map of your own (D116) are written so, each with its own words.
 * @param {unknown[]} rows
 * @param {{ cell: string, marks: string, other: RegExp, row: string, mark: string }} words
 *   what a cell is called, the marks it can be, what finds any other mark, and what to write for a row and for a cell
 * @returns {string | null}
 */
export function rowsFault(rows, { cell, marks, other, row, mark }) {
  if (rows.length === 0) return `rows is an empty list: write one ${row} per row, top row first`;
  if (rows.length > MAX_BITMAP_CELLS) return `at most ${MAX_BITMAP_CELLS} ${cell}s a side: rows has ${rows.length} rows`;
  const notText = rows.findIndex((r) => typeof r !== 'string');
  if (notText >= 0) return `row ${notText + 1} is not a string of ${marks}`;
  // The length most rows share is the grid's; the first row off it is named.
  const counts = new Map();
  for (const { length } of rows) counts.set(length, (counts.get(length) ?? 0) + 1);
  let width = rows[0].length;
  for (const [length, n] of counts) if (n > counts.get(width)) width = length;
  const off = rows.findIndex((r) => r.length !== width);
  if (off >= 0) {
    return rows.length === 2
      ? `row 1 has ${plural(rows[0].length, cell)}, row 2 has ${rows[1].length}: every row needs the same number`
      : `row ${off + 1} has ${plural(rows[off].length, cell)}, the others have ${width}`;
  }
  if (width === 0) return `the rows are empty strings: write one ${mark} per ${cell}`;
  if (width > MAX_BITMAP_CELLS) return `at most ${MAX_BITMAP_CELLS} ${cell}s a side: the rows have ${width} ${cell}s`;
  const bad = rows.findIndex((r) => other.test(r));
  return bad < 0 ? null : `only ${marks} are ${cell}s: row ${bad + 1} has ${quoted(rows[bad].match(other)[0])}`;
}

// The rows form's cells in the one form a recipe keeps: bottom row first.
const cellsOfRows = (list) => [...list].reverse().join('');

/**
 * Why a recipe isn't a drawing Vasecreator can read, in words an AI can act
 * on (#8: "row 3 has 5 cells, the others have 6"), or null when it is one.
 * Both forms count: `cells` as one string, bottom row first, with `columns`
 * and `rows` as numbers; or `rows` as a list of strings, top row first.
 * @param {unknown} recipe
 * @returns {string | null}
 */
export function recipeFault(recipe) {
  if (!isRecipeObject(recipe)) return 'recipe must be an object: { "kind": "bitmap", "rows": [...] }';
  if (recipe.kind !== 'bitmap') return 'recipe.kind must be "bitmap"';
  const { columns, rows, cells } = recipe;
  if (Array.isArray(rows)) {
    const fault = rowsFault(rows, CELLS);
    if (fault) return fault;
    const width = rows[0].length;
    if (columns !== undefined && columns !== width) return `columns is ${columns}, but the rows have ${plural(width, 'cell')}: leave columns out`;
    if (cells !== undefined && cells !== cellsOfRows(rows)) return 'rows and cells say different things: send rows alone';
    return null;
  }
  for (const [name, n] of [['columns', columns], ['rows', rows]]) {
    if (n === undefined) return `${name} is missing: a whole number from 1 to ${MAX_BITMAP_CELLS}`;
    if (!Number.isInteger(n) || n < 1) return `${name} must be a whole number from 1 to ${MAX_BITMAP_CELLS}`;
    if (n > MAX_BITMAP_CELLS) return `at most ${MAX_BITMAP_CELLS} cells a side: ${name} is ${n}`;
  }
  if (typeof cells !== 'string') return 'cells must be one string of + 0 -, bottom row first (or send rows, a list of strings, top row first)';
  if (cells.length !== columns * rows) {
    return `cells has ${plural(cells.length, 'character')}, but columns × rows is ${columns} × ${rows} = ${columns * rows}`;
  }
  const bad = cells.match(CELLS.other);
  if (bad) return `only + 0 - are cells: cells has ${quoted(bad[0])} at character ${bad.index + 1}`;
  return null;
}

/**
 * A drawing in the one form the app keeps (columns, rows, cells bottom row
 * first). The rows form (#8) is turned into it, so the rows print the way
 * they were written; a recipe already in that form comes back as it is.
 * @param {unknown} recipe
 * @returns {{ recipe: object | null, fault: string | null }} recipe is null when fault says why
 */
export function readRecipe(recipe) {
  const fault = recipeFault(recipe);
  if (fault) return { recipe: null, fault };
  if (!Array.isArray(recipe.rows)) return { recipe, fault: null };
  const { rows: list, cells: _cells, ...rest } = recipe;
  return { recipe: { ...rest, kind: 'bitmap', columns: list[0].length, rows: list.length, cells: cellsOfRows(list) }, fault: null };
}

/**
 * Throws if a recipe isn't a bitmap that can be drawn in the kept form, with
 * the reason recipeFault gives.
 * @param {object} recipe
 */
export function validateRecipe(recipe) {
  if (!isRecipeObject(recipe)) throw new TypeError('Pattern recipe must be an object');
  // The rows form is read by readRecipe first; a kept recipe has rows as a number.
  const fault = Array.isArray(recipe.rows) ? 'rows must be a number here: readRecipe turns a list of rows into cells' : recipeFault(recipe);
  if (fault) throw new RangeError(fault);
}
