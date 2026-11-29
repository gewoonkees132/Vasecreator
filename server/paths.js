// Where a request lands, and the server card (co-design slice 4). Pure, so it
// is tested in Node; worker.js wires it in.
//
// The Worker may be mounted under more than one base at once (C101): today
// '/v2' alone, at the swap ',/v2' (the root and /v2), so that links and chats
// from before the swap keep working beside the one address that is listed.

import { DISCOVERY_ON, serverCard } from '../core/discovery.js';
import { hashText } from '../core/raster.js';
import { LEGACY, MODERN } from './mcp.js';

const NOINDEX = Object.freeze({ 'X-Robots-Tag': 'noindex' });

// The bases, longest first, so '/v2/mcp' is '/mcp' under '/v2' before the root sees it whole.
const basesOf = (basePaths) => String(basePaths ?? '').split(',').map((b) => b.trim().replace(/\/+$/, ''))
  .sort((a, b) => b.length - a.length);

/**
 * The path below the first base that holds it, else null.
 * @param {string} pathname
 * @param {string | undefined} basePaths comma-separated; an empty entry (or none at all) is the root
 * @returns {string | null}
 */
export function pathBelow(pathname, basePaths) {
  for (const base of basesOf(basePaths)) {
    if (!base) return pathname;
    if (pathname.startsWith(`${base}/`)) return pathname.slice(base.length);
  }
  return null;
}

/** The first base as written: where a link opens the app when APP_URL is not set. */
export function firstBase(basePaths) {
  return String(basePaths ?? '').split(',')[0].trim().replace(/\/+$/, '');
}

const CARD_TYPE = 'application/mcp-server-card+json';
// The card's body is the same for every request, so it and its tag are made once.
let made = null;
function card() {
  if (!made) {
    const body = JSON.stringify(serverCard([MODERN, ...LEGACY]), null, 2) + '\n';
    made = { body, etag: `"${hashText(body)}"` };
  }
  return made;
}

// The headers the server-card extension asks of a hosted card (docs/discovery.md, read 2026-11-29).
const cardHeaders = (etag) => ({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET',
  'Access-Control-Allow-Headers': 'Content-Type, If-None-Match',
  'Access-Control-Expose-Headers': 'ETag',
  'Cache-Control': 'public, max-age=3600',
  ETag: etag,
});

// Whether If-None-Match names this tag: a list, weak tags compared weakly, or *.
function matches(asked, etag) {
  if (!asked) return false;
  return asked.split(',').map((t) => t.trim().replace(/^W\//, '')).some((t) => t === '*' || t === etag);
}

/**
 * The answer at /mcp/server-card (C102). While discovery is off there is no
 * card: a 404 like any path that is not there.
 * @param {string} method
 * @param {{ get(name: string): string | null }} headers
 * @param {boolean} [on]
 * @returns {{ status: number, headers: Record<string, string>, body: string | null }}
 */
export function cardResponse(method, headers, on = DISCOVERY_ON) {
  if (!on) return { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...NOINDEX }, body: 'Not found\n' };
  const { body, etag } = card();
  if (method === 'OPTIONS') return { status: 204, headers: cardHeaders(etag), body: null };
  if (method !== 'GET' && method !== 'HEAD') return { status: 405, headers: { Allow: 'GET, HEAD, OPTIONS' }, body: null };
  if (matches(headers.get('If-None-Match'), etag)) return { status: 304, headers: cardHeaders(etag), body: null };
  return { status: 200, headers: { 'Content-Type': CARD_TYPE, ...cardHeaders(etag) }, body: method === 'HEAD' ? null : body };
}
