// Writes library/design.schema.json from the field catalogue.
// `--check` writes nothing and exits 1 when the file is stale.
import { readFileSync, writeFileSync } from 'node:fs';
import { schemaText } from '../core/schema.js';

const file = new URL('../library/design.schema.json', import.meta.url);
const text = schemaText();

if (process.argv.includes('--check')) {
  let current = null;
  try { current = readFileSync(file, 'utf8').replace(/\r\n/g, '\n'); } catch { /* missing counts as stale */ }
  if (current !== text) {
    console.error('library/design.schema.json is stale: run `npm run schema`.');
    process.exit(1);
  }
} else {
  writeFileSync(file, text);
  console.log('wrote library/design.schema.json');
}
