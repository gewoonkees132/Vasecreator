// The messages between a browser and its pot's room (co-design slice 3, C85):
// JSON over one WebSocket. Everything a browser sends is read here before the
// room sees it, and what is not a well-formed message is nothing at all: the
// room stays as it was and answers nothing. Pure, so it runs under node --test;
// the room object only passes texts through.

import { DESIGN_VERSION } from '../core/design.js';
import { PARTS } from '../core/fields.js';
import { MAX_VALUE_DEPTH, cleanFields, deeperThan } from '../core/wire.js';
import { PROTOCOL_VERSION } from './room.js';

/** @typedef {import('../core/wire.js').Field} Field */
/** @typedef {import('../core/fields.js').Part} Part */
/**
 * What a browser sends.
 * @typedef {{ t: 'hello', protocol: number, version: number, hand: string, design?: object, seen?: number }
 *   | { t: 'set', fields: Field[], label: string, done: boolean }
 *   | { t: 'undo', step: number, parts?: Part[] }
 *   | { t: 'picture', id: string, png: string | null }
 *   | { t: 'sync' }} Message
 */

/** Any message but a picture is at most this long, as the address's own requests are (C82). */
export const MAX_MESSAGE_CHARS = 256 * 1024;
/** A room holds this many browsers (C94). */
export const MAX_SOCKETS = 8;
/** One browser may send this many messages a minute: a drag sends four a second (C86, C94). */
export const SOCKET_MESSAGES_PER_MINUTE = 240;
/** How long the room waits for a browser's picture before it answers with the side view (C95). */
export const PICTURE_WAIT_MS = 3000;
/** A picture's base64 is at most this long: a 384 px PNG is a tenth of it. */
export const MAX_PICTURE_CHARS = 400 * 1024;
/** A browser's hand (C87): never one an AI could have, which starts with `ai:`. */
export const HAND_RE = /^b:[A-Za-z0-9_-]{22}$/;
/**
 * The Worker's mark on a socket that may start a room (C107): set only when
 * the browser asked with ?start=1 and the limit on new pots let it through.
 * The Worker deletes whatever a sender put in it.
 */
export const START_HEADER = 'X-Vasecreator-Start';

/**
 * @param {{ get(name: string): string | null }} headers  the request the Worker passed to the room
 * @returns {boolean} whether the Worker marked this socket to start a room
 */
export function mayStart(headers) {
  return headers.get(START_HEADER) === '1';
}

const LABEL_MAX = 200;
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
// The first twelve characters of any PNG's base64: its eight-byte signature and the start of IHDR's length.
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const count = (v) => Number.isInteger(v) && v >= 0;

function isPng(base64) {
  if (typeof base64 !== 'string' || base64.length < 12 || base64.length > MAX_PICTURE_CHARS || !BASE64_RE.test(base64)) return false;
  const head = atob(base64.slice(0, 12));
  return PNG_SIGNATURE.every((byte, i) => head.charCodeAt(i) === byte);
}

const READERS = {
  hello(m) {
    if (typeof m.protocol !== 'number' || typeof m.version !== 'number' || typeof m.hand !== 'string' || !HAND_RE.test(m.hand)) return null;
    const out = { t: 'hello', protocol: m.protocol, version: m.version, hand: m.hand };
    if (m.design !== undefined) {
      if (!isObject(m.design) || deeperThan(m.design, MAX_VALUE_DEPTH)) return null;
      out.design = m.design;
    }
    if (m.seen !== undefined) {
      if (!count(m.seen)) return null;
      out.seen = m.seen;
    }
    return out;
  },
  set(m) {
    const fields = cleanFields(m.fields);
    if (!fields) return null;
    return { t: 'set', fields, label: typeof m.label === 'string' ? m.label.slice(0, LABEL_MAX) : '', done: m.done === true };
  },
  undo(m) {
    if (!count(m.step)) return null;
    if (m.parts === undefined) return { t: 'undo', step: m.step };
    if (!Array.isArray(m.parts) || m.parts.length > PARTS.length || !m.parts.every((p) => PARTS.includes(p))) return null;
    return { t: 'undo', step: m.step, parts: [...m.parts] };
  },
  picture(m) {
    // png null: this browser has no picture to give, a hidden tab for one (final review M8).
    if (typeof m.id !== 'string' || !ID_RE.test(m.id) || (m.png !== null && !isPng(m.png))) return null;
    return { t: 'picture', id: m.id, png: m.png };
  },
  sync() {
    return { t: 'sync' };
  },
};

/**
 * One text off a socket as a message. Only the members a message holds come back.
 * @param {unknown} text
 * @returns {Message | null} null for anything that is no well-formed message, or is too long to be one
 */
export function readMessage(text) {
  if (typeof text !== 'string' || text.length > MAX_PICTURE_CHARS + 200) return null;
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(json) || typeof json.t !== 'string' || !Object.hasOwn(READERS, json.t)) return null;
  if (json.t !== 'picture' && text.length > MAX_MESSAGE_CHARS) return null;
  return READERS[json.t](json);
}

/** Whether a browser and this room speak the same protocol and design version (C71). */
export function versionsMatch(hello) {
  return hello.protocol === PROTOCOL_VERSION && hello.version === DESIGN_VERSION;
}

/**
 * The first message to a browser, and the answer to a `sync`: the pot as the room has it.
 * @param {object} answer a `join` answer of the room
 */
export function welcome(answer) {
  return {
    t: 'welcome', protocol: PROTOCOL_VERSION, version: DESIGN_VERSION, seq: answer.seq, design: answer.design,
    ai: answer.ai, working: answer.working, last: answer.last, missed: answer.missed,
  };
}

/**
 * A room's event as one socket hears it: `mine` says whether its own hand did it.
 * No hand is ever sent on: a hand is what lets a browser speak as itself.
 * @param {import('./room.js').RoomEvent} event @param {string} hand the socket's own
 */
export function forSocket(event, hand) {
  if (event.t === 'change') {
    const { hand: by, ...rest } = event;
    return { ...rest, mine: by === hand };
  }
  if (event.t === 'closed') {
    const { hand: by, ...step } = event.step;
    return { t: 'closed', step, mine: by === hand };
  }
  return { ...event };
}

/**
 * The answer to an `undo`, for the socket that asked. A step the room does not
 * know reads as too old: either way there is nothing here to take back.
 * @param {number} step the step asked for @param {object} answer an `undoStep` answer of the room
 */
export function undone(step, answer) {
  if (answer.nothing || answer.error) {
    return { t: 'undone', step, parts: [], kept: [], nothing: true, why: answer.why ?? 'too-old' };
  }
  return { t: 'undone', step, parts: answer.parts, kept: answer.kept };
}

/**
 * A token bucket: `limit` takes at once, filling again evenly over `perMs`.
 * @param {number} limit @param {number} perMs
 * @returns {{ take(now: number): boolean }}
 */
export function createBucket(limit, perMs) {
  let tokens = limit;
  let at = null;
  return {
    take(now) {
      if (at !== null && now > at) tokens = Math.min(limit, tokens + ((now - at) * limit) / perMs);
      at = at === null ? now : Math.max(at, now);
      if (tokens < 1) return false;
      tokens -= 1;
      return true;
    },
  };
}
