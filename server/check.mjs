// A scripted run of the Worker over HTTP and over a socket: both MCP eras, the
// tools a design takes, a browser's side of a room, and the app served beside
// them. One line per check; the first failure ends the run with exit code 1.
//
//   node check.mjs [base] [--address-only] [--bases <list>]     (default http://localhost:8787)
//
// --address-only skips the checks that ask for the app's files: the release
// address answers only /mcp and /room/, the site itself is served elsewhere.
// --bases is the Worker's BASE_PATH, comma-separated with an empty entry for
// the root (',/v2' from the swap on): the address must answer under each one,
// on the base's own host. Without it, under the base given alone.
// Needs Node 22 or newer, for its own WebSocket.

import { readFileSync } from 'node:fs';
import { DESIGN_VERSION, LIMITS } from '../core/design.js';
import { DISCOVERY_ON, SITE, siteUrl } from '../core/discovery.js';
import { PROTOCOL_VERSION, QUIET_MS } from './room.js';

const args = process.argv.slice(2);
const addressOnly = args.includes('--address-only');
const basesAt = args.indexOf('--bases');
const basesArg = basesAt < 0 ? null : (args[basesAt + 1] ?? '');
const base = (args.find((a, i) => !a.startsWith('--') && (basesAt < 0 || i !== basesAt + 1)) ?? 'http://localhost:8787').replace(/\/+$/, '');
const preset = JSON.parse(readFileSync(new URL('../library/presets.json', import.meta.url), 'utf8')).presets[0];
const MODERN = '2026-07-28';
const LEGACY = '2025-06-18';
const CLIENT = { name: 'vasecreator-check', title: 'Check' };
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

let count = 0;
let nextId = 1;

async function check(label, run) {
  count += 1;
  try {
    const detail = await run();
    console.log(`ok   ${count}. ${label}${detail ? ` (${detail})` : ''}`);
  } catch (error) {
    console.log(`FAIL ${count}. ${label}: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

// Every answer from the Worker, whatever it is, keeps search engines out (C54).
async function get(path, init) {
  const response = await fetch(`${base}${path}`, init);
  expect(response.headers.get('X-Robots-Tag') === 'noindex', `${path} has no X-Robots-Tag: noindex`);
  return response;
}

async function post(message, headers = {}) {
  const response = await get('/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, ...message }),
  });
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`HTTP ${response.status}, not JSON: ${text.slice(0, 80)}`);
  }
  expect(response.status === 200, `HTTP ${response.status}: ${text.slice(0, 120)}`);
  expect(!body.error, `JSON-RPC error ${body.error?.code}: ${body.error?.message}`);
  return { response, result: body.result };
}

function modern(method, params = {}) {
  const meta = { 'io.modelcontextprotocol/protocolVersion': MODERN, 'io.modelcontextprotocol/clientCapabilities': {}, 'io.modelcontextprotocol/clientInfo': CLIENT };
  const headers = { 'MCP-Protocol-Version': MODERN, 'Mcp-Method': method };
  if (method === 'tools/call') headers['Mcp-Name'] = params.name;
  return post({ method, params: { ...params, _meta: meta } }, headers);
}

async function tool(name, args) {
  const { result } = await modern('tools/call', { name, arguments: args });
  expect(!result.isError, `${name} answered an error: ${result.content?.[0]?.text}`);
  return result;
}

let room;
let link;

// A browser's side of a room: one socket, its messages kept until a check asks for one.
// With start, it asks to start the room, as a page with a pot to send does (C107).
function openSocket(roomId, { start = false } = {}) {
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/room/${roomId}${start ? '?start=1' : ''}`);
  const got = [];
  const waiting = [];
  ws.addEventListener('message', (event) => {
    // The answer to a ping is a bare word, not a message.
    const message = event.data === 'pong' ? { t: 'pong' } : JSON.parse(event.data);
    const at = waiting.findIndex((w) => w.wanted(message));
    if (at >= 0) waiting.splice(at, 1)[0].resolve(message);
    else got.push(message);
  });
  const opened = new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', () => reject(new Error('the socket did not open')));
  });
  return {
    async send(message) {
      await opened;
      ws.send(JSON.stringify(message));
    },
    // The first message, already here or still to come, that `wanted` takes.
    next(wanted, what, ms = 5000) {
      const at = got.findIndex(wanted);
      if (at >= 0) return Promise.resolve(got.splice(at, 1)[0]);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`no ${what} within ${ms / 1000} s`)), ms);
        waiting.push({ wanted, resolve: (message) => { clearTimeout(timer); resolve(message); } });
      });
    },
    async ping() {
      await opened;
      ws.send('ping');
    },
    close: () => ws.close(),
  };
}

const randomId = () => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url');
const hello = (hand, more = {}) => ({ t: 'hello', protocol: PROTOCOL_VERSION, version: DESIGN_VERSION, hand, ...more });
const isA = (t) => (message) => message.t === t;

await check('legacy initialize and tools/list: 7 tools', async () => {
  const init = await post({ method: 'initialize', params: { protocolVersion: LEGACY, capabilities: {}, clientInfo: CLIENT } });
  expect(init.result.protocolVersion === LEGACY, `protocolVersion ${init.result.protocolVersion}`);
  const session = init.response.headers.get('Mcp-Session-Id');
  expect(session, 'no Mcp-Session-Id');
  const { result } = await post({ method: 'tools/list' }, { 'Mcp-Session-Id': session, 'MCP-Protocol-Version': LEGACY });
  expect(result.tools.length === 7, `${result.tools.length} tools`);
  return result.tools.map((t) => t.name).join(', ');
});

await check('modern server/discover', async () => {
  const { result } = await modern('server/discover');
  expect(result.supportedVersions?.includes(MODERN), 'the 2026 version is not supported');
  expect(typeof result.instructions === 'string' && result.instructions.length > 0, 'no instructions');
  return result.supportedVersions.join(', ');
});

await check('start_design from Bud vase', async () => {
  const { structuredContent: answer } = await tool('start_design', { from: 'Bud vase', your_name: 'Check' });
  expect(typeof answer.room === 'string' && answer.room.length === 22, `room ${answer.room}`);
  expect(answer.link === `${base}/#with=${answer.room}`, `link ${answer.link}`);
  room = answer.room;
  link = answer.link;
  return `${answer.design.meta.name}, a co-design link`;
});

// Past the height cap (3000 mm since #12), so the answer carries one correction.
const tooTall = LIMITS.height.max + 1000;
await check(`change_design to ${tooTall} mm high: one correction`, async () => {
  const { structuredContent: answer } = await tool('change_design', { room, changes: {}, size: { height_mm: tooTall }, summary: 'As tall as it goes' });
  expect(answer.corrections.length === 1, `${answer.corrections.length} corrections`);
  return answer.corrections[0];
});

await check('get_picture: a PNG', async () => {
  const result = await tool('get_picture', { room, kind: 'side' });
  const image = result.content.find((c) => c.type === 'image');
  expect(image?.mimeType === 'image/png', 'no image/png block');
  const bytes = Buffer.from(image.data, 'base64');
  expect(PNG_SIGNATURE.every((b, i) => bytes[i] === b), 'not a PNG');
  return `${bytes.length} bytes`;
});

await check('undo_my_work', async () => {
  const { structuredContent: answer } = await tool('undo_my_work', { room });
  expect(!answer.nothing, 'nothing to undo');
  expect(Array.isArray(answer.undone) && answer.undone.length > 0, 'undone is empty');
  return answer.undone.flatMap((u) => u.lines).join('; ');
});

await check('join_design with the link: the same room', async () => {
  const { structuredContent: answer } = await tool('join_design', { link: `${link}.` });
  expect(answer.room === room, `room ${answer.room}`);
  expect(answer.design.meta.name === 'Bud vase', `name ${answer.design.meta.name}`);
  return 'joined';
});

await check('GET /mcp: 405', async () => {
  const response = await get('/mcp');
  expect(response.status === 405, `HTTP ${response.status}`);
});

const liveRoom = randomId();
const first = openSocket(liveRoom, { start: true });
const second = openSocket(liveRoom);

await check('a socket starts a room with its pot: welcome, seq 1', async () => {
  await first.send(hello(`b:${randomId()}`, { design: preset }));
  const welcome = await first.next(isA('welcome'), 'welcome');
  expect(welcome.seq === 1, `seq ${welcome.seq}`);
  expect(welcome.design?.meta?.name === preset.meta.name, `name ${welcome.design?.meta?.name}`);
  expect(welcome.ai === false, 'an AI is known before one came');
  return welcome.design.meta.name;
});

await check('a socket that did not ask to start cannot start a room: no welcome', async () => {
  const stranger = openSocket(randomId());
  await stranger.send(hello(`b:${randomId()}`, { design: preset }));
  const answer = await stranger.next((m) => ['welcome', 'gone', 'resting'].includes(m.t), 'an answer');
  stranger.close();
  expect(answer.t !== 'welcome', 'a room was started without the mark');
  return answer.t;
});

await check('a second socket hears the first one\'s change, and the first hears its own', async () => {
  await second.send(hello(`b:${randomId()}`));
  await second.next(isA('welcome'), 'welcome');
  await first.send({ t: 'set', fields: [{ path: 'form.twist.degrees', value: 30 }], label: 'Twist', done: true });
  const mine = await first.next(isA('change'), 'change');
  const theirs = await second.next(isA('change'), 'change');
  expect(mine.mine === true, 'the sender\'s change is not marked mine');
  expect(theirs.mine === false, 'the other socket\'s change is marked mine');
  expect(theirs.fields?.[0]?.path === 'form.twist.degrees' && theirs.fields[0].value === 30, `fields ${JSON.stringify(theirs.fields)}`);
  expect(!('hand' in mine) && !('hand' in theirs), 'a hand was sent on');
  await first.next(isA('closed'), 'closed');
  await second.next(isA('closed'), 'closed');
  return `seq ${theirs.seq}`;
});

await check('change_design over /mcp reaches both sockets, and the quiet burst closes by alarm', async () => {
  await tool('change_design', { room: liveRoom, changes: { base: { hole: { diameter: 20 } } }, summary: 'A hole in the base' });
  for (const socket of [first, second]) {
    const change = await socket.next(isA('change'), 'change');
    expect(change.mine === false && change.step.by.kind === 'ai' && change.step.open === true, `change ${JSON.stringify(change.step)}`);
    expect(change.fields?.[0]?.path === 'base.hole.diameter', `fields ${JSON.stringify(change.fields)}`);
  }
  const started = Date.now();
  for (const socket of [first, second]) {
    const closed = await socket.next(isA('closed'), 'closed', QUIET_MS + 8000);
    expect(closed.step.by.kind === 'ai' && closed.step.summary === 'A hole in the base', `closed ${JSON.stringify(closed.step)}`);
  }
  return `closed after ${((Date.now() - started) / 1000).toFixed(1)} s`;
});

await check('a ping is answered, so a browser can tell a dead line from a quiet one', async () => {
  await first.ping();
  await first.next(isA('pong'), 'pong');
});

await check('a socket of another protocol version is asked to reload', async () => {
  const old = openSocket(liveRoom);
  await old.send({ ...hello(`b:${randomId()}`), protocol: 99 });
  await old.next(isA('reload'), 'reload');
  old.close();
  first.close();
  second.close();
});

// While discovery is off there is no card (D93). On the site, a path no route
// sends to the Worker gets the site's own answer, which may be a page: what
// matters is that no card comes back. Once on, the card names the one address.
await check(`GET /mcp/server-card: ${DISCOVERY_ON ? 'the card' : 'no card while discovery is off'}`, async () => {
  if (!DISCOVERY_ON) {
    const response = await get('/mcp/server-card');
    const type = response.headers.get('Content-Type') ?? '';
    await response.text();
    expect(!type.startsWith('application/mcp-server-card+json'), 'a server card answered');
    return `HTTP ${response.status}`;
  }
  const response = await fetch(`${base}/mcp/server-card`);
  const card = await response.json();
  expect(response.status === 200, `HTTP ${response.status}`);
  expect(response.headers.get('Content-Type') === 'application/mcp-server-card+json', `type ${response.headers.get('Content-Type')}`);
  expect(response.headers.get('Access-Control-Allow-Origin') === '*', 'no CORS');
  expect(card.remotes?.[0]?.url === siteUrl(SITE.mcp), `url ${card.remotes?.[0]?.url}`);
  return card.remotes[0].url;
});

await check('the address answers under each base', async () => {
  const origin = new URL(base).origin;
  const own = new URL(base).pathname.replace(/\/+$/, '');
  const bases = basesArg === null ? [own] : basesArg.split(',').map((b) => b.trim().replace(/\/+$/, ''));
  for (const b of bases) {
    const meta = { 'io.modelcontextprotocol/protocolVersion': MODERN, 'io.modelcontextprotocol/clientCapabilities': {}, 'io.modelcontextprotocol/clientInfo': CLIENT };
    const response = await fetch(`${origin}${b}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': MODERN, 'Mcp-Method': 'tools/list' },
      body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method: 'tools/list', params: { _meta: meta } }),
    });
    const body = await response.json().catch(() => null);
    expect(response.status === 200 && Array.isArray(body?.result?.tools), `${b || '(the root)'}/mcp: HTTP ${response.status}`);
    expect(response.headers.get('X-Robots-Tag') === 'noindex', `${b || '(the root)'}/mcp has no noindex`);
  }
  return bases.map((b) => `${b}/mcp`).join(', ');
});

if (addressOnly) {
  console.log(`All ${count} checks passed on ${base} (the address only).`);
  process.exit(0);
}

// The app's own files are the site's, served without the Worker. Since the swap
// index.html is the page to be found and _headers leaves the app findable, so
// these two ask for no noindex (D124): on the preview it is /robots.txt, the
// Worker's own, that keeps search engines out. Every answer the Worker makes
// (the address, the rooms, a 404) is still asked for it, through get().
await check('GET /: the app', async () => {
  const response = await fetch(`${base}/`);
  const html = await response.text();
  expect(response.status === 200, `HTTP ${response.status}`);
  expect(html.includes('main.js'), 'not the app');
});

await check('GET /server/worker.js: 404', async () => {
  const response = await get('/server/worker.js');
  expect(response.status === 404, `HTTP ${response.status}`);
});

await check('GET /main.js: a static file', async () => {
  const response = await fetch(`${base}/main.js`);
  expect(response.status === 200, `HTTP ${response.status}`);
  await response.text();
});

await check('files left out of the assets: 404', async () => {
  const paths = ['/test/math.test.js', '/package.json', '/ARCHITECTURE.md', '/server/node_modules/wrangler/package.json', '/_headers', '/.assetsignore'];
  for (const path of paths) {
    const response = await get(path);
    expect(response.status === 404, `${path}: HTTP ${response.status}`);
    await response.text();
  }
  return paths.join(', ');
});

console.log(`All ${count} checks passed on ${base}.`);
