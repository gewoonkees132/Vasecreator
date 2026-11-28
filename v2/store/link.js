// Packing a design into a link (docs/design/v2-co-design.md §7.2). The
// deflate-raw stream is CompressionStream: browsers, Node 18+ and Workers.

import { MAX_LINK_JSON, MAX_LINK_LENGTH, linkJson, parseDesignText, parsePlainLink } from '../core/link.js';

const PREFIX = 'z.';

function toBase64Url(bytes) {
  let binary = '';
  // In chunks: one call with every byte would overflow the argument stack.
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64Url(text) {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) throw new TypeError('not readable as a design');
  let binary;
  try {
    binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  } catch {
    throw new TypeError('not readable as a design');
  }
  return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
}

async function deflate(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Reads the inflated text chunk by chunk and stops as soon as it is too long,
// so a few hundred bytes that inflate to megabytes cost a few chunks.
async function inflate(bytes) {
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  writer.write(bytes).catch(() => {});
  writer.close().catch(() => {});
  const reader = stream.readable.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      if (text.length > MAX_LINK_JSON) throw new TypeError('too big');
    }
    text += decoder.decode();
  } catch (error) {
    reader.cancel().catch(() => {});
    writer.abort().catch(() => {});
    throw error instanceof TypeError && error.message === 'too big' ? error : new TypeError('not readable as a design');
  }
  return text;
}

/**
 * @param {object} design
 * @returns {Promise<string>} 'z.' + base64url(deflate-raw(text)), or the
 *   percent-encoded text where there is no CompressionStream
 */
export async function packDesign(design) {
  const json = linkJson(design);
  if (typeof CompressionStream === 'undefined') return encodeURIComponent(json);
  return PREFIX + toBase64Url(await deflate(json));
}

/**
 * @param {string} value a 'z.…' value or a plain one
 * @returns {Promise<object>}
 * @throws {TypeError} when it is unreadable, not a design or too big
 */
export async function unpackDesign(value) {
  if (typeof value !== 'string') throw new TypeError('not readable as a design');
  if (value.length > 4 * MAX_LINK_JSON) throw new TypeError('too big');
  if (!value.startsWith(PREFIX)) return parsePlainLink(value);
  if (typeof DecompressionStream === 'undefined') throw new TypeError('this browser cannot open packed links');
  return parseDesignText(await inflate(fromBase64Url(value.slice(PREFIX.length))));
}

/**
 * @param {object} design
 * @param {string} base the address of the app, without a #
 * @returns {Promise<string|null>} null when the link would be too long to hand out
 */
export async function designLink(design, base) {
  if (linkJson(design).length > MAX_LINK_JSON) return null;
  const link = `${base}#design=${await packDesign(design)}`;
  return link.length > MAX_LINK_LENGTH ? null : link;
}
