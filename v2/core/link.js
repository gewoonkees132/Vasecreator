// Design links (docs/design/v2-co-design.md §7.2): `#design=<the design>` and
// `#with=<room id>`. Pure: the packing lives in store/link.js.

import { compactDesign } from './design.js';

export const MAX_LINK_JSON = 64 * 1024;
export const MAX_LINK_LENGTH = 8000;

const ROOM_ID = /^[A-Za-z0-9_-]{16,64}$/;

const isBase64Url = (ch) => (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch === '_' || ch === '-';

// Chat apps add a full stop, a bracket, a quote or a comma after a link, and
// the address bar may encode it (%22) so its hex digits look like base64url.
// So cut at the first character outside the set. A loop, not a regular
// expression: the value may be megabytes of hostile text.
function cutAtFirstOutsider(value) {
  let end = 0;
  while (end < value.length && isBase64Url(value[end])) end += 1;
  return value.slice(0, end);
}

/**
 * @param {string} hash the part after the address, with or without the #
 * @returns {{kind: 'design', value: string} | {kind: 'with', room: string} | null}
 */
export function readLinkHash(hash) {
  if (typeof hash !== 'string') return null;
  let text = hash.trim();
  if (text.startsWith('#')) text = text.slice(1).trim();
  if (text.startsWith('design=')) {
    let value = text.slice('design='.length).trim();
    if (value.startsWith('z.')) value = 'z.' + cutAtFirstOutsider(value.slice(2));
    else {
      const raw = value.lastIndexOf('}');
      const encoded = value.toLowerCase().lastIndexOf('%7d');
      const cut = Math.max(raw, encoded < 0 ? -1 : encoded + 2);
      if (cut >= 0) value = value.slice(0, cut + 1);
    }
    return value ? { kind: 'design', value } : null;
  }
  if (text.startsWith('with=')) {
    const room = cutAtFirstOutsider(text.slice('with='.length).trim());
    return ROOM_ID.test(room) ? { kind: 'with', room } : null;
  }
  return null;
}

/**
 * The text a link carries: the compact design with only the name and the
 * description of its meta (dates and ids mean nothing to the one who opens it).
 * @param {object} design
 * @returns {string}
 */
export function linkJson(design) {
  const out = { ...compactDesign(design) };
  if (out.meta && typeof out.meta === 'object') {
    const meta = {};
    if (out.meta.name !== undefined) meta.name = out.meta.name;
    if (out.meta.description !== undefined) meta.description = out.meta.description;
    out.meta = meta;
  }
  return JSON.stringify(out);
}

/**
 * Parses design text, which must be a plain object.
 * @param {string} text
 * @returns {object}
 * @throws {TypeError}
 */
export function parseDesignText(text) {
  if (text.length > MAX_LINK_JSON) throw new TypeError('too big');
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new TypeError('not readable as a design');
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('not a design');
  return value;
}

/**
 * A design written out as plain text, raw or percent-encoded.
 * @param {string} value
 * @returns {object}
 * @throws {TypeError} whatever is wrong with it
 */
export function parsePlainLink(value) {
  if (typeof value !== 'string') throw new TypeError('not readable as a design');
  if (value.length > 4 * MAX_LINK_JSON) throw new TypeError('too big');
  const text = value.trim();
  if (text.startsWith('{')) {
    try {
      return parseDesignText(text);
    } catch (error) {
      // A raw design whose text holds a lone % may still be percent-encoded.
      if (!text.includes('%') || /too big/.test(error.message)) throw error;
    }
  }
  let decoded;
  try {
    decoded = decodeURIComponent(text);
  } catch {
    throw new TypeError('not readable as a design');
  }
  return parseDesignText(decoded.trim());
}
