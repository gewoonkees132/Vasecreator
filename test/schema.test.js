import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildDesignSchema, schemaText } from '../core/schema.js';
import { QUESTIONS } from '../core/questions.js';
import { FIELDS, leafPaths } from '../core/fields.js';
import { INTERPS, normaliseDesign } from '../core/design.js';
import { presets } from './support/fixtures.js';

test('the published file is what the code generates', () => {
  assert.equal(readFileSync(new URL('../library/design.schema.json', import.meta.url), 'utf8').replace(/\r\n/g, '\n'), schemaText());
});
test('the schema names no limits (D90)', () => {
  const banned = /"(minimum|maximum|exclusiveMinimum|exclusiveMaximum|minItems|maxItems|multipleOf)"/;
  assert.equal(banned.test(schemaText()), false);
});
test('every leaf of every preset has a property', () => {
  const at = (schema, path) => path.split('.').reduce((s, k) => s?.properties?.[k], schema);
  const schema = buildDesignSchema();
  for (const p of presets) for (const path of leafPaths(normaliseDesign(p))) {
    if (!path.startsWith('meta.') && !path.startsWith('assets.')) assert.ok(at(schema, path), path);
  }
});
test('questions and fields point at each other', () => {
  const ids = new Set(QUESTIONS.map((q) => q.id));
  for (const f of FIELDS) if (f.ask) assert.ok(ids.has(f.ask), f.path);
  for (const q of QUESTIONS) assert.ok(FIELDS.some((f) => f.ask === q.id), q.id);
  assert.equal(buildDesignSchema().properties.form.properties.height['x-ask'], 'size');
  assert.deepEqual(buildDesignSchema().properties.form.properties.profile.properties.interp.enum, INTERPS);
});
