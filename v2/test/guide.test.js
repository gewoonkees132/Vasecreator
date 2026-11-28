import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES, GUIDE_VERSION, SERVER_INSTRUCTIONS, buildGuide } from '../core/guide.js';
import { QUESTIONS } from '../core/questions.js';
import { MORPH_MAPS } from '../core/morph.js';
import { applyPatch } from '../core/patch.js';
import { normaliseDesign } from '../core/design.js';
import { computePreview } from '../core/engine.js';
import { library, presets } from './support/fixtures.js';

test('the guide lists every preset, starter Pattern and Morph, and carries the schema', () => {
  const g = buildGuide({ presets, layerPatterns: library.layerPatterns });
  assert.deepEqual(g.presets.map((p) => p.name), presets.map((p) => p.meta.name));
  assert.deepEqual(g.patterns.map((p) => p.id), library.layerPatterns.map((p) => p.id));
  assert.deepEqual(g.morphs.map((m) => m.id), MORPH_MAPS.map((m) => m.id));
  assert.equal(g.schema.$id, 'urn:vasecreator:design:6');
  assert.deepEqual(g.questions, QUESTIONS);
});
test('every example works as written', () => {
  for (const ex of EXAMPLES) {
    const from = normaliseDesign(presets.find((p) => p.meta.name === ex.from));
    // The examples are written as change_design's arguments; size is mapped as tools.js maps it.
    const size = ex.size && { heightMm: ex.size.height_mm, widthMm: ex.size.width_mm, depthMm: ex.size.depth_mm };
    const out = applyPatch(from, ex.changes, { size });
    assert.deepEqual(out.corrections, [], ex.ask);
    assert.deepEqual(computePreview(out.design, { library }).warnings.filter((w) => w.severity !== 'ok').map((w) => w.id), [], ex.ask);
  }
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
test('the guide says the link is live, that the person changes the pot too, and where the 3D picture comes from', () => {
  assert.equal(GUIDE_VERSION, 2);
  assert.ok(SERVER_INSTRUCTIONS.length <= 600, String(SERVER_INSTRUCTIONS.length));
  const g = buildGuide({ presets, layerPatterns: library.layerPatterns });
  assert.equal(g.guideVersion, 2);
  for (const text of [SERVER_INSTRUCTIONS, g.howToWork.join(' ')]) {
    assert.match(text, /live/);
    assert.match(text, /get_design/);
    assert.match(text, /get_picture/);
    assert.doesNotMatch(text, /copy of the pot/);
  }
});
