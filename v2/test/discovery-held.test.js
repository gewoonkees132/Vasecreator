// The guard of D93: while DISCOVERY_ON is false nothing that lists or links
// Vasecreator's AI address is in the repository (the site serves all of it);
// once it is true, everything is, and fresh. The rules are in
// tools/discovery-guard.mjs and are tried here on scratch sites both ways,
// then on this repository as it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DISCOVERY_ON } from '../core/discovery.js';
import { applyHint, discoveryFiles } from '../tools/discovery-files.mjs';
import { heldProblems, siteRootOf } from '../tools/discovery-guard.mjs';

const APP_DIR = fileURLToPath(new URL('..', import.meta.url));
const PAGE = '<html><head><meta name="robots" content="noindex"></head><body><p>x</p></body></html>';

// A scratch repository laid out as today: the app in v2/, the site's root above it.
function repo({ files = [], hint = false, noindex = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'vasecreator-held-'));
  const app = join(root, 'v2');
  mkdirSync(join(app, 'core'), { recursive: true });
  mkdirSync(join(app, 'server'), { recursive: true });
  const page = noindex ? PAGE : PAGE.replace('<meta name="robots" content="noindex">', '');
  writeFileSync(join(root, 'index.html'), hint ? applyHint(page) : page);
  writeFileSync(join(app, 'index.html'), page);
  writeFileSync(join(root, 'robots.txt'), 'User-agent: *\nDisallow:\n');
  writeFileSync(join(app, 'server', 'wrangler.production.jsonc'), '{ "routes": [{ "pattern": "vasecreator.com/v2/mcp" }] }\n');
  for (const f of files) {
    mkdirSync(dirname(join(root, f.path)), { recursive: true });
    writeFileSync(join(root, f.path), f.text);
  }
  return { root, app, done: () => rmSync(root, { recursive: true, force: true }) };
}

test('the site\'s root is above v2/ today, and the app\'s own folder after the swap', () => {
  const r = repo();
  try {
    assert.equal(siteRootOf(r.app), r.root);
    assert.equal(siteRootOf(r.root), r.root);
  } finally {
    r.done();
  }
});

test('off: a clean repository passes', () => {
  const r = repo();
  try {
    assert.deepEqual(heldProblems(r.app, false), []);
  } finally {
    r.done();
  }
});

test('off: any discovery file, the hint, a card route or llms.txt in robots.txt is caught', () => {
  const cases = [
    [{ files: [{ path: 'llms.txt', text: 'x' }] }, /llms\.txt/],
    [{ files: [{ path: 'v2/llms.txt', text: 'x' }] }, /llms\.txt/],
    [{ files: [{ path: '.well-known/anything', text: 'x' }] }, /\.well-known/],
    [{ files: [{ path: 'server.json', text: '{}' }] }, /server\.json/],
    [{ files: [{ path: 'with-an-ai/index.html', text: 'x' }] }, /with-an-ai/],
    [{ files: [{ path: 'v2/privacy/index.html', text: 'x' }] }, /privacy/],
    [{ hint: true }, /hint/],
  ];
  for (const [setup, needle] of cases) {
    const r = repo(setup);
    try {
      const problems = heldProblems(r.app, false);
      assert.ok(problems.some((p) => needle.test(p)), `${needle}: ${problems.join(' | ')}`);
    } finally {
      r.done();
    }
  }
  const r = repo();
  try {
    writeFileSync(join(r.app, 'server', 'wrangler.production.jsonc'), '{ "routes": [{ "pattern": "vasecreator.com/mcp/server-card" }] }\n');
    writeFileSync(join(r.root, 'robots.txt'), 'User-agent: *\nDisallow:\n# llms.txt\n');
    const problems = heldProblems(r.app, false);
    assert.ok(problems.some((p) => /server-card/.test(p)), problems.join(' | '));
    assert.ok(problems.some((p) => /robots\.txt/.test(p)), problems.join(' | '));
  } finally {
    r.done();
  }
});

test('on: everything must be there, fresh, with the hint and without noindex', () => {
  const full = repo({ files: discoveryFiles({}), hint: true, noindex: false });
  try {
    assert.deepEqual(heldProblems(full.app, true), []);
  } finally {
    full.done();
  }
  const files = discoveryFiles({});
  for (const [setup, needle] of [
    [{ files: files.slice(1), hint: true, noindex: false }, /llms\.txt/],
    [{ files: files.map((f) => (f.path === 'llms.txt' ? { ...f, text: 'old' } : f)), hint: true, noindex: false }, /llms\.txt/],
    [{ files, hint: false, noindex: false }, /hint/],
    [{ files, hint: true, noindex: true }, /noindex/],
  ]) {
    const r = repo(setup);
    try {
      const problems = heldProblems(r.app, true);
      assert.ok(problems.some((p) => needle.test(p)), `${needle}: ${problems.join(' | ')}`);
    } finally {
      r.done();
    }
  }
});

test('on: a file checked out with Windows line ends still counts as fresh', () => {
  const files = discoveryFiles({}).map((f) => ({ ...f, text: f.text.replace(/\n/g, '\r\n') }));
  const r = repo({ files, hint: true, noindex: false });
  try {
    assert.deepEqual(heldProblems(r.app, true), []);
  } finally {
    r.done();
  }
});

test('this repository is as DISCOVERY_ON says', () => {
  assert.deepEqual(heldProblems(APP_DIR, DISCOVERY_ON), []);
});
