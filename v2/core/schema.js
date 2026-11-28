// The published JSON Schema of a design, generated from the field catalogue so
// an AI reads the same names, parts and units the app shows. It names no
// limits (D90): the core corrects a value and says so, it does not refuse it.
// Run `npm run schema` after changing a field.

import { DESIGN_VERSION } from './design.js';
import { FIELDS, PARTS, PART_NAMES } from './fields.js';
import { HOW_TO_ASK, QUESTIONS } from './questions.js';

// The three envelope fields are 'text' in the catalogue, but version is a number.
const TOP_TYPE = { version: 'number' };
const KNOT = {
  type: 'object',
  additionalProperties: false,
  required: ['z', 'r'],
  properties: {
    z: { type: 'number', 'x-unit': 'mm' },
    r: { type: 'number', 'x-unit': 'mm' },
    corner: { type: 'number', 'x-unit': 'mm', description: 'The corner radius in mm at this point; it overrides the general corner radius of an Angular outline.' },
    sharp: { type: 'boolean', description: 'True makes this point a sharp corner instead of a smooth bend.' },
  },
};

const JSON_TYPE = { number: 'number', integer: 'integer', boolean: 'boolean', text: 'string' };

function leafSchema(field) {
  const out = { title: field.label, description: field.about };
  if (field.type === 'points') out.type = 'array', out.items = structuredClone(KNOT);
  else if (field.type === 'assets') out.type = 'object';
  else if (field.type === 'option') out.type = 'string', out.enum = [...field.options];
  else out.type = TOP_TYPE[field.path] ?? JSON_TYPE[field.type];
  if (field.unit) out['x-unit'] = field.unit;
  if (field.part) out['x-part'] = field.part;
  if (field.ask) out['x-ask'] = field.ask;
  if (field.optionLabels) out['x-option-labels'] = { ...field.optionLabels };
  return out;
}

export function buildDesignSchema() {
  const root = { type: 'object', additionalProperties: false, properties: {} };
  const nullable = new Set(FIELDS.map((f) => f.nullable).filter(Boolean));
  for (const field of FIELDS) {
    const keys = field.path.split('.');
    let node = root;
    let path = '';
    for (const key of keys.slice(0, -1)) {
      path = path ? `${path}.${key}` : key;
      node.properties[key] ??= {
        type: nullable.has(path) ? ['object', 'null'] : 'object',
        additionalProperties: false,
        properties: {},
      };
      node = node.properties[key];
    }
    node.properties[keys[keys.length - 1]] = leafSchema(field);
  }
  // Drawings and images are the person's own and keyed by id; a note may say anything.
  delete root.properties.assets.additionalProperties;
  root.properties.meta.additionalProperties = true;
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    // Version 6 is the design's, not the app's: the id must not move at the swap.
    $id: `urn:vasecreator:design:${DESIGN_VERSION}`,
    title: 'Vasecreator design',
    description: 'A pot for clay printing. Every length is in millimetres. Leave out what you do not know: the app fills in the standards.',
    type: 'object',
    required: ['schema'],
    additionalProperties: false,
    properties: root.properties,
    'x-parts': PARTS.map((id) => ({ id, name: PART_NAMES[id] })),
    'x-questions': QUESTIONS.map((q) => ({ ...q })),
    'x-how-to-ask': [...HOW_TO_ASK],
  };
}

export function schemaText() {
  return `${JSON.stringify(buildDesignSchema(), null, 2)}\n`;
}
