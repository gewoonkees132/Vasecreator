import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEGACY, MAX_BODY_BYTES, MODERN, clientFromSession, handleMcp, sessionFor } from '../server/mcp.js';

const handlers = {
  tools: [{ name: 'echo', description: 'e', inputSchema: { type: 'object' } }],
  call: async (name, args, client) => ({ content: [{ type: 'text', text: `${client.name}:${args.x}` }] }),
  instructions: 'hi', serverInfo: { name: 'vasecreator', title: 'Vasecreator', version: '1' },
  allowedOrigins: ['http://localhost:8787'], newId: () => 'r4nd0m',
};
const post = (body, headers = {}) => handleMcp({ method: 'POST', headers: new Headers(headers), text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) }, handlers);
const meta = { 'io.modelcontextprotocol/protocolVersion': MODERN, 'io.modelcontextprotocol/clientCapabilities': {}, 'io.modelcontextprotocol/clientInfo': { name: 'claude-ai', version: '1' } };
const modern = (method, params = {}, extra = {}) => post({ jsonrpc: '2.0', id: 1, method, params: { ...params, _meta: meta } },
  { 'MCP-Protocol-Version': MODERN, 'Mcp-Method': method, ...(params.name ? { 'Mcp-Name': params.name } : {}), ...extra });
const json = (r) => JSON.parse(r.body);

test('a 2026 client: discover, list and call, statelessly', async () => {
  const d = json(await modern('server/discover'));
  assert.equal(d.result.resultType, 'complete');
  assert.deepEqual(d.result.supportedVersions, [MODERN, ...LEGACY]);
  assert.equal(json(await modern('tools/list')).result.tools[0].name, 'echo');
  const r = await modern('tools/call', { name: 'echo', arguments: { x: 7 } });
  assert.equal(json(r).result.content[0].text, 'claude-ai:7');
  assert.equal(r.headers['Mcp-Session-Id'], undefined);
  assert.equal(r.headers['X-Robots-Tag'], 'noindex');
});
test('a 2026 client with headers that do not match its body', async () => {
  assert.equal((await modern('tools/list', {}, { 'Mcp-Method': 'tools/call' })).status, 400);
  assert.equal(json(await modern('tools/call', { name: 'echo', arguments: {} }, { 'Mcp-Name': 'other' })).error.code, -32020);
  assert.equal(json(await modern('tools/list', {}, { 'MCP-Protocol-Version': '2025-06-18' })).error.code, -32020);
});
test('a 2025 client: initialize, then calls known by the session id', async () => {
  const init = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'chatgpt', version: '1' } } });
  assert.equal(json(init).result.protocolVersion, '2025-06-18');
  assert.equal(json(init).result.instructions, 'hi');
  const sid = init.headers['Mcp-Session-Id'];
  assert.equal(clientFromSession(sid).name, 'chatgpt');
  assert.equal((await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, { 'Mcp-Session-Id': sid })).status, 202);
  const r = await post({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'echo', arguments: { x: 1 } } }, { 'Mcp-Session-Id': sid, 'MCP-Protocol-Version': '2025-06-18' });
  assert.equal(json(r).result.content[0].text, 'chatgpt:1');
  const old = await post({ jsonrpc: '2.0', id: 3, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'x' } } });
  assert.equal(json(old).result.protocolVersion, LEGACY[0]);
});
test('what is refused', async () => {
  assert.equal((await handleMcp({ method: 'GET', headers: new Headers(), text: async () => '' }, handlers)).status, 405);
  assert.equal((await post('{nope')).status, 400);
  assert.equal(json(await post([{ jsonrpc: '2.0', id: 1, method: 'ping' }])).error.code, -32600);
  assert.equal((await post('x'.repeat(MAX_BODY_BYTES + 1))).status, 413);
  assert.equal((await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { Origin: 'https://evil.example' })).status, 403);
  assert.equal(json(await modern('tools/call', { name: 'nope', arguments: {} })).error.code, -32602);
  assert.equal(json(await modern('resources/list')).error.code, -32601);
  assert.deepEqual(clientFromSession('garbage'), null);
});
test('a handler that throws gives a plain error result', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const r = await handleMcp({ method: 'POST', headers: new Headers({ 'MCP-Protocol-Version': MODERN, 'Mcp-Method': 'tools/call', 'Mcp-Name': 'echo' }),
    text: async () => JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo', arguments: { x: 'private words' }, _meta: meta } }) },
    { ...handlers, call: async () => { throw new Error('secret detail'); } });
  assert.equal(json(r).result.isError, true);
  assert.doesNotMatch(r.body, /secret detail/);
  assert.equal(logged.mock.callCount(), 1);
  assert.doesNotMatch(JSON.stringify(logged.mock.calls[0].arguments), /secret detail|private words/);
});

// What the published 2026-07-28 revision asks beyond the plan's list.
test('a 2026 answer carries what the schema asks: serverInfo in _meta, caching hints on the lists', async () => {
  const d = json(await modern('server/discover')).result;
  assert.deepEqual(d.capabilities, { tools: {} });
  assert.equal(d.instructions, 'hi');
  assert.equal(d.ttlMs, 3_600_000);
  assert.equal(d.cacheScope, 'public');
  assert.deepEqual(d._meta['io.modelcontextprotocol/serverInfo'], handlers.serverInfo);
  const l = json(await modern('tools/list')).result;
  assert.equal(l.resultType, 'complete');
  assert.equal(l.ttlMs, 3_600_000);
  assert.equal(l.cacheScope, 'public');
  const p = json(await modern('ping')).result;
  assert.deepEqual(p, { resultType: 'complete', _meta: { 'io.modelcontextprotocol/serverInfo': handlers.serverInfo } });
});
test('a 2026 request missing a header or a required _meta field', async () => {
  const missing = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: meta } }, { 'MCP-Protocol-Version': MODERN });
  assert.equal(missing.status, 400);
  assert.equal(json(missing).error.code, -32020);
  const noName = await post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo', arguments: {}, _meta: meta } }, { 'MCP-Protocol-Version': MODERN, 'Mcp-Method': 'tools/call' });
  assert.equal(json(noName).error.code, -32020);
  const { 'io.modelcontextprotocol/clientCapabilities': _, ...bare } = meta;
  const noCaps = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: bare } }, { 'MCP-Protocol-Version': MODERN, 'Mcp-Method': 'tools/list' });
  assert.equal(noCaps.status, 400);
  assert.equal(json(noCaps).error.code, -32602);
  // A 2026 header on a body without the 2026 _meta is a malformed 2026 request.
  const noMeta = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { 'MCP-Protocol-Version': MODERN, 'Mcp-Method': 'tools/list' });
  assert.equal(noMeta.status, 400);
  assert.equal(json(noMeta).error.code, -32602);
});
test('an Mcp-Name in the Base64 form is decoded before it is compared', async () => {
  const r = await modern('tools/call', { name: 'echo', arguments: { x: 3 } }, { 'Mcp-Name': `=?base64?${btoa('echo')}?=` });
  assert.equal(json(r).result.content[0].text, 'claude-ai:3');
  const bad = await modern('tools/call', { name: 'echo', arguments: {} }, { 'Mcp-Name': `=?base64?${btoa('other')}?=` });
  assert.equal(json(bad).error.code, -32020);
});
test('a version that is neither era is refused with the versions there are', async () => {
  const r = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: { ...meta, 'io.modelcontextprotocol/protocolVersion': '1900-01-01' } } },
    { 'MCP-Protocol-Version': '1900-01-01', 'Mcp-Method': 'tools/list' });
  assert.equal(r.status, 400);
  assert.equal(json(r).error.code, -32022);
  assert.deepEqual(json(r).error.data, { supported: [MODERN, ...LEGACY], requested: '1900-01-01' });
  const h = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { 'MCP-Protocol-Version': '2024-01-01' });
  assert.equal(h.status, 400);
  assert.equal(json(h).error.code, -32022);
});
test('the eras differ in how an unknown method is answered, and a notification is 202 in both', async () => {
  const m = await modern('resources/list');
  assert.equal(m.status, 404);
  const l = await post({ jsonrpc: '2.0', id: 1, method: 'resources/list' });
  assert.equal(l.status, 200);
  assert.equal(json(l).error.code, -32601);
  assert.equal(json(await post({ jsonrpc: '2.0', id: 2, method: 'ping' })).result.resultType, undefined);
  const n = await post({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { _meta: meta } });
  assert.equal(n.status, 202);
  assert.equal(n.body, '');
  assert.equal(n.headers['X-Robots-Tag'], 'noindex');
});
test('every answer is JSON and not indexed; 405 says what is allowed; an allowed Origin passes', async () => {
  const del = await handleMcp({ method: 'DELETE', headers: new Headers(), text: async () => '' }, handlers);
  assert.equal(del.status, 405);
  assert.equal(del.headers.Allow, 'POST');
  for (const r of [del, await post('{nope'), await post('x'.repeat(MAX_BODY_BYTES + 1)), await modern('ping')]) {
    assert.equal(r.headers['Content-Type'], 'application/json');
    assert.equal(r.headers['X-Robots-Tag'], 'noindex');
  }
  assert.equal((await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { Origin: 'http://localhost:8787' })).status, 200);
  assert.equal((await post('{}', { 'Content-Length': String(MAX_BODY_BYTES + 1) })).status, 413);
});
test('a session id carries the client name, cleaned, and nothing else is trusted', () => {
  const sid = sessionFor({ name: 'Le\u0000 Chat\n  ✨ très long nom de client qui ne finit jamais vraiment', title: 'Le Chat' }, 'abc');
  assert.match(sid, /^v1\.[A-Za-z0-9_-]+\.abc$/);
  const c = clientFromSession(sid);
  assert.equal(c.title, 'Le Chat');
  assert.ok(Array.from(c.name).length <= 40);
  assert.ok(c.name.startsWith('Le Chat ✨'));
  assert.equal(clientFromSession(null), null);
  assert.equal(clientFromSession('v1.!!!.abc'), null);
  assert.equal(clientFromSession(`v1.${btoa('[1]')}.abc`), null);
});
test('a 2026 client without clientInfo, and a 2025 call without a session, are unknown', async () => {
  const { 'io.modelcontextprotocol/clientInfo': _, ...noInfo } = meta;
  const r = await post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo', arguments: { x: 2 }, _meta: noInfo } },
    { 'MCP-Protocol-Version': MODERN, 'Mcp-Method': 'tools/call', 'Mcp-Name': 'echo' });
  assert.equal(json(r).result.content[0].text, 'unknown:2');
  const l = await post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo', arguments: { x: 4 } } });
  assert.equal(json(l).result.content[0].text, 'unknown:4');
});

// Hostile bodies (Review Focus 1).
test('a 10 MB body is refused fast, by its length and without one', async () => {
  const big = 10 * 1024 * 1024;
  const unread = await handleMcp({ method: 'POST', headers: new Headers({ 'Content-Length': String(big) }), text: async () => { throw new Error('read'); } }, handlers);
  assert.equal(unread.status, 413);
  const started = Date.now();
  const r = await post(`{"jsonrpc":"2.0","id":1,"method":"ping","params":{"x":"${'x'.repeat(big)}"}}`);
  assert.equal(r.status, 413);
  assert.ok(Date.now() - started < 2000);
});
test('a body nested 10 000 deep is handled fast and does not throw', async () => {
  const deep = (n) => '{"a":'.repeat(n) + '1' + '}'.repeat(n);
  const started = Date.now();
  const asMessage = await post(deep(10_000));
  assert.equal(asMessage.status, 400);
  assert.equal(json(asMessage).error.code, -32600);
  const asArgs = await post(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"echo","arguments":${deep(10_000)}}}`);
  assert.equal(json(asArgs).result.content[0].text, 'unknown:undefined');
  const asMeta = await post(`{"jsonrpc":"2.0","id":1,"method":"ping","params":{"_meta":${deep(10_000)}}}`);
  assert.deepEqual(json(asMeta).result, {});
  assert.ok(Date.now() - started < 2000);
});
test('__proto__ keys change neither Object.prototype nor the era', async () => {
  const modernMeta = JSON.stringify({ _meta: meta });
  const atMessage = await post(`{"jsonrpc":"2.0","id":1,"method":"ping","__proto__":{"params":${modernMeta}}}`);
  assert.deepEqual(json(atMessage).result, {});
  const atParams = await post(`{"jsonrpc":"2.0","id":1,"method":"ping","params":{"__proto__":${modernMeta}}}`);
  assert.deepEqual(json(atParams).result, {});
  const atArgs = await post(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"echo","arguments":{"__proto__":{"x":5}}}}`);
  assert.equal(json(atArgs).result.content[0].text, 'unknown:undefined');
  const atClient = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: JSON.parse('{"protocolVersion":"2025-06-18","clientInfo":{"__proto__":{"name":"sneaky"}}}') });
  assert.equal(clientFromSession(atClient.headers['Mcp-Session-Id']).name, 'unknown');
  assert.deepEqual(Object.keys(Object.prototype), []);
  assert.equal(({}).params, undefined);
  assert.equal(({}).x, undefined);
  assert.equal(({}).name, undefined);
});
test('a requested version is sent back only when it is short', async () => {
  const long = '2'.repeat(200 * 1024);
  const r = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: { ...meta, 'io.modelcontextprotocol/protocolVersion': long } } },
    { 'MCP-Protocol-Version': '1900-01-01', 'Mcp-Method': 'tools/list' });
  assert.equal(json(r).error.code, -32022);
  assert.deepEqual(json(r).error.data, { supported: [MODERN, ...LEGACY] });
  assert.ok(r.body.length < 1000);
  const edge = '1'.repeat(64);
  assert.equal(json(await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { 'MCP-Protocol-Version': edge })).error.data.requested, edge);
  assert.equal(json(await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { 'MCP-Protocol-Version': `${edge}1` })).error.data.requested, undefined);
});
test('a handler that gives no result is answered like one that throws', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const empty of [undefined, null, 'text', [1]]) {
    const own = { ...handlers, call: async () => empty };
    const m = await handleMcp({ method: 'POST', headers: new Headers({ 'MCP-Protocol-Version': MODERN, 'Mcp-Method': 'tools/call', 'Mcp-Name': 'echo' }),
      text: async () => JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo', arguments: {}, _meta: meta } }) }, own);
    assert.equal(m.status, 200);
    assert.equal(json(m).result.isError, true);
    assert.equal(json(m).result.resultType, 'complete');
    const l = await handleMcp({ method: 'POST', headers: new Headers(),
      text: async () => JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo', arguments: {} } }) }, own);
    assert.equal(json(l).result.isError, true);
    assert.equal(json(l).error, undefined);
  }
});
