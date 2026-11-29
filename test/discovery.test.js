import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DISCOVERY_ON, LISTING, LISTING_VERSION, SITE, aiCatalog, llmsTxt, registryEntry, serverCard, siteUrl, sitemapXml,
} from '../core/discovery.js';

const TWO_TOOLS = [{ name: 'make_thing', title: 'Make a thing' }, { name: 'see_thing', title: 'See the thing' }];

// Switched on at the swap, 2026-11-29 (docs/design/v2-discovery-checklist.md §3).
// Taking it back is §5 there, and this line with it.
test('discovery is on', () => {
  assert.equal(DISCOVERY_ON, true);
});

test('the site\'s addresses are one origin and its paths', () => {
  assert.equal(SITE.origin, 'https://vasecreator.com');
  assert.equal(siteUrl(SITE.mcp), 'https://vasecreator.com/mcp');
  assert.equal(siteUrl('/'), 'https://vasecreator.com/');
  assert.ok(Object.isFrozen(SITE));
});

test('the registry entry is a remote server within the registry\'s limits', () => {
  const entry = registryEntry();
  assert.equal(entry.$schema, 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json');
  assert.match(entry.name, /^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/);
  assert.equal(entry.name, 'com.vasecreator/vasecreator');
  assert.ok(entry.description.length >= 1 && entry.description.length <= 100, entry.description);
  assert.ok(entry.title.length <= 100);
  assert.equal(entry.version, LISTING_VERSION);
  assert.deepEqual(entry.remotes, [{ type: 'streamable-http', url: 'https://vasecreator.com/mcp' }]);
  assert.equal('packages' in entry, false);
  assert.equal(entry.websiteUrl, 'https://vasecreator.com/');
});

test('the card names the one address and the versions it is given', () => {
  const versions = ['2026-07-28', '2025-06-18'];
  const card = serverCard(versions);
  const entry = registryEntry();
  assert.equal(card.$schema, 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json');
  assert.equal(card.name, entry.name);
  assert.equal(card.version, entry.version);
  assert.equal(card.description, entry.description);
  assert.equal(card.remotes[0].type, 'streamable-http');
  assert.equal(card.remotes[0].url, 'https://vasecreator.com/mcp');
  assert.deepEqual(card.remotes[0].supportedProtocolVersions, versions);
  assert.equal(card.remotes.length, 1);
});

test('the catalog points at the card', () => {
  assert.deepEqual(aiCatalog(), {
    specVersion: '1.0',
    entries: [{
      identifier: 'urn:air:vasecreator.com:mcp:vasecreator',
      type: 'application/mcp-server-card+json',
      url: 'https://vasecreator.com/mcp/server-card',
    }],
  });
});

test('llms.txt is an H1, a summary and sections of links', () => {
  const text = llmsTxt(TWO_TOOLS);
  const lines = text.split('\n');
  assert.equal(lines[0], '# Vasecreator');
  const summary = lines.slice(1).find((l) => l.trim() !== '');
  assert.ok(summary.startsWith('> '), summary);
  const headings = lines.slice(1).filter((l) => l.startsWith('#'));
  assert.ok(headings.length >= 3);
  for (const h of headings) assert.match(h, /^##+ /, h);
  for (const needle of [
    'https://vasecreator.com/mcp', siteUrl(SITE.schema), siteUrl(SITE.help), siteUrl(SITE.privacy),
    'make_thing', 'Make a thing', 'see_thing', 'See the thing', 'get_guide', 'https://vasecreator.com/#design=',
  ]) assert.ok(text.includes(needle), needle);
  assert.ok(text.endsWith('\n'));
});

test('llms.txt keeps its H2 sections to lists of links, as the format asks', () => {
  const lines = llmsTxt(TWO_TOOLS).split('\n');
  const firstH2 = lines.findIndex((l) => l.startsWith('## '));
  assert.ok(firstH2 > 0);
  for (const l of lines.slice(1, firstH2)) assert.doesNotMatch(l, /^##? /, l);
  const after = lines.slice(firstH2).filter((l) => l.trim() !== '' && !l.startsWith('## '));
  assert.ok(after.length >= 5);
  for (const l of after) assert.match(l, /^- \[[^\]]+\]\(https:\/\/[^)\s]+\)(: .+)?$/, l);
});

test('the sitemap lists the app and the three pages', () => {
  const xml = sitemapXml();
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
  assert.deepEqual([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]), [
    'https://vasecreator.com/', 'https://vasecreator.com/with-an-ai/', 'https://vasecreator.com/privacy/', 'https://vasecreator.com/terms/',
  ]);
});

test('llms.txt shows a tool\'s words as they are, on one line', () => {
  const text = llmsTxt([{ name: 'odd', title: 'Two\nlines' }]);
  assert.ok(text.includes('- odd: Two lines'));
});

test('nothing names the address from before the swap', () => {
  for (const out of [JSON.stringify(registryEntry()), JSON.stringify(serverCard(['2026-07-28'])), JSON.stringify(aiCatalog()), llmsTxt(TWO_TOOLS)]) {
    assert.equal(out.includes('/v2/'), false, out.slice(0, 80));
  }
});

test('the listing\'s words say neither MCP nor JSON', () => {
  assert.doesNotMatch(LISTING.description, /\bMCP\b|\bJSON\b/i);
  assert.ok(Object.isFrozen(LISTING));
});
