// The seven tools an AI designs a pot with (co-design slices 2 and 3, spec §7.3).
// Each call becomes one op on one room through `rooms.run`, which in the
// Worker is a Durable Object and in the tests a Map. Everything the AI sends
// is checked here first, so the only thing that can throw out of `rooms.run`
// is the room being out of reach; that, and only that, is the "resting" answer.
// No error's message ever reaches an answer.

import { DESIGN_SCHEMA, DESIGN_VERSION, looksLikeDesign, normaliseDesign } from '../core/design.js';
import { correctionText } from '../core/corrections.js';
import { buildGuide } from '../core/guide.js';
import { readLinkHash } from '../core/link.js';
import { PICTURE_KINDS as DRAWN_KINDS } from '../core/picture.js';
import { designLink, unpackDesign } from '../store/link.js';
import { encodePng, toBase64 } from './png.js';
import { cleanText } from './room.js';

/** @typedef {import('./mcp.js').Client} Client */
/**
 * @typedef {{ client: Client,
 *   rooms: { run(roomId: string, op: string, args: object): Promise<object>, pot?(roomId: string): Promise<{ png: string } | null> },
 *   limits?: { room(roomId: string): Promise<boolean>, start(): Promise<boolean> },
 *   appUrl: string, presets: object[], library: object, roomId?: () => string }} ToolContext
 */

export const TOOL_NAMES = Object.freeze(['get_guide', 'start_design', 'join_design', 'get_design', 'change_design', 'get_picture', 'undo_my_work']);

const DEFAULT_PRESET = 'Classic vase';
const NAME_MAX = 40;
const DESIGN_NAME_MAX = 80;
const ECHO_MAX = 40;
const START_TRIES = 3;
// The pictures: the ones the room draws, and pot, a browser's own.
const PICTURE_KINDS = Object.freeze([...DRAWN_KINDS, 'pot']);
const DEFAULT_PICTURE = 'front';
// What each picture shows, said with it (a draft for the owner).
const ABOUT = Object.freeze({
  front: 'The pot from the front, shaded.',
  side: 'The pot from its right side, a quarter turn from the front: the front is on the left.',
  top: 'The pot from above: the front is at the bottom.',
  'three-quarter': 'The pot from the front right, a little above.',
  wall: 'The wall rolled out flat: round the pot from left to right as seen from outside (the back at both ends, the front in the middle), the height from bottom to top. Dark is in, light is out of the same pot without its Pattern and Morph, so the whole Pattern and Morph show at once. The dashed line is the seam. In a strip just right of the seam, layers.seam.rampPoints cells of a Pattern wide, each layer climbs to its own height and a Pattern\'s row blends in from the row below, so the Pattern leans and its greys mix there: that is how it prints. With layers.seam.style planar, the gap at the rim just left of the seam is where the top layer stops, two bead widths short of it.',
  pattern: 'The Pattern\'s drawing as Vasecreator reads it, top row at the top, the tile twice across and twice up: near white is "+" (out), light grey is "0" (flat) and mid grey is "-" (in), as in the app\'s drawing editor; darker grey lines part the cells. The wall picture has its own scale, with the plain wall mid grey, so a cell\'s grey there depends on pattern.sits.',
  pot: 'The person\'s own 3D view, as their browser draws it.',
});
// What the rulers measure, said once with any picture that has them.
const RULERS = 'The rulers are in mm and measure the outside of the clay, as size in the answers does: the height from the bed, across from the pot\'s axis. The nozzle path (the r of form.profile.knots) is half a bead width inside it. In the three-quarter view the height ruler holds only at the axis.';
const RULED = new Set(['front', 'side', 'top', 'three-quarter', 'wall']);
// No design lies deeper than five levels; past this an argument is no design. It is
// refused here, since a room call clones its arguments and a clone that deep throws.
const MAX_ARG_DEPTH = 16;
const SIZE_KEYS = Object.freeze({ height_mm: 'heightMm', width_mm: 'widthMm', depth_mm: 'depthMm' });

// The link every answer with a pot hands over (C90): the pot's room, so it opens live.
const LIVE_NOTE = 'This link opens the pot live: the person sees every change you make from now on. It works until 30 days after the last change.';
// The design link, handed over only when the rooms cannot be reached.
const LINK_NOTE = 'This link opens a copy of the pot as it is now. After more changes, hand over the newer link.';
const TOO_BIG_NOTE = 'This pot is too big for a link, so there is no link to hand over.';
const SAY = Object.freeze({
  notRoom: 'That is not a room. Use the room from start_design or join_design.',
  designLink: 'That is a design link, not a room. join_design opens it and gives you a room.',
  notDesign: 'That is not a Vasecreator design. get_guide has the schema.',
  newer: 'That design was made by a newer Vasecreator than this one.',
  notLink: 'That link is not a Vasecreator link.',
  unreadable: 'That link could not be read; it may be cut short. Ask the person to copy it again.',
  changes: 'changes must be an object in the shape of the design schema (send {} to change only the size). get_guide has the schema.',
  changesHead: 'changes must leave schema and version out.',
  size: 'size takes height_mm, width_mm and depth_mm, each a number in mm.',
  kind: `kind is one of ${PICTURE_KINDS.join(', ')}.`,
  kinds: `kinds is a list of pictures, each one of ${PICTURE_KINDS.join(', ')}.`,
  summary: 'summary is required: one line in your words saying what this change does.',
  noLink: 'link is required: the Vasecreator link the person gave you.',
  exists: 'A new room could not be made just now. Try again.',
  busyRoom: 'Too many requests for this pot. Wait a minute, then go on.',
  busyStart: 'Too many new pots at once. Wait a minute.',
  resting: 'Co-design is resting until 00:00 UTC (the free daily allowance is used up), or the room could not be reached. Try again later.',
});
// The errors a room answers with, in words.
const ROOM_ERRORS = Object.freeze({
  'no-room': 'There is no pot behind that link. Rooms are deleted 30 days after their last change; start_design makes a new one.',
  'too-fast': 'Too many changes at once. Wait a minute, then go on.',
  'no-pattern': 'This pot has no Pattern yet.',
  // The room object's last net: a state too big to store is not stored (a draft for the owner).
  'too-big': 'This pot has grown too big for Vasecreator to keep, so the last change was not kept.',
  exists: SAY.exists,
});
// Why an undo did nothing, in words.
const UNDO_NOTES = Object.freeze({
  none: 'There is nothing of yours to undo.',
  'too-old': 'That work is too far back to undo. Change it back with change_design instead.',
});
const ROOM_ERROR_OTHER = 'The room could not do that. Try again.';

// How any PNG's base64 begins: its signature.
const PNG_BASE64_HEAD = 'iVBORw0KGgo';

const READ_ONLY = Object.freeze({ readOnlyHint: true, openWorldHint: false });
const WRITES = Object.freeze({ readOnlyHint: false, destructiveHint: false, openWorldHint: false });
const ROOM = { type: 'string', description: 'The room from start_design or join_design (its id, or a link with #with=).' };
const YOUR_NAME = { type: 'string', description: 'Your name as the person should see it, for example Claude.' };

export const TOOLS = Object.freeze([
  {
    name: 'get_guide',
    title: 'How to design with Vasecreator',
    description: 'Read this first. How to design a pot with Vasecreator: the questions to ask, the design schema, the presets, the Patterns and worked examples.',
    inputSchema: { type: 'object', properties: {} },
    annotations: READ_ONLY,
  },
  {
    name: 'start_design',
    title: 'Start a pot',
    description: 'Start a new pot from a preset or from a whole design. Returns the room to use in the other tools, the design and a link that opens the pot live for the person.',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: `The name of a preset (get_guide lists them). Default: ${DEFAULT_PRESET}.` },
        design: { type: 'object', description: 'A whole design in the shape of the design schema, instead of from.' },
        name: { type: 'string', description: 'The pot\'s name.' },
        your_name: YOUR_NAME,
      },
    },
    annotations: WRITES,
  },
  {
    name: 'join_design',
    title: 'Open a pot from a link',
    description: 'Open a pot from a link the person gave you: a Vasecreator link with #design= (makes a room from that pot) or #with= (joins that room).',
    inputSchema: {
      type: 'object',
      properties: {
        link: { type: 'string', description: 'The link as the person gave it.' },
        your_name: YOUR_NAME,
      },
      required: ['link'],
    },
    annotations: WRITES,
  },
  {
    name: 'get_design',
    title: 'Look at the pot',
    description: 'The pot as it is now: the design, its size, its warnings and notes, its numbers (the limits for its bead and layers, and its grid), what others changed since you last looked, and whether the person has the pot open (openInBrowser).',
    inputSchema: { type: 'object', properties: { room: ROOM, your_name: YOUR_NAME }, required: ['room'] },
    annotations: READ_ONLY,
  },
  {
    name: 'change_design',
    title: 'Change the pot',
    description: 'Change the pot. changes holds only the fields to change, in the shape of the design schema. size sets the height, and the width and depth as the Width and Depth controls set them: the wall\'s centre line at its widest. Returns what changed, every correction Vasecreator made, the warnings and the pot\'s numbers. controls in the answer are the Height, Width and Depth controls\' numbers; size in the answer is the outer size, a little larger. Send done: true when this round is finished.',
    inputSchema: {
      type: 'object',
      properties: {
        room: ROOM,
        changes: { type: 'object', description: 'Only the fields to change, in the shape of the design schema.' },
        size: {
          type: 'object',
          description: 'The size in mm, set as the Height, Width and Depth controls set it: width and depth are the wall\'s centre line at its widest.',
          properties: { height_mm: { type: 'number' }, width_mm: { type: 'number' }, depth_mm: { type: 'number' } },
        },
        summary: { type: 'string', description: 'One line in your words: what this change does. Your step in the person\'s history shows the latest one.' },
        done: { type: 'boolean', description: 'true with the last change of a round: it closes your step in the person\'s history. If that change has gone out already, send changes {} with done: true. Default: false.' },
        your_name: YOUR_NAME,
      },
      required: ['room', 'changes', 'summary'],
    },
    annotations: WRITES,
  },
  {
    name: 'get_picture',
    title: 'See the pot',
    description: 'Pictures of the pot, drawn by Vasecreator, so they need no browser: front, side (a quarter turn), top and three-quarter are the pot shaded, with rulers in mm to the outside of the clay; wall is the wall rolled out flat, dark in and light out, with the seam, so the whole Pattern and Morph show at once; pattern is the Pattern\'s drawing. Places that warn are coloured, red for an error and orange for a warning, with a key that names them; a pot with no warning has no colour. pot is the person\'s own 3D view while they have the pot open (else the three-quarter view, and the answer says so). Ask for several at once with kinds.',
    inputSchema: {
      type: 'object',
      properties: {
        room: ROOM,
        kind: { type: 'string', enum: PICTURE_KINDS, description: `One picture. Default: ${DEFAULT_PICTURE}.` },
        kinds: {
          type: 'array',
          items: { type: 'string', enum: PICTURE_KINDS },
          description: 'Several pictures in one call, instead of kind, for example ["front", "side", "wall"]. They come back in this order.',
        },
        your_name: YOUR_NAME,
      },
      required: ['room'],
    },
    annotations: READ_ONLY,
  },
  {
    name: 'undo_my_work',
    title: 'Undo my last change',
    description: 'Take back your last round of changes. Anything the person changed since stays as they left it.',
    inputSchema: { type: 'object', properties: { room: ROOM, your_name: YOUR_NAME }, required: ['room'] },
    annotations: WRITES,
  },
]);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** 22 characters of base64url from 16 random bytes: the room id is the only key (C48). */
export function newRoomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

// A room as the AI may hand it back: the id, a #with= link, or a whole address
// holding one, with whatever a chat app pasted after it (readLinkHash cuts that).
function roomOf(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  const hash = hashOf(text) ?? (text.startsWith('with=') ? text : `with=${text}`);
  const link = readLinkHash(hash);
  return link?.kind === 'with' ? link.room : null;
}

// The room, or the sentence that says why there is none.
function roomFrom(value) {
  const room = roomOf(value);
  if (room) return { room };
  const designLink = typeof value === 'string' && readLinkHash(hashOf(value.trim()) ?? '')?.kind === 'design';
  return { problem: designLink ? SAY.designLink : SAY.notRoom };
}

// The part of a pasted text from its link's # on. Words before the link may hold a # of their own.
function hashOf(text) {
  const link = text.search(/#(?:design|with)=/);
  if (link >= 0) return text.slice(link);
  const at = text.indexOf('#');
  return at >= 0 ? text.slice(at) : null;
}

// Who is calling (C77): one hand per chat app, always an AI, and a name only
// when there is one to say; without one the room keeps the name it has.
function handOf(client) {
  return `ai:${cleanText(client?.name || 'unknown', NAME_MAX)}`;
}

function byOf(client, args, always) {
  const own = cleanText(args.your_name, NAME_MAX);
  if (!own && !always) return { kind: 'ai' };
  const name = own || cleanText(client?.title, NAME_MAX) || cleanText(client?.name, NAME_MAX) || 'AI';
  return { kind: 'ai', name };
}

function who(ctx, args, always = false) {
  return { hand: handOf(ctx.client), by: byOf(ctx.client, args, always) };
}

// Whether a value nests deeper than `max` levels. Iterative, so no nesting can exhaust the stack.
function deeperThan(value, max) {
  const todo = [[value, 1]];
  while (todo.length) {
    const [v, depth] = todo.pop();
    if (v === null || typeof v !== 'object') continue;
    if (depth > max) return true;
    for (const child of Object.values(v)) todo.push([child, depth + 1]);
  }
  return false;
}

// Whether the room would take it: normaliseDesign throws for another schema or a newer version.
function designProblem(json) {
  if (!looksLikeDesign(json) || deeperThan(json, MAX_ARG_DEPTH)) return SAY.notDesign;
  try {
    normaliseDesign(json);
  } catch {
    return typeof json.version === 'number' && json.version > DESIGN_VERSION ? SAY.newer : SAY.notDesign;
  }
  return null;
}

function result(answer, extra = []) {
  return { content: [{ type: 'text', text: JSON.stringify(answer) }, ...extra], structuredContent: answer };
}

function failure(error, more = {}) {
  const answer = { error, ...more };
  return { content: [{ type: 'text', text: JSON.stringify(answer) }], structuredContent: answer, isError: true };
}

class Resting extends Error {}

async function run(ctx, roomId, op, args) {
  try {
    return await ctx.rooms.run(roomId, op, args);
  } catch {
    throw new Resting();
  }
}

// A limit, asked before the room is reached (C94). No limits, or one that cannot be asked, lets the call through:
// a limit is a net against a flood, never a reason for a pot not to work.
async function allowed(ask) {
  try {
    return (await ask()) !== false;
  } catch {
    return true;
  }
}
const roomAllowed = (ctx, room) => allowed(() => ctx.limits?.room(room));
const startAllowed = (ctx) => allowed(() => ctx.limits?.start());

// The design link: the whole pot in the link, for when there is no room to open.
async function designLinkOf(design, appUrl) {
  const link = await designLink(design, appUrl);
  return { link, linkNote: link ? LINK_NOTE : TOO_BIG_NOTE };
}

// What every answer with a pot carries; `design` only where the brief puts it.
async function potAnswer(ctx, room, answer, withDesign) {
  const { design, corrections, why, ...rest } = answer;
  const out = { room, link: `${ctx.appUrl}#with=${room}`, linkNote: LIVE_NOTE };
  if (withDesign) out.design = design;
  Object.assign(out, rest);
  // Two decimals, the finest step a control has: the clamps' arithmetic leaves long tails.
  for (const key of ['size', 'controls']) if (isObject(out[key])) out[key] = rounded(out[key]);
  if (Object.hasOwn(UNDO_NOTES, why ?? '')) out.note = UNDO_NOTES[why];
  if (Array.isArray(corrections)) out.corrections = corrections.map(correctionText);
  return out;
}

function rounded(numbers) {
  return Object.fromEntries(Object.entries(numbers).map(([k, n]) => [k, typeof n === 'number' ? Math.round(n * 100) / 100 : n]));
}

function errorOf(answer) {
  if (!isObject(answer) || answer.error === undefined) return null;
  return Object.hasOwn(ROOM_ERRORS, answer.error) ? ROOM_ERRORS[answer.error] : ROOM_ERROR_OTHER;
}

// A new room from a design: a fresh id, tried again on the near-impossible chance it is taken.
async function startRoom(ctx, args, json, label) {
  if (!(await startAllowed(ctx))) return failure(SAY.busyStart);
  const makeId = ctx.roomId ?? newRoomId;
  for (let i = 0; i < START_TRIES; i++) {
    const room = makeId();
    const answer = await run(ctx, room, 'start', { ...who(ctx, args, true), json, label });
    if (answer?.error !== 'exists') {
      const error = errorOf(answer);
      return error ? failure(error) : result(await potAnswer(ctx, room, answer, true));
    }
  }
  return failure(SAY.exists);
}

function presetFrom(presets, from) {
  if (from === undefined || from === null || from === '') return presets.find((p) => p.meta?.name === DEFAULT_PRESET) ?? presets[0];
  if (typeof from !== 'string') return null;
  const wanted = from.trim().toLowerCase();
  return presets.find((p) => typeof p.meta?.name === 'string' && p.meta.name.toLowerCase() === wanted) ?? null;
}

async function startDesign(args, ctx) {
  let json;
  let label;
  if (args.design !== undefined) {
    const problem = designProblem(args.design);
    if (problem) return failure(problem);
    json = args.design;
    label = 'Started from a design';
  } else {
    const preset = presetFrom(ctx.presets, args.from);
    if (!preset) {
      const asked = cleanText(typeof args.from === 'string' ? args.from : '', ECHO_MAX);
      const names = ctx.presets.map((p) => p.meta.name).join(', ');
      return failure(`${asked ? `There is no preset called "${asked}".` : 'from must be the name of a preset.'} The presets are: ${names}.`);
    }
    json = preset;
    label = `Started from ${preset.meta.name}`;
  }
  const name = cleanText(args.name, DESIGN_NAME_MAX);
  if (name) json = { ...json, meta: { ...(isObject(json.meta) ? json.meta : {}), name } };
  return withFallbackLink(ctx, json, () => startRoom(ctx, args, json, label));
}

// When the rooms are out of reach, a call that came with a pot still hands over its link.
async function withFallbackLink(ctx, json, go) {
  try {
    return await go();
  } catch (error) {
    if (!(error instanceof Resting)) throw error;
    return failure(SAY.resting, await designLinkOf(normaliseDesign(json), ctx.appUrl));
  }
}

async function joinDesign(args, ctx) {
  if (typeof args.link !== 'string' || !args.link.trim()) return failure(SAY.noLink);
  const text = args.link.trim();
  const hashed = readLinkHash(hashOf(text) ?? text);
  if (hashed?.kind === 'design') {
    let json;
    try {
      json = await unpackDesign(hashed.value);
    } catch {
      return failure(SAY.unreadable);
    }
    const problem = designProblem(json);
    if (problem) return failure(problem);
    return withFallbackLink(ctx, json, () => startRoom(ctx, args, json, 'Opened from a link'));
  }
  const room = roomOf(text);
  if (!room) return failure(SAY.notLink);
  if (!(await roomAllowed(ctx, room))) return failure(SAY.busyRoom);
  const answer = await run(ctx, room, 'join', who(ctx, args, true));
  const error = errorOf(answer);
  return error ? failure(error) : result(await potAnswer(ctx, room, answer, true));
}

// The tools that work on a room the AI already has.
async function onRoom(args, ctx, op, extra, withDesign) {
  const { room, problem } = roomFrom(args.room);
  if (problem) return failure(problem);
  if (!(await roomAllowed(ctx, room))) return failure(SAY.busyRoom);
  const answer = await run(ctx, room, op, { ...who(ctx, args), ...extra });
  const error = errorOf(answer);
  return error ? failure(error) : result(await potAnswer(ctx, room, answer, withDesign));
}

function sizeOf(size) {
  if (size === undefined || size === null) return { size: undefined };
  if (!isObject(size)) return { problem: SAY.size };
  const out = {};
  // One spelling: any other key would do nothing, so it is refused.
  for (const [from, value] of Object.entries(size)) {
    if (!Object.hasOwn(SIZE_KEYS, from)) return { problem: SAY.size };
    if (value === undefined) continue;
    if (typeof value !== 'number' || !Number.isFinite(value)) return { problem: SAY.size };
    out[SIZE_KEYS[from]] = value;
  }
  return { size: out };
}

async function changeDesign(args, ctx) {
  const { problem: notRoom } = roomFrom(args.room);
  if (notRoom) return failure(notRoom);
  if (!isObject(args.changes) || deeperThan(args.changes, MAX_ARG_DEPTH)) return failure(SAY.changes);
  // Laid over the room's design these would make normaliseDesign throw, so they are refused here.
  try {
    normaliseDesign({ schema: Object.hasOwn(args.changes, 'schema') ? args.changes.schema : DESIGN_SCHEMA, version: args.changes.version });
  } catch {
    return failure(SAY.changesHead);
  }
  const { size, problem } = sizeOf(args.size);
  if (problem) return failure(problem);
  if (!cleanText(args.summary, NAME_MAX)) return failure(SAY.summary);
  return onRoom(args, ctx, 'change', { partial: args.changes, size, summary: args.summary, done: args.done === true }, false);
}

// The pictures asked for, in order and each once, or null when they are not pictures.
function picturesAsked(args) {
  if (args.kinds !== undefined) {
    if (!Array.isArray(args.kinds) || args.kinds.length === 0 || !args.kinds.every((k) => PICTURE_KINDS.includes(k))) return null;
    return [...new Set(args.kinds)];
  }
  const kind = args.kind ?? DEFAULT_PICTURE;
  return PICTURE_KINDS.includes(kind) ? [kind] : null;
}

async function getPicture(args, ctx) {
  const { room, problem } = roomFrom(args.room);
  if (problem) return failure(problem);
  const kinds = picturesAsked(args);
  if (!kinds) return failure(args.kinds !== undefined ? SAY.kinds : SAY.kind);
  if (!(await roomAllowed(ctx, room))) return failure(SAY.busyRoom);
  // The real 3D view, from a browser that has the pot open (C95). Without
  // one, or without an answer in time, the room draws its own in its place.
  const browser = kinds.includes('pot') ? await browserPicture(ctx, room) : null;
  const drawn = kinds.filter((k) => k !== 'pot' || !browser);
  let answer = { pictures: [], marks: [] };
  if (drawn.length) {
    answer = await run(ctx, room, 'picture', { ...who(ctx, args), kinds: drawn });
    const error = errorOf(answer);
    if (error) return failure(error);
  }
  const fromRoom = new Map(answer.pictures.map((p) => [p.asked ?? p.kind, p]));
  const entries = [];
  const images = [];
  for (const asked of kinds) {
    if (asked === 'pot' && browser) {
      entries.push({ kind: 'pot', about: ABOUT.pot });
      images.push({ type: 'image', data: browser, mimeType: 'image/png' });
      continue;
    }
    const p = fromRoom.get(asked);
    const entry = { kind: p.kind, about: ABOUT[p.kind] };
    if (p.note) entry.note = p.note;
    entries.push(entry);
    if (p.image) images.push({ type: 'image', data: toBase64(await encodePng(p.image)), mimeType: 'image/png' });
  }
  const shared = {};
  if (entries.some((e) => RULED.has(e.kind))) shared.rulers = RULERS;
  if (answer.marks.length) shared.key = answer.marks.map(({ colour, severity, id, message }) => ({ colour, severity, check: id, message }));
  const out = args.kinds !== undefined ? { room, pictures: entries, ...shared } : { room, ...entries[0], ...shared };
  return result(out, images);
}

// A browser's picture of the pot as base64, else null. Only what starts as a PNG is passed on.
async function browserPicture(ctx, room) {
  if (typeof ctx.rooms.pot !== 'function') return null;
  let answer;
  try {
    answer = await ctx.rooms.pot(room);
  } catch {
    throw new Resting();
  }
  const png = answer?.png;
  return typeof png === 'string' && png.startsWith(PNG_BASE64_HEAD) ? png : null;
}

const CALLS = {
  get_guide: async (args, ctx) => result(buildGuide({ presets: ctx.presets, layerPatterns: ctx.library.layerPatterns })),
  start_design: startDesign,
  join_design: joinDesign,
  get_design: (args, ctx) => onRoom(args, ctx, 'get', {}, true),
  change_design: changeDesign,
  get_picture: getPicture,
  undo_my_work: (args, ctx) => onRoom(args, ctx, 'undo', {}, false),
};

/**
 * One tools/call. Answer keys are camelCase; arguments are snake_case.
 * @param {string} name @param {object} args @param {ToolContext} ctx
 * @returns {Promise<{ content: object[], structuredContent: object, isError?: true }>}
 * @throws {TypeError} for a name that is not one of TOOL_NAMES
 */
export async function callTool(name, args, ctx) {
  if (!Object.hasOwn(CALLS, name)) throw new TypeError('unknown tool');
  const given = isObject(args) ? args : {};
  try {
    return await CALLS[name](given, ctx);
  } catch (error) {
    if (error instanceof Resting) return failure(SAY.resting);
    throw error;
  }
}
