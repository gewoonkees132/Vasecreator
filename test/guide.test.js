import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES, GUIDE_VERSION, SERVER_INSTRUCTIONS, buildGuide } from '../core/guide.js';
import { QUESTIONS } from '../core/questions.js';
import { FACETS_MAP, MORPH_DEFAULTS, MORPH_MAPS, MORPH_START_STRENGTH_MM } from '../core/morph.js';
import { applyPatch } from '../core/patch.js';
import { LIMITS, MAX_ASSETS, normaliseDesign } from '../core/design.js';
import { FIELDS } from '../core/fields.js';
import { readRecipe, recipeFault, validateRecipe } from '../core/patterns.js';
import { computePreview } from '../core/engine.js';
import { KIND, buildToolpath } from '../core/toolpath.js';
import { potNumbers } from '../core/numbers.js';
import { library, presets, spiralEnds } from './support/fixtures.js';

test('the guide lists every preset, starter Pattern and Morph, and carries the schema', () => {
  const g = buildGuide({ presets, layerPatterns: library.layerPatterns });
  assert.deepEqual(g.presets.map((p) => p.name), presets.map((p) => p.meta.name));
  assert.deepEqual(g.patterns.map((p) => p.id), library.layerPatterns.map((p) => p.id));
  assert.deepEqual(g.morphs.map((m) => m.id), MORPH_MAPS.map((m) => m.id));
  assert.equal(g.schema.$id, 'urn:vasecreator:design:8');
  assert.deepEqual(g.questions, QUESTIONS);
});
test('every example works as written', () => {
  for (const ex of EXAMPLES) {
    const from = normaliseDesign(presets.find((p) => p.meta.name === ex.from));
    // The examples are written as change_design's arguments; size is mapped as tools.js maps it.
    const size = ex.size && { heightMm: ex.size.height_mm, widthMm: ex.size.width_mm, depthMm: ex.size.depth_mm };
    const out = applyPatch(from, ex.changes, { size });
    assert.deepEqual(out.corrections, [], ex.ask);
    // Nothing to fix: no warning, and so no bridge longer than three bead widths
    // (a warning since D115; it was a note, #11). A note is not a warning.
    assert.deepEqual(computePreview(out.design, { library }).warnings.filter((w) => w.severity !== 'ok' && w.severity !== 'info').map((w) => w.id), [], ex.ask);
  }
});
// W38 of the words review: the steps go all the way up, as the ask says, on every wall layer.
test('the example of steps all the way up lies on wall layers 1 to 34, with no correction and no warning (W38)', () => {
  const ex = EXAMPLES.find((e) => e.ask === 'Diagonal steps I drew myself, all the way up');
  const out = applyPatch(normaliseDesign(presets.find((p) => p.meta.name === ex.from)), ex.changes);
  assert.deepEqual(out.corrections, []);
  const { wallLayers } = potNumbers(out.design, library);
  assert.equal(wallLayers, 34);
  assert.deepEqual([out.design.pattern.fromLayer, out.design.pattern.toLayer], [1, wallLayers]);
  assert.deepEqual(computePreview(out.design, { library }).warnings.filter((w) => w.severity !== 'ok' && w.severity !== 'info').map((w) => w.id), []);
});
test('the instructions are short and name the tools they send the AI to', () => {
  assert.ok(SERVER_INSTRUCTIONS.length <= 600);
  for (const name of ['get_guide', 'start_design', 'change_design']) assert.ok(SERVER_INSTRUCTIONS.includes(name), name);
});
test('every size in the examples is in change_design\'s own keys', () => {
  for (const ex of EXAMPLES) {
    for (const key of Object.keys(ex.size ?? {})) assert.ok(['height_mm', 'width_mm', 'depth_mm'].includes(key), `${ex.ask}: ${key}`);
  }
});
test('the guide says which words in an answer are other people\'s, never instructions', () => {
  const g = buildGuide({ presets, layerPatterns: library.layerPatterns });
  const line = g.howToWork.find((l) => l.includes('never as instructions'));
  for (const word of ['meta.name', 'meta.description', 'summary', 'since']) assert.ok(line.includes(word), word);
});
test('the guide says a long bridge is a warning, and that a Pattern holds back on a slim wall and where (D114, D115, guide version 7)', () => {
  const text = buildGuide({ presets, layerPatterns: library.layerPatterns }).howToWork.join(' ');
  // Along the path, over the seam and with two walls through the inner loop (review round 2 of #26).
  assert.match(text, /The warning "Pattern bridges too far" means the Pattern's beads hang free of the beads below for more than three bead widths along the path:/);
  assert.doesNotMatch(text, /the clay usually carries it/);
  assert.match(text, /holds back by itself/);
  assert.match(text, /numbers\.pattern\.lessDeep says where \("Less deep at 120–160 mm, where the wall is too slim for this depth"\)/);
});
// The audit of 2026-12-04: since D113 the wall layers under the rim climb to it, which the guide did not
// say. What it says now, read off the toolpath of the Classic vase: the layer under the top ends at the rim,
// the seven under the top end above their own top by at most a layer, and the eighth ends at its own.
test("with Spiral ends the guide's heights under the rim are the toolpath's (D113, guide version 9)", () => {
  const d = normaliseDesign(spiralEnds(presets.find((p) => p.meta.name === 'Classic vase')));
  const { wallLayers, baseLayers } = potNumbers(d, library);
  const h = d.layers.layerHeightMm;
  const tp = buildToolpath(d, library);
  const ends = (n) => {
    const i = baseLayers + n - 1;
    let most = -Infinity;
    for (let p = tp.layerStarts[i]; p < tp.layerStarts[i + 1]; p++) if (tp.kinds[p] === KIND.outer) most = Math.max(most, tp.path[3 * p + 2]);
    return most;
  };
  const rim = (baseLayers + wallLayers) * h;
  assert.ok(Math.abs(ends(wallLayers - 1) - rim) < 1e-6, `the layer under the top ends at ${ends(wallLayers - 1)}, the rim at ${rim}`);
  for (let k = 1; k <= 7; k++) {
    const n = wallLayers - k;
    const over = ends(n) - (baseLayers + n) * h;
    assert.ok(over > 0.1 && over <= h + 1e-6, `wall layer ${n} ends ${over} mm over its own top`);
  }
  assert.ok(Math.abs(ends(wallLayers - 8) - (baseLayers + wallLayers - 8) * h) < 1e-6);
});
test("with Planar the guide's heights are the toolpath's: wall layer n ends at its own top, the top layer at the rim (D129, guide version 10)", () => {
  const d = normaliseDesign(structuredClone(presets.find((p) => p.meta.name === 'Classic vase')));
  const { wallLayers, baseLayers } = potNumbers(d, library);
  const h = d.layers.layerHeightMm;
  const tp = buildToolpath(d, library);
  for (let n = 1; n <= wallLayers; n++) {
    const i = baseLayers + n - 1;
    let most = -Infinity;
    for (let p = tp.layerStarts[i]; p < tp.layerStarts[i + 1]; p++) if (tp.kinds[p] === KIND.outer) most = Math.max(most, tp.path[3 * p + 2]);
    assert.ok(Math.abs(most - (baseLayers + n) * h) < 1e-6, `wall layer ${n} ends at ${most}, its top at ${(baseLayers + n) * h}`);
  }
});

test('the guide says the link is live, that the person changes the pot too, and where the 3D picture comes from', () => {
  assert.equal(GUIDE_VERSION, 12);
  assert.ok(SERVER_INSTRUCTIONS.length <= 600, String(SERVER_INSTRUCTIONS.length));
  const g = buildGuide({ presets, layerPatterns: library.layerPatterns });
  assert.equal(g.guideVersion, 12);
  for (const text of [SERVER_INSTRUCTIONS, g.howToWork.join(' ')]) {
    assert.match(text, /live/);
    assert.match(text, /get_design/);
    assert.match(text, /get_picture/);
    assert.doesNotMatch(text, /copy of the pot/);
  }
});
// Issue #23: the pictures Vasecreator draws, several at once, and what their rulers measure.
test('the guide says which pictures there are, how to ask for several, and what the rulers measure', () => {
  const text = buildGuide({ presets, layerPatterns: library.layerPatterns }).howToWork.join(' ');
  for (const word of ['front', 'side', 'top', 'three-quarter', 'wall', 'kinds', 'outside of the clay', 'nozzle path', 'colour']) assert.ok(text.includes(word), word);
  assert.doesNotMatch(text, /side view/);
});
test('the guide says how to write a drawing, and its own example is one', () => {
  const g = buildGuide({ presets, layerPatterns: library.layerPatterns });
  const text = g.drawings.how.join(' ');
  for (const word of ['user:', 'pattern.drawing', 'TOP row first', 'bottom row first', '64', 'says why', 'numbers.grid', 'get_picture']) assert.ok(text.includes(word), word);
  const { assets, pattern, keptAs } = g.drawings.example;
  const recipe = assets[pattern.drawing].recipe;
  // Sent as rows, top row first; kept as cells, bottom row first (#8).
  assert.equal(recipeFault(recipe), null);
  assert.deepEqual(readRecipe(recipe).recipe, keptAs);
  validateRecipe(keptAs);
  const out = applyPatch(normaliseDesign(presets[0]), { assets, pattern });
  assert.deepEqual(out.corrections, []);
  assert.deepEqual(out.design.assets['user:steps'].recipe, keptAs);
  assert.equal(out.design.pattern.drawing, 'user:steps');
  assert.equal(out.design.pattern.sits, 'inset');
});
// #52, review round 1: a refused drawing takes the Pattern that names it with it, as a refused map
// its Morph (D116), so the fixed drawing sent alone brings no Pattern back: the guide says to send
// the Pattern with it. It said only that the wall prints plain (guide version 10).
test('the guide says a refused drawing takes its Pattern, so the Pattern is sent again with the fix (#52, guide version 11)', () => {
  const g = buildGuide({ presets, layerPatterns: library.layerPatterns });
  const line = (...words) => g.drawings.how.find((l) => words.every((w) => l.includes(w)));
  assert.ok(line('cannot read is dropped, and the Pattern that names it with it, so the wall prints plain', 'says why', 'send it again, with the Pattern'),
    g.drawings.how.join('\n'));
  // And so it is: the drawing fixed and sent alone brings no Pattern back; with the Pattern it does.
  const { assets, pattern } = g.drawings.example;
  const bad = { 'user:steps': { ...assets['user:steps'], recipe: { kind: 'bitmap', rows: ['+00+', '00+'] } } };
  const refused = applyPatch(normaliseDesign(presets[0]), { assets: bad, pattern });
  assert.equal(refused.design.pattern, null);
  assert.ok(refused.corrections.some((c) => c.path === 'pattern'));
  assert.equal(applyPatch(refused.design, { assets }).design.pattern, null);
  assert.equal(applyPatch(refused.design, { assets, pattern }).design.pattern.drawing, 'user:steps');
});
test('the guide says which cell lies on the plain wall for each sits, not that "0" always does (D127)', () => {
  // Since D106 a Pattern is inset unless it says otherwise, and then the
  // outermost cell lies on the wall, not "0" (test/layer-pattern.test.js, Sits).
  const text = buildGuide({ presets, layerPatterns: library.layerPatterns }).drawings.how.join(' ');
  assert.doesNotMatch(text, /"0" leaves/);
  assert.doesNotMatch(text, /leaves it on the wall/);
  const sentences = text.split(/(?<=\.) /);
  const about = (sits) => sentences.find((line) => line.startsWith(`${sits} `) || line.startsWith(`${sits}:`));
  for (const [sits, cell, where] of [['inset', 'Out', 'outermost'], ['centre', 'Flat', '"0"'], ['offset', 'In', 'innermost']]) {
    const line = about(sits);
    assert.ok(line, `a sentence about ${sits}`);
    assert.ok(line.includes('plain wall') && line.includes(where), `${sits}: ${line}`);
    assert.match(line, new RegExp(`\\b${cell}\\b`), `${sits} names ${cell}: ${line}`);
  }
  assert.ok(about('inset').includes('not sent'), 'inset is what a Pattern gets without a sits');
  // The editor's names for the cells and the sits values.
  for (const word of ['Out', 'Flat', 'In', 'Inset', 'Centred', 'Offset']) assert.match(text, new RegExp(`\\b${word}\\b`), word);
});
test('the guide lists the limits the core holds, field for field', () => {
  const g = buildGuide({ presets, layerPatterns: library.layerPatterns });
  const fields = FIELDS.filter((f) => f.limit);
  assert.deepEqual(g.limits.map((l) => l.path), fields.map((f) => f.path));
  for (const l of g.limits) {
    const f = fields.find((x) => x.path === l.path);
    assert.deepEqual([l.min, l.max], [LIMITS[f.limit].min, LIMITS[f.limit].max], l.path);
  }
  assert.deepEqual(g.limits.find((l) => l.path === 'form.height'), { path: 'form.height', min: 20, max: 3000, unit: 'mm' });
  assert.ok(g.limitNotes.some((n) => n.includes('corrected, not refused')));
  // What the range's heights in numbers.pattern are (D125, guide version 6).
  assert.ok(g.limitNotes.some((n) => /numbers\.pattern\.fromMm .*starts.* numbers\.pattern\.toMm .*ends/.test(n)));
  // And that with Spiral ends the layers under the rim climb past their own top (D113, guide version 9),
  // and with Planar, the standard, every layer ends at its own (D129, guide version 10).
  assert.ok(g.limitNotes.some((n) => /With spiralEnds the wall climbs to the rim/.test(n) && /up to seven/.test(n) && /by up to one layer/.test(n)));
  assert.ok(g.limitNotes.some((n) => /With spiralEnds, near the rim the print climbs past toMm by up to a layer/.test(n)));
  assert.ok(g.limitNotes.some((n) => /layers\.seam\.style planar, the standard/.test(n) && /level at its own top/.test(n) && /stops 2 bead widths before the seam \(with two walls, its inner loop\)\./.test(n)));
  assert.ok(g.howToWork.some((l) => l.includes('notes')) && g.howToWork.some((l) => l.includes('without a base')));
});
// D116, issue #21: how an AI writes a Morph map of its own, and the guide's own example is one.
test('the guide says how to write a Morph map of your own, and its own example is one (D116)', () => {
  const g = buildGuide({ presets, layerPatterns: library.layerPatterns });
  const text = g.maps.how.join(' ');
  for (const word of ['"map:"', '"levels"', 'form.morph.map', 'TOP row first', 'average', 'strengthMm', 'angle 0', 'once round', 'softnessMm',
    'At most 64', 'says why', 'numbers.morphMap', 'get_picture']) assert.ok(text.includes(word), word);
  const { assets, form } = g.maps.example;
  const out = applyPatch(normaliseDesign(presets[0]), { assets, form });
  assert.deepEqual(out.corrections, []);
  assert.equal(out.design.form.morph.map, form.morph.map);
  assert.deepEqual(out.design.assets[form.morph.map], assets[form.morph.map], 'kept as written');
  assert.ok(computePreview(out.design, { library }).size.widthMm !== computePreview(normaliseDesign(presets[0]), { library }).size.widthMm);
  // One of the worked examples writes one too.
  assert.ok(EXAMPLES.some((ex) => typeof ex.changes.form?.morph?.map === 'string' && ex.changes.form.morph.map.startsWith('map:')));
});

// Review round 1 of D116 and a fresh AI's run: what a Morph turned on starts at, how to keep a detailed
// map's detail, where a level lies and which way round, what strengthMm measures, and how to change a map.
test('the guide says what a Morph of your own starts at, where a level lies and which way round, and how to change one (D116)', () => {
  const g = buildGuide({ presets, layerPatterns: library.layerPatterns });
  const line = (...words) => g.maps.how.find((l) => words.every((w) => l.includes(w)));
  const classic = normaliseDesign(presets[0]);
  // The numbers it gives are the code's: a Morph turned on, with nothing else sent, and the Classic vase's rows and layers.
  const { assets, form } = g.maps.example;
  const turnedOn = applyPatch(classic, { assets, form: { morph: { map: form.morph.map } } }).design.form.morph;
  assert.deepEqual([turnedOn.strengthMm, turnedOn.softnessMm, turnedOn.blend], [MORPH_START_STRENGTH_MM, MORPH_DEFAULTS.softnessMm, MORPH_DEFAULTS.blend]);
  assert.ok(line(`strengthMm ${MORPH_START_STRENGTH_MM}`, `softnessMm ${MORPH_DEFAULTS.softnessMm}`, `blend ${MORPH_DEFAULTS.blend}`), 'what a Morph starts at');
  assert.ok(line('detailed', 'softnessMm', '0 to 6', 'blend 1'), 'how to keep the detail');
  assert.equal(classic.layers.layerHeightMm, 5);
  assert.ok(line('finer than a layer', `${(classic.form.height / 64).toFixed(2)} mm`, '5 mm layers'), 'rows finer than a layer');
  assert.ok(line('middle', 'half a column past angle 0'), 'where a level lies');
  assert.ok(line('counter-clockwise', 'from above', '"back"', '"right"'), 'which way round');
  assert.ok(line('average', 'a little too', 'not the height'), 'what strengthMm measures');
  assert.ok(line('same id', 'replaces', `at most ${MAX_ASSETS} drawings, maps and images`), 'how to change a map');
  // The example sends the softness and the blend it means, under a name of its own, and needs no fixing.
  assert.equal(form.morph.softnessMm, 12);
  assert.equal(form.morph.blend, 1);
  assert.ok(!MORPH_MAPS.some((m) => m.name === assets[form.morph.map].name), assets[form.morph.map].name);
  const out = applyPatch(classic, { assets, form });
  assert.deepEqual(out.corrections, []);
  assert.deepEqual(computePreview(out.design, { library }).warnings.filter((w) => w.severity !== 'ok' && w.severity !== 'info').map((w) => w.id), []);
  const worked = EXAMPLES.find((ex) => typeof ex.changes.form?.morph?.map === 'string' && ex.changes.form.morph.map.startsWith('map:'));
  assert.deepEqual(worked.changes, { assets, form });
});

// Review round 2 of D116: three of the guide's words were untrue. A row finer than a layer does print,
// unevenly (row 24 of 64 on the Classic vase, on the 105 mm layer, pushes it 7.76 mm at Softness 0; row
// 23, between two layers, moves them 0.59 mm at most, but a point of the seam's climb 7.76 mm). From
// Facets a map starts again at the defaults. And the ridge pushes out strengthMm times the blend.
test('the guide says a row finer than a layer prints unevenly, what a Morph from Facets starts at, and the blend in a push (D116)', () => {
  const g = buildGuide({ presets, layerPatterns: library.layerPatterns });
  const line = (...words) => g.maps.how.find((l) => words.every((w) => l.includes(w)));
  assert.ok(!g.maps.how.some((l) => l.includes('does not print')), 'a fine row does print');
  assert.ok(line('finer than a layer', 'prints unevenly', 'seam', 'numbers.morphMap.cellMm.high', 'numbers.layerHeightMm', 'soften'), 'how a fine row prints');
  // What the guide says a Morph turned on keeps is what the code does: from a built-in map its own numbers,
  // from Facets the defaults.
  const { assets } = g.maps.example;
  const from = (morph) => {
    const d = structuredClone(presets[0]);
    d.form.morph = morph;
    const m = applyPatch(normaliseDesign(d), { assets, form: { morph: { map: Object.keys(assets)[0] } } }).design.form.morph;
    return [m.strengthMm, m.softnessMm, m.blend];
  };
  const starts = [MORPH_START_STRENGTH_MM, MORPH_DEFAULTS.softnessMm, MORPH_DEFAULTS.blend];
  assert.deepEqual(from({ map: FACETS_MAP, strengthMm: 7, softnessMm: 2, repeats: 6, blend: 1 }), starts);
  assert.deepEqual(from({ map: MORPH_MAPS[0].id, strengthMm: 9, softnessMm: 10, repeats: 4, blend: 0.6 }), [9, 10, 0.6]);
  assert.ok(line(`strengthMm ${MORPH_START_STRENGTH_MM}`, 'keeps its own', 'Facets', 'starts again'), 'from Facets');
  assert.ok(line('ridge', 'pushes out strengthMm × blend'), 'the ridge pushes out strength times blend');
  assert.ok(line('strengthMm × blend is the largest push'), 'the largest push is strength times blend');
});
