// The import rules of ARCHITECTURE.md, checked on every module of the app, the
// server and the tools: who may import what, and no import cycles. Protected by
// the maintainer fence: only the owner changes these rules.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FOLDERS = ['core', 'render', 'store', 'worker', 'ui', 'server', 'tools'];

// Who may import what, by path prefix; a file follows the longest prefix that
// matches it. A prefix ending in / or : covers what starts with it; any other
// covers itself and what lies below it (three covers three/addons/…).
const APP_SERVER = ['core/', 'server/', 'library/', 'store/link.js'];
const RULES = {
  'core/': ['core/'],
  'render/': ['core/', 'render/', 'three'],
  'store/': ['core/', 'store/'],
  'worker/': ['core/', 'worker/'],
  'ui/': ['core/', 'store/', 'ui/'],
  'main.js': ['core/', 'render/', 'store/', 'ui/', 'worker/'],
  'server/': APP_SERVER,
  'server/room-object.js': [...APP_SERVER, 'cloudflare:workers'],
  'server/check.mjs': [...APP_SERVER, 'node:'],
  'tools/': ['core/', 'server/', 'tools/', 'library/', 'node:'],
};

const covers = (prefix, path) =>
  /[/:]$/.test(prefix) ? path.startsWith(prefix) : path === prefix || path.startsWith(`${prefix}/`);

function modules() {
  const found = ['main.js'];
  const walk = (dir) => {
    for (const name of readdirSync(join(ROOT, dir))) {
      const path = `${dir}/${name}`;
      if (name === 'node_modules') continue;
      if (statSync(join(ROOT, path)).isDirectory()) walk(path);
      else if (/\.m?js$/.test(name)) found.push(path);
    }
  };
  FOLDERS.forEach(walk);
  return found;
}

// What a module imports, comments left out: `import … from`, `export … from`,
// `import '…'`, `import('…')` and a worker's `new URL('….js', import.meta.url)`.
// Relative paths come back from the repository root; bare names as written.
const IMPORT = /\b(?:import|export)\s[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(?\s*['"]([^'"]+)['"]|\bnew URL\(\s*['"]([^'"]+\.m?js)['"]/g;
function importsOf(file) {
  const code = readFileSync(join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  return [...code.matchAll(IMPORT)].map((m) => {
    const spec = m[1] ?? m[2] ?? m[3];
    return spec.startsWith('.') ? posix.normalize(posix.join(posix.dirname(file), spec)) : spec;
  });
}

const graph = new Map(modules().map((file) => [file, importsOf(file)]));

test('each module imports only what ARCHITECTURE.md allows it', () => {
  const broken = [];
  for (const [file, imports] of graph) {
    const rule = Object.keys(RULES).filter((prefix) => covers(prefix, file)).sort((a, b) => b.length - a.length)[0];
    if (!rule) { broken.push(`${file}: no rule covers this module`); continue; }
    for (const target of imports) {
      if (!RULES[rule].some((prefix) => covers(prefix, target))) broken.push(`${file} imports ${target}`);
    }
  }
  assert.deepEqual(broken, []);
});

test('no import cycles between modules', () => {
  const state = new Map();
  const cycles = [];
  const visit = (file, path) => {
    state.set(file, 'open');
    for (const next of graph.get(file) ?? []) {
      if (!graph.has(next)) continue;
      if (state.get(next) === 'open') cycles.push([...path.slice(path.indexOf(next)), next].join(' -> '));
      else if (!state.has(next)) visit(next, [...path, next]);
    }
    state.set(file, 'done');
  };
  for (const file of graph.keys()) if (!state.has(file)) visit(file, [file]);
  assert.deepEqual(cycles, []);
});

test('the rules see the imports they are about', () => {
  assert.ok(graph.size > 50, `only ${graph.size} modules found`);
  assert.ok(graph.get('server/room-object.js').includes('cloudflare:workers'));
  assert.ok(graph.get('worker/client.js').includes('worker/engine.worker.js'));
  assert.ok([...graph.values()].flat().some((target) => target === 'three'));
});
