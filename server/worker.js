// The AI's address (co-design slices 2 and 3): MCP at /mcp, a browser's socket
// at /room/<room id>, one Durable Object room per pot, and on the preview the
// app itself served beside them, so a link the tools hand over opens on the
// same address. Every answer made here keeps search engines out (C54); on the
// preview /robots.txt does so for the app's files. The sender's address is the
// per-sender limit's key and nothing else: it is never stored or logged.

import presetsFile from '../library/presets.json';
import { SERVER_INSTRUCTIONS } from '../core/guide.js';
import { readLinkHash } from '../core/link.js';
import { handleMcp, LEGACY, MAX_BODY_BYTES, MODERN } from './mcp.js';
import { cardResponse, firstBase, pathBelow } from './paths.js';
import { library, Room } from './room-object.js';
import { PROTOCOL_VERSION } from './room.js';
import { START_HEADER } from './sockets.js';
import { callTool, newRoomId, TOOLS } from './tools.js';

export { Room };

const presets = presetsFile.presets;
const NOINDEX = Object.freeze({ 'X-Robots-Tag': 'noindex' });
const SERVER_INFO = Object.freeze({ name: 'vasecreator', title: 'Vase Creator', version: String(PROTOCOL_VERSION) });
// The MCP inspector's page, allowed as an origin only where the Worker itself runs on this machine (wrangler dev).
const INSPECTOR = 'http://localhost:6274';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const ROBOTS = 'User-agent: *\nDisallow: /\n';
const ROOM_PATH = /^\/room\/([^/]+)$/;
const TOO_MANY = JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Too many requests. Wait a minute.' } });
const FAILED = JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: 'Something went wrong in Vasecreator. Try again in a moment.' } });
// What the log may name: a known method and a known version, never the caller's own text.
const METHODS = new Set(['initialize', 'ping', 'server/discover', 'tools/list', 'tools/call', 'notifications/initialized', 'notifications/cancelled']);
const VERSIONS = new Set([MODERN, ...LEGACY]);

export default {
  /** @param {Request} request @param {object} env */
  async fetch(request, env) {
    // Whatever throws (a body whose read fails, a binding out of reach) is a
    // plain JSON 500 that keeps noindex, not Cloudflare's own error page, and
    // says nothing of the error; the log names only its class.
    try {
      return await route(request, env);
    } catch (error) {
      console.error(`Vasecreator: a request failed (${error instanceof Error ? error.name : typeof error})`);
      return new Response(FAILED, { status: 500, headers: { 'Content-Type': 'application/json', ...NOINDEX } });
    }
  },
};

async function route(request, env) {
  const url = new URL(request.url);
  // BASE_PATH: '/v2' at release, ',/v2' (the root and /v2) from the swap on (C101), none on the preview.
  const path = pathBelow(url.pathname, env.BASE_PATH);
  if (path === '/mcp') return mcp(request, env, url);
  if (path === '/mcp/server-card') return card(request);
  const room = path === null ? null : ROOM_PATH.exec(path);
  if (room) return socket(request, env, url, room[1]);
  if (path === '/robots.txt') return new Response(ROBOTS, { headers: { 'Content-Type': 'text/plain; charset=utf-8', ...NOINDEX } });
  // At release the Worker has no files to serve (C84): Pages serves the app, and only the two
  // routes reach this Worker. Whatever else arrives here is not there.
  if (!env.ASSETS) return new Response('Not found\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...NOINDEX } });
  const asset = await env.ASSETS.fetch(request);
  const response = new Response(asset.body, asset);
  response.headers.set('X-Robots-Tag', 'noindex');
  return response;
}

// The limits of C94, each one of Cloudflare's rate-limit bindings (wrangler.jsonc). Without a
// binding (a plan that refuses it) that limit lets everything through, and the limits in
// room.js and sockets.js still hold. The sender's address is a key here and nothing else.
async function within(binding, key) {
  if (!binding) return true;
  const { success } = await binding.limit({ key });
  return success;
}

const senderOf = (request) => request.headers.get('CF-Connecting-IP') ?? 'unknown';

// The flood net: 600 requests a minute per sender, at /mcp and at a socket's opening.
const withinLimit = (request, env) => within(env.PER_SENDER, senderOf(request));

const plain = (status, more = {}) => new Response(null, { status, headers: { ...NOINDEX, ...more } });

/**
 * A browser's socket to its pot's room (C85): GET /room/<room id> with
 * Upgrade: websocket. A browser always says where its page came from, so an
 * Origin that is neither this address nor one of APP_ORIGINS is another site's
 * page and is refused; a client without one is no browser and passes, as at /mcp.
 */
async function socket(request, env, url, id) {
  const answer = async () => {
    if (request.method !== 'GET') return plain(405, { Allow: 'GET' });
    // The whole of the path's last part is the room: a link's reader cuts what a chat app adds
    // after an id, but the room is opened by this text, so a path with more is no room (the audit
    // of 2026-12-04: /room/<id>. passed as <id> and opened another, empty room).
    if (readLinkHash(`with=${id}`)?.room !== id) return plain(404);
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return plain(426, { Upgrade: 'websocket' });
    const origin = request.headers.get('Origin');
    const allowed = [url.origin, ...(env.APP_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean)];
    if (origin !== null && !allowed.includes(origin)) return plain(403);
    if (!(await withinLimit(request, env))) return plain(429, { 'Retry-After': '60' });
    // A page that will send its pot asks with ?start=1 (C107): that counts as a new pot, under
    // PER_START's 20 a minute. Only then does the room get the mark that lets it start; over the
    // limit the socket still opens, and can join a room that is there. A sender's own mark is dropped.
    const headers = new Headers(request.headers);
    headers.delete(START_HEADER);
    if (url.searchParams.get('start') === '1' && (await within(env.PER_START, senderOf(request)))) headers.set(START_HEADER, '1');
    return env.ROOM.get(env.ROOM.idFromName(id)).fetch(new Request(request, { headers }));
  };
  const response = await answer();
  // The room's id is the pot's key, so the line names only the status. A socket's messages are never logged.
  console.log(`Vasecreator room: upgrade ${response.status}`);
  return response;
}

// The server card (C102), there only once discovery is on: until then a 404 like any other.
function card(request) {
  const out = cardResponse(request.method, request.headers);
  return new Response(out.body, { status: out.status, headers: out.headers });
}

async function mcp(request, env, url) {
  if (!(await withinLimit(request, env))) {
    // The body is not read, so the line can only name what the headers say.
    console.log(logLine(request, null, 429));
    return new Response(TOO_MANY, { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '60', ...NOINDEX } });
  }
  let body = null;
  const stub = (id) => env.ROOM.get(env.ROOM.idFromName(id));
  const rooms = { run: (id, op, args) => stub(id).run(op, args), pot: (id) => stub(id).pot() };
  // Per pot, 60 tool calls a minute, whoever makes them: everyone in one chat app shares a
  // sender, so the pot is the better key. Per sender, 20 new pots a minute.
  const limits = { room: (id) => within(env.PER_ROOM, id), start: () => within(env.PER_START, senderOf(request)) };
  const appUrl = env.APP_URL ?? new URL(`${firstBase(env.BASE_PATH)}/`, request.url).href;
  const out = await handleMcp(
    { method: request.method, headers: request.headers, text: async () => (body = await readCapped(request)) },
    {
      tools: TOOLS,
      call: (name, args, client) => callTool(name, args, { client, rooms, limits, appUrl, presets, library }),
      instructions: SERVER_INSTRUCTIONS,
      serverInfo: SERVER_INFO,
      allowedOrigins: LOCAL_HOSTS.has(url.hostname) ? [url.origin, INSPECTOR] : [url.origin],
      newId: newRoomId,
    },
  );
  console.log(logLine(request, body, out.status));
  return new Response(out.body, { status: out.status, headers: out.headers });
}

/**
 * The body as text, read no further than the chunk that passes the limit: a
 * body without Content-Length is otherwise read whole before mcp.js can refuse
 * it. What comes back is then still over the limit, so mcp.js answers 413.
 * @param {Request} request @returns {Promise<string>}
 */
async function readCapped(request) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  while (size <= MAX_BODY_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  if (size > MAX_BODY_BYTES) await reader.cancel();
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/** One line per request: the method, the protocol version and the status. Never arguments or addresses. */
function logLine(request, body, status) {
  let message = null;
  try {
    message = body === null ? null : JSON.parse(body);
  } catch {
    // A body that is not JSON is logged as '-'.
  }
  const method = [message?.method, request.headers.get('Mcp-Method')].find((m) => METHODS.has(m)) ?? '-';
  const asked = [
    message?.params?._meta?.['io.modelcontextprotocol/protocolVersion'],
    request.headers.get('MCP-Protocol-Version'),
    method === 'initialize' ? message?.params?.protocolVersion : undefined,
  ].find((v) => VERSIONS.has(v));
  return `Vasecreator MCP: ${request.method} ${method} ${asked ?? '-'} ${status}`;
}
