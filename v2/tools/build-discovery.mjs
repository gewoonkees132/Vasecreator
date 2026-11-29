// The discovery files, written out (slice 4, C99, C100). Two ways to run it:
//
//   node tools/build-discovery.mjs --out <dir> [--registry-key <base64>] [--registry-json <file>]
//     Writes every discovery file into <dir>. When <dir> is a site (it holds an
//     index.html), it also puts the hint into that page and the blocks into its
//     _headers, and it refuses while DISCOVERY_ON is false. server.json goes
//     into <dir> only when <dir> is no site (the owner's preview), else to
//     --registry-json: it is for the registry, not a file of the site.
//
//   node tools/build-discovery.mjs --check <origin> [--registry-key <base64>]
//     Fetches every file from <origin> and exits 1 unless each answers 200 with
//     the built bytes and its type, and <origin>/ carries the hint. A file
//     missing on the site answers 200 with the home page, so the status alone
//     proves nothing (Review Focus 1).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DISCOVERY_ON } from '../core/discovery.js';
import { applyHint, discoveryFiles, hasHint, headersText, registryFile } from './discovery-files.mjs';

function fail(message) {
  console.error(message);
  process.exit(1);
}

function option(args, name) {
  const at = args.indexOf(name);
  if (at < 0) return undefined;
  const value = args[at + 1];
  if (value === undefined || value.startsWith('--')) fail(`${name} needs a value.`);
  return value;
}

// Written only when it differs, so a second run leaves every file as it was.
function put(file, text) {
  if (existsSync(file) && readFileSync(file, 'utf8') === text) return false;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return true;
}

function build(args) {
  const dir = option(args, '--out');
  const registryKey = option(args, '--registry-key');
  const registryJson = option(args, '--registry-json');
  const page = join(dir, 'index.html');
  const isSite = existsSync(page);
  if (isSite && !DISCOVERY_ON) {
    fail(`${dir} is a site, and DISCOVERY_ON is off in core/discovery.js. Nothing was written. Switch it on only at the swap (docs/design/v2-discovery-checklist.md).`);
  }
  let files;
  try {
    files = discoveryFiles({ registryKey });
  } catch (e) {
    fail(e.message);
  }
  const written = [];
  for (const f of files) if (put(join(dir, f.path), f.text)) written.push(f.path);
  if (isSite) {
    if (put(page, applyHint(readFileSync(page, 'utf8')))) written.push('index.html');
    const headers = join(dir, '_headers');
    if (put(headers, headersText(existsSync(headers) ? readFileSync(headers, 'utf8') : ''))) written.push('_headers');
    if (registryJson && put(registryJson, registryFile())) written.push(registryJson);
  } else if (put(join(dir, 'server.json'), registryFile())) written.push('server.json');
  console.log(written.length ? `wrote ${written.join(', ')}` : 'every file was already as built');
}

// Where the site serves a file: a folder's page at the folder.
const servedPath = (path) => '/' + path.replace(/(^|\/)index\.html$/, '$1');
const mediaType = (type) => String(type ?? '').split(';')[0].trim().toLowerCase();

async function check(args) {
  const origin = option(args, '--check').replace(/\/+$/, '');
  const registryKey = option(args, '--registry-key');
  const problems = [];
  const get = (path) => fetch(origin + path, { redirect: 'manual', headers: { 'Cache-Control': 'no-cache' } });
  for (const f of discoveryFiles({ registryKey })) {
    const path = servedPath(f.path);
    try {
      const res = await get(path);
      const body = Buffer.from(await res.arrayBuffer());
      if (res.status !== 200) problems.push(`${path}: answered ${res.status}`);
      else if (!body.equals(Buffer.from(f.text, 'utf8'))) problems.push(`${path}: not the built file (missing, or stale)`);
      else if (mediaType(res.headers.get('content-type')) !== mediaType(f.type)) problems.push(`${path}: sent as ${res.headers.get('content-type')}, not ${f.type}`);
      else console.log(`ok ${path}`);
    } catch (e) {
      problems.push(`${path}: ${e.message}`);
    }
  }
  try {
    const res = await get('/');
    if (res.status !== 200 || !hasHint(await res.text())) problems.push('/: the page has no discovery hint');
    else console.log('ok / has the hint');
  } catch (e) {
    problems.push(`/: ${e.message}`);
  }
  // Not process.exit: on Windows, exiting while fetch's sockets still close can
  // crash Node (a libuv assertion, exit code 0xC0000409) instead of exiting 1.
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exitCode = 1;
  }
}

const args = process.argv.slice(2);
if (args.includes('--out')) build(args);
else if (args.includes('--check')) await check(args);
else fail('Use --out <dir> or --check <origin>.');
