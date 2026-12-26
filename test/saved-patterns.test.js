// Tests for My patterns (pattern studio D48, §3.9, §9): content ids for
// drawings, the entry a Save writes, normalising what comes back from
// storage, what applying an entry does to a design (presets included), and
// the name Save offers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, normaliseDesign, designsEqual, compactDesign } from '../core/design.js';
import { computePreview } from '../core/engine.js';
import { drawingId, gridOf, paintCell, recipeOf } from '../core/bitmap.js';
import { defaultPatternRange, DEPTH_BEADS, SPACING_BEADS, patternReadout } from '../core/layer-pattern.js';
import { normaliseSavedPattern, listPatterns, savePattern, deletePattern, useDb, SAVED_NAME } from '../store/assets.js';
import {
  savableEntry, applyPatternEntry, drawingKey, shownKey, layerMineEntries,
  entryNamed, suggestName, nameDrawing, drawsWith, patternSettings, savedSpacingMm,
  setLayerPattern, findLayerEntry, editorStart, writeEditorDrawing, readoutOf, syncPatternTiles, tilesKey,
} from '../ui/pattern-actions.js';
import { shapeOnly } from '../ui/steps.js';
import { library, presets } from './support/fixtures.js';

const classic = () => normaliseDesign(presets[0]);
const ZIGZAG = { kind: 'bitmap', columns: 4, rows: 2, cells: '+0-0' + '0+0-' };
const GRID = { kind: 'bitmap', columns: 4, rows: 3, cells: '+0-0' + '0000' + '-0+0' };

/** A design with a Pattern of your own, drawn in the editor and set up past its defaults. */
function withOwnPattern() {
  const d = classic();
  const start = editorStart(d, library, 'make');
  writeEditorDrawing(d, start, ZIGZAG);
  d.pattern.depthMm = 0.5;
  d.pattern.density = { by: 'points', spacingMm: 3.1, points: 120 };
  d.pattern.fade = { shape: 'middle', amount: 0.6 };
  d.pattern.softenCells = 0.75;
  d.pattern.fromLayer = 6;
  d.pattern.toLayer = 18;
  return normaliseDesign(d);
}

/** The entry Save stores, as storage hands it back. */
const stored = (entry, name = entry.name, id = `saved:${name.length}`) => normaliseSavedPattern({ ...entry, id, name, created: 1, updated: 1 });

// ---------- Content ids ----------

test('a drawing\'s id is a hash of what it draws: the same drawing, the same id', () => {
  const id = drawingId(ZIGZAG);
  assert.match(id, /^user:[0-9a-f]{16}$/);
  assert.equal(drawingId({ ...ZIGZAG }), id);
  assert.notEqual(drawingId({ ...ZIGZAG, cells: '+0-0' + '0+0+' }), id);
  assert.notEqual(drawingId({ ...ZIGZAG, columns: 2, rows: 4 }), id);              // same cells, other shape
  // A Pattern is crisp: its key ignores edges an old drawing may carry.
  assert.equal(drawingKey({ ...ZIGZAG, edges: 'round' }), id);
  assert.equal(drawingKey({ kind: 'shape', shape: 'flutes' }), null);
});

// ---------- What Save writes ----------

test('Save pattern writes the drawing, depth, density, Fade and Soften, never From / To', () => {
  const d = withOwnPattern();
  const e = savableEntry(d, library);
  assert.equal(e.kind, 'pattern');
  assert.equal(e.name, 'My pattern');
  assert.deepEqual(e.drawing, { kind: 'bitmap', columns: 4, rows: 2, cells: ZIGZAG.cells });
  assert.deepEqual(e.settings, {
    // The spacing is held to half the 8 mm bead (#14); a Pattern made new is Inset (#15).
    depthMm: 0.5, density: { by: 'points', spacingMm: 4, points: 120 }, fade: { shape: 'middle', amount: 0.6 }, softenCells: 0.75, slant: { degrees: 0, perFacet: false, toDegrees: 0 }, sits: 'inset',
  });
  assert.ok(!('fromLayer' in e.settings) && !('toLayer' in e.settings) && !('fromMm' in e.settings));
  // A starter saves too, as a drawing of its own; no Pattern, nothing to save.
  const k = classic();
  setLayerPattern(k, findLayerEntry(library, 'lib:knit@1'));
  assert.equal(savableEntry(k, library).name, 'Knit');
  assert.equal(savableEntry(classic(), library), null);
});

// ---------- Normalising what comes back from storage ----------

test('an entry from storage is checked and clamped; anything else is ignored', () => {
  const e = normaliseSavedPattern({
    id: 'saved:1', kind: 'pattern', name: '  Zigzag  ', drawing: { ...ZIGZAG, edges: 'round' },
    settings: { depthMm: 99, density: { by: 'sideways', spacingMm: -1, points: 7.6 }, fade: { shape: 'spiral', amount: 4 }, softenCells: 9 },
    created: 5, updated: 6,
  });
  assert.equal(e.name, 'Zigzag');
  assert.deepEqual(e.drawing, ZIGZAG);                                  // a Pattern is crisp
  // Held to the widest limits here; the design it is put on holds it to its own bead.
  assert.equal(e.settings.depthMm, LIMITS.patternDepthMm.max);
  assert.deepEqual(e.settings.density, { by: 'spacing', spacingMm: LIMITS.spacingMm.min, points: 8 });
  assert.deepEqual(e.settings.fade, { shape: 'even', amount: 1 });
  assert.equal(e.settings.softenCells, 1);
  assert.deepEqual([e.created, e.updated], [5, 6]);
  // Missing settings get defaults, and so does a missing name.
  const g = normaliseSavedPattern({ id: 'saved:2', kind: 'pattern', drawing: { kind: 'bitmap', columns: 2, rows: 1, cells: '+-' } });
  assert.equal(g.drawing.edges, undefined);
  assert.equal(g.name, SAVED_NAME);
  assert.deepEqual(g.settings.fade, { shape: 'even', amount: 1 });
  assert.equal(g.settings.softenCells, 0);
  // The old { id, name, recipe } records (D50), other kinds, broken drawings: not entries.
  for (const bad of [
    { id: 'user:abcd1234', name: 'Old', recipe: ZIGZAG },
    { id: 'saved:3', kind: 'morph', drawing: ZIGZAG },
    { id: 'saved:7', kind: 'detail', drawing: GRID, settings: { depthMm: 2, repeats: 6, tileHeightMm: 18 } },   // a Detailed morph swatch (D63)
    { id: 'saved:4', kind: 'pattern', drawing: { kind: 'shape', shape: 'flutes' } },
    { id: 'saved:5', kind: 'pattern', drawing: { ...ZIGZAG, cells: '+0-' } },
    { id: 'saved:6', kind: 'pattern', drawing: { kind: 'bitmap', columns: 65, rows: 1, cells: '0'.repeat(65) } },
    { kind: 'pattern', drawing: ZIGZAG },
    null, 'Zigzag',
  ]) assert.equal(normaliseSavedPattern(bad), null);
});

test('My patterns lists entries oldest first, and skips what isn\'t one', async () => {
  const records = new Map([
    ['user:old', { id: 'user:old', name: 'Old', recipe: ZIGZAG, created: 0 }],
    ['saved:b', { id: 'saved:b', kind: 'detail', name: 'Grid', drawing: GRID, settings: { depthMm: 2, repeats: 6, tileHeightMm: 18 }, created: 20 }],
    ['saved:a', { id: 'saved:a', kind: 'pattern', name: 'Zigzag', drawing: ZIGZAG, settings: {}, created: 10 }],
  ]);
  useDb({
    get: async (store, key) => structuredClone(records.get(key)),
    put: async (store, key, value) => { records.set(key, structuredClone(value)); return true; },
    delete: async (store, key) => { records.delete(key); },
    all: async () => [...records.values()].map((r) => structuredClone(r)),
  });
  // The Detailed morph's swatch stays in storage but is no entry any more (D63).
  assert.deepEqual((await listPatterns()).map((e) => e.id), ['saved:a']);
  assert.deepEqual((await listPatterns()).map((e) => e.name), ['Zigzag']);
  // Saving under an id replaces that entry and keeps when it was first saved.
  const again = await savePattern({ id: 'saved:a', kind: 'pattern', name: 'Zigzag', drawing: ZIGZAG, settings: { depthMm: 0.3 } });
  assert.equal(again.created, 10);
  assert.equal((await listPatterns())[0].settings.depthMm, 0.3);
  const added = await savePattern({ kind: 'pattern', name: 'Rib', drawing: { kind: 'bitmap', columns: 2, rows: 1, cells: '+-' }, settings: {} });
  assert.match(added.id, /^saved:[0-9a-f]{8}$/);
  await assert.rejects(savePattern({ kind: 'pattern', name: 'Bad', drawing: { kind: 'shape' } }), TypeError);
  await deletePattern('saved:a');
  assert.deepEqual((await listPatterns()).map((e) => e.name), ['Rib']);
});

// ---------- Applying ----------

test('a saved Pattern applies to every preset in one go, with the default range', () => {
  const entry = stored(savableEntry(withOwnPattern(), library), 'Zigzag');
  for (const preset of presets) {
    const d = shapeOnly(normaliseDesign(preset));      // a preset opens as a shape, without a Pattern (D52)
    const want = defaultPatternRange(d);
    applyPatternEntry(d, entry);
    const id = drawingId(ZIGZAG);
    assert.equal(d.pattern.drawing, id, preset.meta.name);
    assert.deepEqual(patternSettings(d.pattern), entry.settings);
    assert.deepEqual([d.pattern.fromLayer, d.pattern.toLayer], [want.fromLayer, want.toLayer]);
    // The design keeps its own copy, named as the entry.
    assert.deepEqual(d.assets[id], { kind: 'recipe', name: 'Zigzag', recipe: ZIGZAG });
    // It is already what normaliseDesign would make of it.
    assert.ok(designsEqual(normaliseDesign(d), d));
  }
});

test('applying keeps the design\'s own From / To, and the drawing it replaces goes', () => {
  const entry = stored(savableEntry(withOwnPattern(), library), 'Zigzag');
  const d = classic();
  const start = editorStart(d, library, 'make');
  const other = writeEditorDrawing(d, start, { kind: 'bitmap', columns: 2, rows: 1, cells: '+-' });
  d.pattern.fromLayer = 8;
  d.pattern.toLayer = 20;
  applyPatternEntry(d, entry);
  assert.deepEqual([d.pattern.fromLayer, d.pattern.toLayer], [8, 20]);
  assert.equal(d.assets[other], undefined);
  // Applying it again changes nothing.
  const once = structuredClone(d);
  applyPatternEntry(d, entry);
  assert.deepEqual(d, once);
});

test('a saved Pattern holds to the bead of the design it lands on', () => {
  const entry = stored(savableEntry(withOwnPattern(), library), 'Zigzag');
  entry.settings.depthMm = 1.4;                                          // half of a 3 mm bead is 1.5
  entry.settings.density = { by: 'spacing', spacingMm: 8, points: 96 };
  const d = classic();
  d.layers.beadWidthMm = 2;
  d.layers.layerHeightMm = 1;
  const n = normaliseDesign(d);
  applyPatternEntry(n, entry);
  assert.equal(n.pattern.depthMm, DEPTH_BEADS.max * 2);                  // half of this 2 mm bead
  assert.equal(n.pattern.density.spacingMm, SPACING_BEADS.max * 2);
  assert.ok(designsEqual(normaliseDesign(n), n));
});

test('a design that used a deleted entry still opens and prints the same, and its file carries the drawing', () => {
  const entry = stored(savableEntry(withOwnPattern(), library), 'Zigzag');
  const d = shapeOnly(normaliseDesign(presets[2]));
  applyPatternEntry(d, entry);
  // The file and a fresh load know nothing of My patterns.
  const file = JSON.parse(JSON.stringify(compactDesign(d)));
  assert.deepEqual(file.assets[d.pattern.drawing].recipe, ZIGZAG);
  const reopened = normaliseDesign(file);
  const a = computePreview(d, { library });
  const b = computePreview(reopened, { library });
  assert.equal(a.warnings.some((w) => w.id === 'missingPattern'), false);
  assert.deepEqual(b.pattern, a.pattern);
  assert.deepEqual(Array.from(b.positions), Array.from(a.positions));
});

// ---------- The picked tile ----------

test('a saved Pattern shows at its own spacing', () => {
  const pattern = stored(savableEntry(withOwnPattern(), library), 'Zigzag');
  const d = classic();
  assert.equal(savedSpacingMm(d, pattern), 8);                     // set in points: the standard, a bead width
  pattern.settings.density = { by: 'spacing', spacingMm: 4.2, points: 96 };
  assert.equal(savedSpacingMm(d, pattern), 4.2);
});

// ---------- Names ----------

// The panel's grid and the phone's carousel show the same tiles.
test('the drawing on the pot is the marked tile, at the pot\'s spacing; the others show at their own', (t) => {
  const canvas = () => ({ style: {}, getContext: () => ({ fillRect() {}, clearRect() {}, drawImage() {} }) });
  globalThis.document = { createElement: canvas };
  t.after(() => { delete globalThis.document; });
  const d = withOwnPattern();
  const saved = [stored(savableEntry(d, library), 'Mine'), stored({ ...savableEntry(d, library), drawing: GRID, settings: { ...patternSettings(d.pattern), density: { by: 'spacing', spacingMm: 11, points: 60 } } }, 'Other')];
  const entries = [library.layerPatterns[0], null, ...layerMineEntries(library, d, saved)];
  const tiles = entries.map((entry) => ({ id: entry?.id ?? null, entry, canvas: canvas(), drawn: '', btn: { setAttribute(name, value) { this[name] = value; } } }));
  const marked = syncPatternTiles(tiles, d, library);
  assert.equal(marked, tiles[2].btn, 'the saved entry of the drawing on the pot');
  assert.deepEqual(tiles.map((x) => x.btn['aria-pressed']), ['false', 'false', 'true', 'false']);
  const spacing = (x) => x.drawn.split('|')[3];
  assert.equal(spacing(tiles[2]), readoutOf(d, library).spacingMm.toFixed(2));
  assert.equal(spacing(tiles[3]), '11.00');
  assert.equal(spacing(tiles[0]), d.layers.beadWidthMm.toFixed(2), 'a starter: the standard spacing, one bead');
  assert.equal(tiles[1].drawn, '', 'None draws nothing');
  // Without a Pattern None is the one marked.
  assert.equal(syncPatternTiles(tiles, { ...d, pattern: null }, library), tiles[1].btn);
});

test('the tiles of My patterns are made again when an entry is replaced under its name', () => {
  const d = withOwnPattern();
  const e = stored(savableEntry(d, library), 'Mine');
  const key = (entry) => tilesKey(layerMineEntries(library, d, [entry]));
  assert.equal(key(e), key({ ...e }));
  assert.notEqual(key(e), key({ ...e, updated: 2 }));
});

test('Save offers the name to update: the same drawing\'s, or the drawing\'s own; a default name never replaces', () => {
  const entry = savableEntry(withOwnPattern(), library);
  assert.equal(suggestName([], entry), 'My pattern');
  const other = stored({ ...entry, drawing: { kind: 'bitmap', columns: 2, rows: 1, cells: '+-' } }, 'My pattern', 'saved:o');
  assert.equal(suggestName([other], entry), 'My pattern 2');
  const same = stored(entry, 'Zigzag', 'saved:z');
  assert.equal(suggestName([other, same], entry), 'Zigzag');
  // Saved as Zigzag and drawn on since: Save offers Zigzag again, to update it.
  const drawnOn = { ...entry, name: 'zigzag', drawing: { kind: 'bitmap', columns: 2, rows: 2, cells: '+-0+' } };
  assert.equal(suggestName([other, same], drawnOn), 'Zigzag');
  assert.equal(entryNamed([other, same], '  zigzag '), same);
  assert.equal(entryNamed([same], '   '), null);
});

test('the design\'s own copy takes the saved name; a starter keeps its own', () => {
  const d = withOwnPattern();
  const key = drawingKey(ZIGZAG);
  assert.equal(nameDrawing(d, key, 'Zigzag'), true);
  assert.equal(d.assets[d.pattern.drawing].name, 'Zigzag');
  assert.equal(nameDrawing(d, key, 'Zigzag'), false);           // already so named
  assert.equal(nameDrawing(d, drawingKey(GRID), 'Grid'), false);
  const k = classic();
  setLayerPattern(k, findLayerEntry(library, 'lib:knit@1'));
  assert.equal(nameDrawing(k, shownKey(k, library), 'My knit'), false);
});

test('deleting an entry: whether the design draws with it, so it keeps its own copy', () => {
  const pattern = stored(savableEntry(withOwnPattern(), library), 'Zigzag');
  const d = classic();
  assert.equal(drawsWith(d, library, pattern), false);
  applyPatternEntry(d, pattern);
  assert.equal(drawsWith(d, library, pattern), true);
  // Another drawing goes on while the copy stays in the design's assets.
  d.pattern.drawing = 'lib:knit@1';
  assert.equal(drawsWith(d, library, pattern), false);
});

test('a drawing edited from a saved one is a new drawing; the entry keeps its own', () => {
  const entry = stored(savableEntry(withOwnPattern(), library), 'Zigzag');
  const d = classic();
  applyPatternEntry(d, entry);
  const start = editorStart(d, library, 'edit');
  assert.equal(start.name, 'Zigzag');
  const g = paintCell(gridOf(start.recipe), 0, 0, 0);
  writeEditorDrawing(d, start, recipeOf(g));
  assert.notEqual(d.pattern.drawing, drawingId(ZIGZAG));
  assert.equal(d.assets[drawingId(ZIGZAG)], undefined);
  assert.deepEqual(entry.drawing, ZIGZAG);
  assert.deepEqual(layerMineEntries(library, d, [entry]).map((e) => e.id), [entry.id, d.pattern.drawing]);
});

test('a setup saved with a slant in cells, before #19, applies as the degrees that lean as far on this pot', () => {
  const entry = stored(savableEntry(withOwnPattern(), library), 'Zigzag');
  const old = normaliseSavedPattern({ ...entry, settings: { ...entry.settings, slant: { cells: 1, perFacet: false, toCells: 0 } } });
  assert.deepEqual(old.settings.slant, { cells: 1, perFacet: false, toCells: 0 }, 'kept as saved: degrees need a pot');
  const d = classic();
  applyPatternEntry(d, old);
  const n = patternReadout(normaliseDesign(d), library).nodes;
  assert.ok(Math.abs(d.pattern.slant.degrees - Math.min(360 / n, 8)) < 0.01, `${d.pattern.slant.degrees}° on ${n} nodes`);
  assert.ok(designsEqual(normaliseDesign(d), d), 'already what normaliseDesign makes of it');
});
