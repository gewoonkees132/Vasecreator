// The rules of the guard (D93, C100), read by test/discovery-held.test.js:
// what must not be in the repository while discovery is off, and what must be
// there, fresh, once it is on. It reads files; it writes nothing.

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { applyHint, discoveryFiles, hasHint } from './discovery-files.mjs';

/**
 * The site's root for the app at `appDir`: the folder above it while the app
 * is v2/ beside v1 (today), the app's own folder once it is at the root.
 * @param {string} appDir
 */
export function siteRootOf(appDir) {
  const parent = resolve(appDir, '..');
  return existsSync(join(parent, 'v2', 'core')) && resolve(parent, 'v2') === resolve(appDir) ? parent : resolve(appDir);
}

// A checkout on Windows may turn \n into \r\n; the site gets the file as committed.
const read = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const readIf = (file) => (existsSync(file) ? read(file) : null);

/**
 * @param {string} appDir the folder with core/ and server/
 * @param {boolean} on DISCOVERY_ON
 * @returns {string[]} what is wrong, one line each; empty when all is as it should be
 */
export function heldProblems(appDir, on) {
  const root = siteRootOf(appDir);
  const app = resolve(appDir);
  const places = root === app ? [root] : [root, app];
  const problems = [];
  const files = discoveryFiles({ registryKey: 'AAAA' });
  const tops = [...new Set(files.map((f) => f.path.split('/')[0]))];

  if (!on) {
    for (const place of places) {
      for (const name of [...tops, 'server.json']) {
        if (existsSync(join(place, name))) problems.push(`${join(place, name)} exists while discovery is off`);
      }
      const page = readIf(join(place, 'index.html'));
      if (page !== null && hasHint(page)) problems.push(`${join(place, 'index.html')} has the discovery hint while discovery is off`);
      const robots = readIf(join(place, 'robots.txt'));
      if (robots !== null && robots.includes('llms.txt')) problems.push(`${join(place, 'robots.txt')} names llms.txt while discovery is off`);
    }
    for (const config of ['wrangler.jsonc', 'wrangler.production.jsonc']) {
      const text = readIf(join(app, 'server', config));
      if (text !== null && text.includes('server-card')) problems.push(`server/${config} routes /mcp/server-card while discovery is off`);
    }
    return problems;
  }

  for (const f of discoveryFiles({})) {
    const text = readIf(join(root, f.path));
    if (text === null) problems.push(`${f.path} is missing: run npm run discovery`);
    else if (text !== f.text) problems.push(`${f.path} is stale: run npm run discovery`);
  }
  const page = readIf(join(root, 'index.html'));
  if (page === null) problems.push('the site has no index.html');
  else {
    if (!hasHint(page) || applyHint(page) !== page) problems.push('index.html lacks the discovery hint, or has an old one: run npm run discovery');
    if (/noindex/i.test(page)) problems.push('index.html still says noindex');
  }
  return problems;
}
