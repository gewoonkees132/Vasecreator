import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DISCOVERY_ON, registryEntry } from '../core/discovery.js';
import { TOOLS } from '../server/tools.js';
import {
  HINT_BODY, HINT_HEAD, applyHint, discoveryFiles, hasHint, headersText, registryFile,
} from '../tools/discovery-files.mjs';

const COMMAND = fileURLToPath(new URL('../tools/build-discovery.mjs', import.meta.url));
const PAGE = '<html><head></head><body><p>x</p></body></html>';

const scratch = () => mkdtempSync(join(tmpdir(), 'vasecreator-discovery-'));
// Every file under a directory, by its path from there, with its bytes.
function tree(dir, base = dir) {
  const out = {};
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) Object.assign(out, tree(full, base));
    else out[full.slice(base.length + 1).replace(/\\/g, '/')] = readFileSync(full).toString('base64');
  }
  return out;
}
function run(args) {
  try {
    return { code: 0, out: execFileSync(process.execPath, [COMMAND, ...args], { encoding: 'utf8', stdio: 'pipe' }) };
  } catch (e) {
    return { code: e.status, out: String(e.stdout) + String(e.stderr) };
  }
}
// Asynchronous, so a server in this process can answer the command.
const runAsync = (args) => new Promise((resolve) => {
  execFile(process.execPath, [COMMAND, ...args], { encoding: 'utf8' }, (err, stdout, stderr) => {
    resolve({ code: err ? err.code : 0, out: stdout + stderr });
  });
});

test('the files are the six, and the proof only with a key', () => {
  assert.deepEqual(discoveryFiles({}).map((f) => f.path), [
    'llms.txt', '.well-known/ai-catalog.json', 'with-an-ai/index.html', 'privacy/index.html', 'terms/index.html', 'sitemap.xml',
  ]);
  const withKey = discoveryFiles({ registryKey: 'abc=' });
  assert.equal(withKey.length, 7);
  assert.deepEqual(withKey[6], { path: '.well-known/mcp-registry-auth', type: 'text/plain', text: 'v=MCPv1; k=ed25519; p=abc=' });
  for (const f of withKey) {
    assert.equal(typeof f.text, 'string');
    assert.match(f.type, /^[a-z]+\/[a-z.+-]+(; charset=utf-8)?$/);
  }
});

test('a registry key that is no base64 is refused', () => {
  assert.throws(() => discoveryFiles({ registryKey: 'abc; p=evil' }), /registry key/);
  assert.throws(() => discoveryFiles({ registryKey: '' }), /registry key/);
});

test('llms.txt lists the seven tools the server has', () => {
  const llms = discoveryFiles({}).find((f) => f.path === 'llms.txt').text;
  assert.equal(TOOLS.length, 7);
  for (const tool of TOOLS) assert.ok(llms.includes(`- ${tool.name}: ${tool.title}`), tool.name);
});

test('the catalog is sent as an AI catalog, and server.json is the registry entry', () => {
  const catalog = discoveryFiles({}).find((f) => f.path === '.well-known/ai-catalog.json');
  assert.equal(catalog.type, 'application/ai-catalog+json');
  assert.ok(catalog.text.endsWith('\n'));
  assert.deepEqual(JSON.parse(registryFile()), registryEntry());
});

test('the hint goes in once', () => {
  const once = applyHint(PAGE);
  assert.equal(hasHint(PAGE), false);
  assert.equal(hasHint(once), true);
  assert.ok(once.indexOf(HINT_HEAD) < once.indexOf('</head>'));
  assert.ok(once.includes(`<body>${HINT_BODY}`));
  assert.equal(applyHint(once), once);
  const classed = applyHint('<html><head></head><body class="a" data-x="1"><p>x</p></body></html>');
  assert.ok(classed.includes(`<body class="a" data-x="1">${HINT_BODY}`));
  for (const part of [HINT_HEAD, HINT_BODY]) {
    assert.ok(part.startsWith('<!-- discovery -->') && part.endsWith('<!-- /discovery -->'));
  }
  assert.match(HINT_HEAD, /<link rel="describedby" href="\/llms\.txt">/);
  assert.match(HINT_HEAD, /<link rel="ai-catalog" type="application\/ai-catalog\+json" href="\/\.well-known\/ai-catalog\.json">/);
  assert.match(HINT_BODY, /<noscript>[\s\S]*https:\/\/vasecreator\.com\/mcp[\s\S]*\/llms\.txt[\s\S]*<\/noscript>/);
});

test('a hint from an older build is replaced, not doubled', () => {
  const old = PAGE.replace('</head>', '<!-- discovery -->old<!-- /discovery --></head>').replace('<body>', '<body><!-- discovery -->old<!-- /discovery -->');
  const fresh = applyHint(old);
  assert.equal(fresh, applyHint(PAGE));
});

test('a page without a head or a body is refused', () => {
  assert.throws(() => applyHint('<p>x</p>'));
  assert.throws(() => applyHint('<html><head></head><p>x</p></html>'));
});

test('the site\'s headers gain the discovery blocks once, and keep what was there', () => {
  const existing = '/v2/*\n  X-Robots-Tag: noindex\n';
  const once = headersText(existing);
  assert.ok(once.startsWith(existing));
  assert.match(once, /\/\.well-known\/ai-catalog\.json\n {2}Content-Type: application\/ai-catalog\+json\n {2}Access-Control-Allow-Origin: \*/);
  assert.match(once, /\/\.well-known\/mcp-registry-auth\n {2}Content-Type: text\/plain/);
  assert.equal(headersText(once), once);
  assert.equal(headersText(''), headersText('').trimStart());
});

test('the command writes a directory and writes it again the same', () => {
  const dir = scratch();
  try {
    assert.equal(run(['--out', dir]).code, 0);
    const first = tree(dir);
    assert.equal(run(['--out', dir]).code, 0);
    assert.deepEqual(tree(dir), first);
    assert.deepEqual(Object.keys(first).sort(), [
      '.well-known/ai-catalog.json', 'llms.txt', 'privacy/index.html', 'server.json', 'sitemap.xml', 'terms/index.html', 'with-an-ai/index.html',
    ]);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'server.json'), 'utf8')), registryEntry());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the command writes into a site only while discovery is on', () => {
  const dir = scratch();
  try {
    writeFileSync(join(dir, 'index.html'), PAGE);
    const before = tree(dir);
    const result = run(['--out', dir]);
    if (DISCOVERY_ON) {
      assert.equal(result.code, 0, result.out);
      assert.ok(hasHint(readFileSync(join(dir, 'index.html'), 'utf8')));
      assert.ok(existsSync(join(dir, 'llms.txt')));
      assert.equal(existsSync(join(dir, 'server.json')), false, 'server.json is no file of the site');
    } else {
      assert.equal(result.code, 1);
      assert.match(result.out, /DISCOVERY_ON is off/);
      assert.deepEqual(tree(dir), before);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the command refuses what it does not know', () => {
  assert.equal(run([]).code, 1);
  assert.equal(run(['--out']).code, 1);
  assert.equal(run(['--check']).code, 1);
});

// A site that serves what it is given; anything else answers 200 with the home page, as the site does.
async function site(files, home) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = files[path];
    if (file) {
      res.writeHead(200, { 'Content-Type': file.type });
      res.end(file.text);
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(home);
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((resolve) => server.close(resolve)) };
}
// Where the site serves each built file: a folder's page at the folder.
const served = (files) => Object.fromEntries(files.map((f) => [`/${f.path.replace(/index\.html$/, '')}`, f]));

test('--check passes a site that serves every file as built', async () => {
  const s = await site(served(discoveryFiles({})), applyHint(PAGE));
  try {
    const result = await runAsync(['--check', s.origin]);
    assert.equal(result.code, 0, result.out);
  } finally {
    await s.close();
  }
});

test('--check fails a missing file the site answers with its home page', async () => {
  const files = served(discoveryFiles({}));
  delete files['/llms.txt'];
  const s = await site(files, applyHint(PAGE));
  try {
    const result = await runAsync(['--check', s.origin]);
    assert.equal(result.code, 1);
    assert.match(result.out, /llms\.txt/);
  } finally {
    await s.close();
  }
});

test('--check fails a file sent with the wrong type, a stale file and a page without the hint', async () => {
  const wrongType = served(discoveryFiles({}));
  wrongType['/.well-known/ai-catalog.json'] = { ...wrongType['/.well-known/ai-catalog.json'], type: 'application/octet-stream' };
  const stale = served(discoveryFiles({}));
  stale['/llms.txt'] = { ...stale['/llms.txt'], text: stale['/llms.txt'].text + 'old\n' };
  for (const [files, home, needle] of [[wrongType, applyHint(PAGE), /ai-catalog/], [stale, applyHint(PAGE), /llms\.txt/], [served(discoveryFiles({})), PAGE, /hint/]]) {
    const s = await site(files, home);
    try {
      const result = await runAsync(['--check', s.origin]);
      assert.equal(result.code, 1, result.out);
      assert.match(result.out, needle);
    } finally {
      await s.close();
    }
  }
});
