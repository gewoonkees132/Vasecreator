import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serverCard } from '../core/discovery.js';
import { LEGACY, MODERN } from '../server/mcp.js';
import { cardResponse, firstBase, pathBelow } from '../server/paths.js';

const headers = (pairs = {}) => {
  const map = new Map(Object.entries(pairs).map(([k, v]) => [k.toLowerCase(), v]));
  return { get: (name) => map.get(name.toLowerCase()) ?? null };
};

test('one base, as today', () => {
  assert.equal(pathBelow('/v2/mcp', '/v2'), '/mcp');
  assert.equal(pathBelow('/mcp', '/v2'), null);
  assert.equal(pathBelow('/v2', '/v2'), null);
  assert.equal(pathBelow('/x', undefined), '/x');
  assert.equal(pathBelow('/x', ''), '/x');
});

test('two bases at the swap', () => {
  for (const bases of ['/v2,', ',/v2', ' /v2 , ']) {
    assert.equal(pathBelow('/v2/room/abc', bases), '/room/abc', bases);
    assert.equal(pathBelow('/mcp', bases), '/mcp', bases);
    assert.equal(pathBelow('/v2/mcp', bases), '/mcp', bases);
  }
  assert.equal(pathBelow('/v2x/mcp', '/v2'), null);
  assert.equal(pathBelow('/v2x/mcp', '/v2,'), '/v2x/mcp');
});

test('the first base is where links open when no APP_URL is set', () => {
  assert.equal(firstBase('/v2'), '/v2');
  assert.equal(firstBase(',/v2'), '');
  assert.equal(firstBase('/v2,'), '/v2');
  assert.equal(firstBase(undefined), '');
});

test('the card is not there while discovery is off', () => {
  for (const method of ['GET', 'HEAD', 'OPTIONS', 'POST']) {
    const out = cardResponse(method, headers(), false);
    assert.equal(out.status, 404, method);
    assert.equal(out.headers['X-Robots-Tag'], 'noindex');
    assert.notEqual(out.headers['Content-Type'], 'application/mcp-server-card+json');
  }
});

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET',
  'Access-Control-Allow-Headers': 'Content-Type, If-None-Match',
  'Access-Control-Expose-Headers': 'ETag',
};

test('the card, when on', () => {
  const out = cardResponse('GET', headers(), true);
  assert.equal(out.status, 200);
  assert.equal(out.headers['Content-Type'], 'application/mcp-server-card+json');
  for (const [k, v] of Object.entries(CORS)) assert.equal(out.headers[k], v, k);
  assert.equal(out.headers['Cache-Control'], 'public, max-age=3600');
  assert.match(out.headers.ETag, /^"[0-9a-f]{16}"$/);
  assert.deepEqual(JSON.parse(out.body), serverCard([MODERN, ...LEGACY]));
  assert.equal('X-Robots-Tag' in out.headers, false);
});

test('the card for the ways a browser asks', () => {
  const { headers: { ETag: etag } } = cardResponse('GET', headers(), true);
  const head = cardResponse('HEAD', headers(), true);
  assert.equal(head.status, 200);
  assert.equal(head.body, null);
  assert.equal(head.headers.ETag, etag);
  const options = cardResponse('OPTIONS', headers({ Origin: 'https://example.org', 'Access-Control-Request-Method': 'GET' }), true);
  assert.equal(options.status, 204);
  assert.equal(options.body, null);
  for (const [k, v] of Object.entries(CORS)) assert.equal(options.headers[k], v, k);
  for (const asked of [etag, `W/${etag}`, `"other", ${etag}`, '*']) {
    const same = cardResponse('GET', headers({ 'If-None-Match': asked }), true);
    assert.equal(same.status, 304, asked);
    assert.equal(same.body, null);
    assert.equal(same.headers.ETag, etag);
  }
  assert.equal(cardResponse('GET', headers({ 'If-None-Match': '"other"' }), true).status, 200);
  const post = cardResponse('POST', headers(), true);
  assert.equal(post.status, 405);
  assert.equal(post.headers.Allow, 'GET, HEAD, OPTIONS');
  assert.equal(post.body, null);
});

test('the card names the one address, whichever host it is asked on', () => {
  const card = JSON.parse(cardResponse('GET', headers({ Host: 'www.vasecreator.com' }), true).body);
  assert.deepEqual(card.remotes.map((r) => r.url), ['https://vasecreator.com/mcp']);
});
