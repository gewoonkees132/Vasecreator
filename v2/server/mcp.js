// MCP over HTTP (co-design slice 2), hand-written so the server gains no
// dependency. One POST is one JSON-RPC message and one answer; nothing streams,
// because every tool answers in one go. It speaks two eras on one endpoint:
// the 2026-07-28 revision, where every request carries its version, client and
// capabilities in _meta and the server keeps nothing between requests; and the
// 2025 revisions, which open with initialize. The 2025 session id is not a key
// to anything stored: it only carries the client's name back to us, so this
// file stays pure and runs under node --test.

import { cleanText } from './room.js';

export const MODERN = '2026-07-28';
export const LEGACY = Object.freeze(['2025-11-25', '2025-06-18', '2025-03-26']);
export const MAX_BODY_BYTES = 256 * 1024;

/** @typedef {{ name: string, title?: string }} Client */
/** @typedef {{ method: string, headers: Headers, text: () => Promise<string> }} HttpIn */
/** @typedef {{ status: number, headers: Record<string, string>, body: string }} HttpOut */
/**
 * @typedef {{ tools: object[], call: (name: string, args: object, client: Client) => Promise<object>,
 *   instructions: string, serverInfo: { name: string, title: string, version: string },
 *   allowedOrigins: string[], newId: () => string }} Handlers
 */

const SUPPORTED = Object.freeze([MODERN, ...LEGACY]);
const KEY = 'io.modelcontextprotocol/';
// The tool list and the server's description are the same for everyone, so a
// client or a shared cache may keep them for an hour ("public" in the schema).
const CACHE = Object.freeze({ ttlMs: 3_600_000, cacheScope: 'public' });
const FAILED = 'Something went wrong in Vasecreator. Try again in a moment.';
const CLIENT_NAME_MAX = 40;
const SESSION_MAX = 512;
const MAX_VERSION_ECHO = 64;

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const HEADER_MISMATCH = -32020;
const UNSUPPORTED_VERSION = -32022;

/**
 * Answers one HTTP request to the MCP endpoint.
 * @param {HttpIn} req @param {Handlers} handlers @returns {Promise<HttpOut>}
 */
export async function handleMcp(req, handlers) {
  // No Origin passes: chat apps call from their own servers, not from a page.
  const origin = req.headers.get('Origin');
  if (origin !== null && !handlers.allowedOrigins.includes(origin)) return failure(403, undefined, INVALID_REQUEST, 'Origin not allowed');
  if (req.method !== 'POST') return failure(405, undefined, INVALID_REQUEST, 'Send each message as a POST', { Allow: 'POST' });

  if (Number(req.headers.get('Content-Length')) > MAX_BODY_BYTES) return tooLarge();
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES || new TextEncoder().encode(text).length > MAX_BODY_BYTES) return tooLarge();

  let message;
  try {
    message = JSON.parse(text);
  } catch {
    return failure(400, undefined, PARSE_ERROR, 'Parse error');
  }
  if (Array.isArray(message)) return failure(400, undefined, INVALID_REQUEST, 'Batches are not supported; send one message per request');
  if (!isObject(message) || message.jsonrpc !== '2.0') return failure(400, undefined, INVALID_REQUEST, 'Invalid request');

  // Notifications (and, in 2025, a client's answer to a server request, which
  // this server never sends) are accepted and need nothing back. The 2026
  // revision defines no header rules for them.
  if (!('id' in message)) {
    return typeof message.method === 'string' ? accepted() : failure(400, undefined, INVALID_REQUEST, 'Invalid request');
  }
  if (typeof message.method !== 'string') {
    return 'result' in message || 'error' in message ? accepted() : failure(400, undefined, INVALID_REQUEST, 'Invalid request');
  }
  const { id } = message;
  if (typeof id !== 'string' && !Number.isInteger(id)) return failure(400, undefined, INVALID_REQUEST, 'A request id is a string or an integer');
  const params = message.params === undefined ? {} : message.params;
  if (!isObject(params)) return failure(400, id, INVALID_REQUEST, 'params must be an object');

  const meta = isObject(params._meta) ? params._meta : {};
  const bodyVersion = meta[`${KEY}protocolVersion`];
  const headerVersion = req.headers.get('MCP-Protocol-Version');
  if (bodyVersion !== undefined) {
    if (typeof bodyVersion !== 'string') return failure(400, id, INVALID_PARAMS, `_meta ${KEY}protocolVersion must be a string`);
    if (!SUPPORTED.includes(bodyVersion)) return unsupported(id, bodyVersion);
    if (bodyVersion === MODERN) return modernRequest(req.headers, id, message.method, params, meta, handlers);
  }
  if (headerVersion === MODERN) {
    return bodyVersion === undefined
      ? failure(400, id, INVALID_PARAMS, `Missing _meta ${KEY}protocolVersion`)
      : failure(400, id, HEADER_MISMATCH, 'Header mismatch: MCP-Protocol-Version does not match the body');
  }
  if (headerVersion !== null && !LEGACY.includes(headerVersion)) return unsupported(id, headerVersion);
  return legacyRequest(req.headers, id, message.method, params, handlers);
}

/**
 * A 2025 session id: the client's name and title, readable again by
 * clientFromSession, then the caller's random part so two sessions differ.
 * @param {Client} client @param {string} random
 */
export function sessionFor(client, random) {
  const { name, title } = clientFrom(client);
  return `v1.${base64url(JSON.stringify(title ? { n: name, t: title } : { n: name }))}.${random}`;
}

/** @param {string | null} id @returns {Client | null} */
export function clientFromSession(id) {
  if (typeof id !== 'string' || id.length > SESSION_MAX) return null;
  const match = /^v1\.([A-Za-z0-9_-]+)\.[\x21-\x7e]+$/.exec(id);
  if (!match) return null;
  let payload;
  try {
    payload = JSON.parse(fromBase64(match[1].replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return null;
  }
  if (!isObject(payload) || typeof payload.n !== 'string' || !cleanText(payload.n, CLIENT_NAME_MAX)) return null;
  return clientFrom({ name: payload.n, title: payload.t });
}

/** @param {Headers} headers @param {string | number} id @param {string} method @param {object} params @param {object} meta @param {Handlers} handlers */
async function modernRequest(headers, id, method, params, meta, handlers) {
  const mismatch = headerProblem(headers, method, params);
  if (mismatch) return failure(400, id, HEADER_MISMATCH, mismatch);
  if (!isObject(meta[`${KEY}clientCapabilities`])) return failure(400, id, INVALID_PARAMS, `Missing _meta ${KEY}clientCapabilities`);
  // Headers named Mcp-Session-Id are ignored: this era has no sessions.
  const client = clientFrom(meta[`${KEY}clientInfo`]);
  const outcome = method === 'server/discover'
    ? { result: { supportedVersions: [...SUPPORTED], capabilities: { tools: {} }, instructions: handlers.instructions, ...CACHE } }
    : await common(method, params, client, handlers, true);
  if ('result' in outcome) {
    const { result } = outcome;
    return success(id, { ...result, resultType: 'complete', _meta: { ...result._meta, [`${KEY}serverInfo`]: handlers.serverInfo } });
  }
  return failure(outcome.code === METHOD_NOT_FOUND ? 404 : 200, id, outcome.code, outcome.message);
}

/** @param {Headers} headers @param {string | number} id @param {string} method @param {object} params @param {Handlers} handlers */
async function legacyRequest(headers, id, method, params, handlers) {
  if (method === 'initialize') {
    const protocolVersion = LEGACY.includes(params.protocolVersion) ? params.protocolVersion : LEGACY[0];
    const result = { protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: handlers.serverInfo, instructions: handlers.instructions };
    return success(id, result, { 'Mcp-Session-Id': sessionFor(clientFrom(params.clientInfo), handlers.newId()) });
  }
  const client = clientFromSession(headers.get('Mcp-Session-Id')) ?? { name: 'unknown' };
  const outcome = await common(method, params, client, handlers, false);
  return 'result' in outcome ? success(id, outcome.result) : failure(200, id, outcome.code, outcome.message);
}

/**
 * The methods both eras share.
 * @returns {Promise<{ result: object } | { code: number, message: string }>}
 */
async function common(method, params, client, handlers, modern) {
  if (method === 'ping') return { result: {} };
  if (method === 'tools/list') return { result: modern ? { tools: handlers.tools, ...CACHE } : { tools: handlers.tools } };
  if (method !== 'tools/call') return { code: METHOD_NOT_FOUND, message: 'Method not found' };
  const { name } = params;
  const args = params.arguments === undefined ? {} : params.arguments;
  if (typeof name !== 'string' || !handlers.tools.some((tool) => tool.name === name)) return { code: INVALID_PARAMS, message: 'Unknown tool' };
  if (!isObject(args)) return { code: INVALID_PARAMS, message: 'Tool arguments must be an object' };
  let result;
  try {
    result = await handlers.call(name, args, client);
  } catch (error) {
    // Only the tool's own name and the kind of error: a message or the
    // arguments could hold what a person wrote, and logs keep nothing of that.
    console.error(`Vasecreator MCP: tool ${name} failed (${error instanceof Error ? error.name : typeof error})`);
    return { result: failedResult() };
  }
  if (!isObject(result)) {
    console.error(`Vasecreator MCP: tool ${name} gave no result`);
    return { result: failedResult() };
  }
  return { result };
}

function failedResult() {
  return { isError: true, content: [{ type: 'text', text: FAILED }] };
}

/**
 * What is wrong with the mirrored headers of a 2026 request, or '' when nothing is.
 * Names the header only: the values came from the caller.
 */
function headerProblem(headers, method, params) {
  const version = headers.get('MCP-Protocol-Version');
  if (version === null) return 'Missing MCP-Protocol-Version header';
  if (version !== MODERN) return 'Header mismatch: MCP-Protocol-Version does not match the body';
  const mirrored = headers.get('Mcp-Method');
  if (mirrored === null) return 'Missing Mcp-Method header';
  if (mirrored !== method) return 'Header mismatch: Mcp-Method does not match the body';
  if (method === 'tools/call') {
    const name = headers.get('Mcp-Name');
    if (name === null) return 'Missing Mcp-Name header';
    if (decodeHeader(name) !== params.name) return 'Header mismatch: Mcp-Name does not match the body';
  }
  return '';
}

/** A header value in the =?base64?…?= form a client uses for names that are not plain ASCII. */
function decodeHeader(value) {
  const match = /^=\?base64\?(.*)\?=$/.exec(value);
  if (!match) return value;
  try {
    return fromBase64(match[1]);
  } catch {
    return null;
  }
}

/** @returns {Client} */
function clientFrom(info) {
  const name = cleanText(isObject(info) ? info.name : '', CLIENT_NAME_MAX) || 'unknown';
  const title = cleanText(isObject(info) ? info.title : '', CLIENT_NAME_MAX);
  return title ? { name, title } : { name };
}

function base64url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Standard Base64 to UTF-8 text; throws on anything that is not both. */
function fromBase64(base64) {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const HEADERS = Object.freeze({ 'Content-Type': 'application/json', 'X-Robots-Tag': 'noindex' });

/** @returns {HttpOut} */
function answer(status, body, more = {}) {
  return { status, headers: { ...HEADERS, ...more }, body };
}

function success(id, result, more) {
  return answer(200, JSON.stringify({ jsonrpc: '2.0', id, result }), more);
}

/** A JSON-RPC error; without an id when the request's id could not be read. */
function failure(status, id, code, message, more, data) {
  const error = data === undefined ? { code, message } : { code, message, data };
  return answer(status, JSON.stringify(id === undefined ? { jsonrpc: '2.0', error } : { jsonrpc: '2.0', id, error }), more);
}

/** The version asked goes back only when it is short: it is the caller's text, and a body may hold 256 KiB of it. */
function unsupported(id, requested) {
  const data = typeof requested === 'string' && requested.length <= MAX_VERSION_ECHO ? { supported: [...SUPPORTED], requested } : { supported: [...SUPPORTED] };
  return failure(400, id, UNSUPPORTED_VERSION, 'Unsupported protocol version', undefined, data);
}

function tooLarge() {
  return failure(413, undefined, INVALID_REQUEST, `A message is at most ${MAX_BODY_BYTES} bytes`);
}

function accepted() {
  return answer(202, '');
}
