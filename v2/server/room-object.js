// One pot's room as a SQLite-backed Durable Object. The rules are all in
// room.js and sockets.js; this file only loads the state, runs one op, stores
// what comes back and passes the events on to the browsers that have the pot
// open. Between reading and writing it awaits nothing but its own storage, so
// the input gate keeps every op whole: no other call can slip in between.
//
// The browsers' sockets use the WebSocket Hibernation API, so a room with
// quiet sockets costs nothing: the object sleeps, and what it holds in memory
// (the state, the buckets, the alarm's time) is read again when it wakes. A
// socket's hand is its attachment, which outlives the sleep. Checked against
// Cloudflare's docs on 2026-11-28 (acceptWebSocket, getWebSockets,
// serializeAttachment, webSocketMessage, webSocketClose, webSocketError,
// getAlarm, setAlarm): with the compatibility date of wrangler.jsonc the
// runtime completes a close handshake by itself, and setAlarm replaces the
// alarm that is set. setWebSocketAutoResponse (read 2026-11-28) answers a
// matching text for every socket of the object without waking it; both texts
// may be 2,048 characters at most.

import { DurableObject } from 'cloudflare:workers';
import layerPatterns from '../library/layer-patterns.json';
import { expired, MAX_STATE_CHARS, nextAlarm, runOp, tick } from './room.js';
import {
  createBucket, forSocket, MAX_SOCKETS, mayStart, PICTURE_WAIT_MS, readMessage, SOCKET_MESSAGES_PER_MINUTE, undone, versionsMatch, welcome,
} from './sockets.js';

/** The engine's library, built as main.js and the tests build it. */
export const library = { layerPatterns: layerPatterns.patterns };

const KEY = 'room';
// A browser's ping (store/room-client.js) and its answer: how a browser tells
// a line that is open from one that still carries something.
const PING = 'ping';
const PONG = 'pong';
const PERSON = Object.freeze({ kind: 'person' });
const MINUTE_MS = 60_000;
// Close codes: 1008 for a browser that may not stay, 1013 for a room that is full.
const POLICY = 1008;
const TRY_LATER = 1013;
// room.js keeps a room under STATE_BUDGET_CHARS; MAX_STATE_CHARS (why 3 MiB:
// room.js) is the last net, so one oversized write cannot break a room.

class TooBig extends Error {}

function send(ws, message) {
  try {
    ws.send(JSON.stringify(message));
  } catch {
    // A socket that is closing takes no more; its close handler tidies up.
  }
}

// Whether the Worker let this socket start a room (C107): its mark, kept from the accept until the hello.
function mayStartOf(ws) {
  try {
    return ws.deserializeAttachment()?.mayStart === true;
  } catch {
    return false;
  }
}

function handOf(ws) {
  try {
    const hand = ws.deserializeAttachment()?.hand;
    return typeof hand === 'string' ? hand : null;
  } catch {
    return null;
  }
}

export class Room extends DurableObject {
  // undefined until the first load; null while there is no room.
  #state = undefined;
  // undefined until it is read; null while no alarm is set.
  #alarmAt = undefined;
  // Per socket, in memory only: a room that slept starts every bucket full again.
  #buckets = new WeakMap();
  // The pot calls waiting for a browser's picture, by the id each asked with.
  #pictures = new Map();

  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  async #load() {
    if (this.#state === undefined) this.#state = (await this.ctx.storage.get(KEY)) ?? null;
    return this.#state;
  }

  // The sockets that said hello, each with its hand.
  #browsers() {
    const out = [];
    for (const ws of this.ctx.getWebSockets()) {
      const hand = handOf(ws);
      if (hand) out.push({ ws, hand });
    }
    return out;
  }

  #broadcast(events) {
    if (!events.length) return;
    for (const { ws, hand } of this.#browsers()) {
      for (const event of events) send(ws, forSocket(event, hand));
    }
  }

  // The alarm is moved only when it would come too late: an earlier one runs
  // alarm(), which finds nothing to do yet and sets the right time. So a drag
  // that changes the room four times a second writes the alarm once.
  async #arm(state) {
    const want = nextAlarm(state);
    if (this.#alarmAt === undefined) this.#alarmAt = await this.ctx.storage.getAlarm();
    if (this.#alarmAt === null || this.#alarmAt > want) {
      await this.ctx.storage.setAlarm(want);
      this.#alarmAt = want;
    }
  }

  async #store(state) {
    if (JSON.stringify(state).length > MAX_STATE_CHARS) throw new TooBig();
    await this.ctx.storage.put(KEY, state);
    // Only once it is stored, so a failed write leaves memory as storage is.
    this.#state = state;
    await this.#arm(state);
  }

  // One op: load, run, store, then tell the browsers. An op that throws leaves the room as it was.
  async #apply(op, args) {
    const current = await this.#load();
    const { state, answer, events } = runOp(current, op, args, { now: Date.now(), library, browsers: this.#browsers().length });
    if (state && state !== current) {
      try {
        await this.#store(state);
      } catch (error) {
        if (!(error instanceof TooBig)) throw error;
        console.error(`Vasecreator room: the ${op} result is too big to store`);
        return { error: 'too-big' };
      }
    }
    this.#broadcast(events);
    return answer;
  }

  /**
   * Runs one op on this room and returns its answer: the AI's path. An op
   * that throws rejects the call and leaves the room as it was; so does a
   * state too big to store, which answers { error: 'too-big' } instead.
   * @param {string} op @param {object} args @returns {Promise<object>}
   */
  async run(op, args) {
    return this.#apply(op, args);
  }

  /**
   * The pot's 3D picture from a browser that has it open (C95): every browser
   * is asked, and the first PNG that comes back within PICTURE_WAIT_MS is it.
   * @returns {Promise<{ png: string } | null>} null without a browser, or without an answer in time
   */
  async pot() {
    const browsers = this.#browsers();
    if (!browsers.length) return null;
    const id = crypto.randomUUID();
    return new Promise((resolve) => {
      const done = (answer) => {
        clearTimeout(timer);
        this.#pictures.delete(id);
        resolve(answer);
      };
      const timer = setTimeout(() => done(null), PICTURE_WAIT_MS);
      this.#pictures.set(id, (png) => done({ png }));
      for (const { ws } of browsers) send(ws, { t: 'picture?', id });
    });
  }

  /** A browser's socket. The Worker has checked the path and the origin. */
  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response(null, { status: 426, headers: { Upgrade: 'websocket' } });
    const full = this.ctx.getWebSockets().length >= MAX_SOCKETS;
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    // The mark outlives a sleep between the accept and the hello; the hello replaces it with the hand.
    server.serializeAttachment({ mayStart: mayStart(request.headers) });
    if (full) {
      send(server, { t: 'full' });
      server.close(TRY_LATER, 'full');
    }
    // Every answer keeps search engines out, the socket's opening too (final review M10).
    return new Response(null, { status: 101, webSocket: client, headers: { 'X-Robots-Tag': 'noindex' } });
  }

  async webSocketMessage(ws, text) {
    let bucket = this.#buckets.get(ws);
    if (!bucket) this.#buckets.set(ws, (bucket = createBucket(SOCKET_MESSAGES_PER_MINUTE, MINUTE_MS)));
    if (!bucket.take(Date.now())) return send(ws, { t: 'slow' });
    // What is no message is nothing: no answer, no log, and the room as it was.
    const message = readMessage(text);
    if (!message) return undefined;
    try {
      if (message.t === 'hello') return await this.#hello(ws, message);
      const hand = handOf(ws);
      if (!hand) return undefined;
      const who = { hand, by: PERSON };
      if (message.t === 'picture') return this.#pictures.get(message.id)?.(message.png);
      if (message.t === 'set') {
        const answer = await this.#apply('set', { ...who, fields: message.fields, label: message.label, done: message.done });
        if (answer.error === 'no-room') return this.#gone(ws);
        if (answer.error) return send(ws, { t: 'resting' });
        // A change comes back to its sender as the `change` event; only one that changed nothing needs an answer.
        return answer.same ? send(ws, { t: 'same', seq: answer.seq }) : undefined;
      }
      if (message.t === 'undo') {
        const answer = await this.#apply('undoStep', { ...who, step: message.step, parts: message.parts });
        if (answer.error === 'no-room') return this.#gone(ws);
        return send(ws, answer.error === 'too-big' ? { t: 'resting' } : undone(message.step, answer));
      }
      const answer = await this.#apply('join', who);
      return answer.error ? this.#gone(ws) : send(ws, welcome(answer));
    } catch (error) {
      // The allowance used up, or storage out of reach: the room stays as it was.
      console.error(`Vasecreator room: a socket message failed (${error instanceof Error ? error.name : typeof error})`);
      return send(ws, { t: 'resting' });
    }
  }

  #gone(ws) {
    send(ws, { t: 'gone' });
    ws.close(POLICY, 'gone');
  }

  async #hello(ws, message) {
    if (!versionsMatch(message)) {
      send(ws, { t: 'reload' });
      return ws.close(POLICY, 'reload');
    }
    const who = { hand: message.hand, by: PERSON };
    const state = await this.#load();
    if (!state || expired(state, Date.now())) {
      if (!message.design) return this.#gone(ws);
      // Only a socket the Worker counted as a new pot starts one (C107).
      if (!mayStartOf(ws)) return send(ws, { t: 'resting' });
      const started = await this.#apply('start', { ...who, json: message.design, label: 'Started in the app' });
      if (started.error && started.error !== 'exists') return send(ws, { t: 'resting' });
    }
    const answer = await this.#apply('join', { ...who, seen: message.seen });
    if (answer.error) return this.#gone(ws);
    // The hand and nothing else: a room holds nothing about a person.
    ws.serializeAttachment({ hand: message.hand });
    return send(ws, welcome(answer));
  }

  // A browser that left mid-drag: its open step closes, so the others see it as a step.
  async #left(ws) {
    const hand = handOf(ws);
    if (!hand) return;
    try {
      await this.#apply('set', { hand, by: PERSON, fields: [], label: '', done: true });
    } catch {
      // The tick closes it ten seconds on.
    }
  }

  async webSocketClose(ws, code, reason) {
    try {
      ws.close(code, reason);
    } catch {
      // The runtime has already answered the close.
    }
    await this.#left(ws);
  }

  async webSocketError(ws) {
    await this.#left(ws);
  }

  /** Closes a burst that went quiet (C49); thirty days after the last change the room goes, all of it (C53). */
  async alarm() {
    this.#alarmAt = null;
    const state = await this.#load();
    const now = Date.now();
    if (!state || expired(state, now)) {
      for (const ws of this.ctx.getWebSockets()) this.#gone(ws);
      await this.ctx.storage.deleteAll();
      this.#state = null;
      return;
    }
    const out = tick(state, now);
    if (out.state !== state) {
      await this.ctx.storage.put(KEY, out.state);
      this.#state = out.state;
    }
    await this.#arm(this.#state);
    this.#broadcast(out.events);
  }
}
