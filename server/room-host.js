// One pot's room as the Durable Object runs it, without Cloudflare's own
// classes (final review M9): room-object.js is the DurableObject that hands
// every call over to this host, and test/room-object.test.js drives it with a
// fake ctx. The rules are all in room.js and sockets.js; this only loads the
// state, runs one op, stores what comes back and passes the events on to the
// browsers that have the pot open. Between reading and writing it awaits
// nothing but its own storage, so the input gate keeps every op whole: no
// other call can slip in between.
//
// The browsers' sockets use the WebSocket Hibernation API, so a room with
// quiet sockets costs nothing: the object sleeps, and what it holds in memory
// (the state, the buckets, the alarm's time) is read again when it wakes. A
// socket's hand is its attachment, which outlives the sleep. Checked against
// Cloudflare's docs on 2026-11-28 (acceptWebSocket, getWebSockets,
// serializeAttachment, webSocketMessage, webSocketClose, webSocketError,
// getAlarm, setAlarm): with the compatibility date of wrangler.jsonc the
// runtime completes a close handshake by itself, and setAlarm replaces the
// alarm that is set.

import { expired, MAX_STATE_CHARS, nextAlarm, runOp, tick } from './room.js';
import {
  createBucket, forSocket, MAX_SOCKETS, mayStart, PICTURE_WAIT_MS, readMessage, SOCKET_MESSAGES_PER_MINUTE, undone, versionsMatch, welcome,
} from './sockets.js';

const KEY = 'room';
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

/**
 * @param {object} ctx  the Durable Object's state: storage, getWebSockets, acceptWebSocket
 * @param {object} env
 * @param {{ library: object, now?: () => number, pair: () => [object, object], upgrade: (client: object) => Response,
 *   maxStateChars?: number }} deps  the engine's library; pair makes a WebSocketPair's two ends; upgrade the 101 answer
 */
export function createRoomHost(ctx, env, { library, now = Date.now, pair, upgrade, maxStateChars = MAX_STATE_CHARS }) {
  // undefined until the first load; null while there is no room.
  let state;
  // undefined until it is read; null while no alarm is set.
  let alarmAt;
  // Per socket, in memory only: a room that slept starts every bucket full again.
  const buckets = new WeakMap();
  // The pot calls waiting for a browser's picture, by the id each asked with.
  const pictures = new Map();

  async function load() {
    if (state === undefined) state = (await ctx.storage.get(KEY)) ?? null;
    return state;
  }

  // The sockets that said hello, each with its hand.
  function browsers() {
    const out = [];
    for (const ws of ctx.getWebSockets()) {
      const hand = handOf(ws);
      if (hand) out.push({ ws, hand });
    }
    return out;
  }

  function broadcast(events) {
    if (!events.length) return;
    for (const { ws, hand } of browsers()) {
      for (const event of events) send(ws, forSocket(event, hand));
    }
  }

  // The alarm is moved only when it would come too late: an earlier one runs
  // alarm(), which finds nothing to do yet and sets the right time. So a drag
  // that changes the room four times a second writes the alarm once.
  async function arm(next) {
    const want = nextAlarm(next);
    if (alarmAt === undefined) alarmAt = await ctx.storage.getAlarm();
    if (alarmAt === null || alarmAt > want) {
      await ctx.storage.setAlarm(want);
      alarmAt = want;
    }
  }

  async function store(next) {
    if (JSON.stringify(next).length > maxStateChars) throw new TooBig();
    await ctx.storage.put(KEY, next);
    // Only once it is stored, so a failed write leaves memory as storage is.
    state = next;
    await arm(next);
  }

  // One op: load, run, store, then tell the browsers. An op that throws leaves the room as it was.
  async function apply(op, args) {
    const current = await load();
    const out = runOp(current, op, args, { now: now(), library, browsers: browsers().length });
    if (out.state && out.state !== current) {
      try {
        await store(out.state);
      } catch (error) {
        if (!(error instanceof TooBig)) throw error;
        console.error(`Vasecreator room: the ${op} result is too big to store`);
        return { error: 'too-big' };
      }
    }
    broadcast(out.events);
    return out.answer;
  }

  function gone(ws) {
    send(ws, { t: 'gone' });
    ws.close(POLICY, 'gone');
  }

  async function hello(ws, message) {
    if (!versionsMatch(message)) {
      send(ws, { t: 'reload' });
      return ws.close(POLICY, 'reload');
    }
    const who = { hand: message.hand, by: PERSON };
    const current = await load();
    if (!current || expired(current, now())) {
      if (!message.design) return gone(ws);
      // Only a socket the Worker counted as a new pot starts one (C107).
      if (!mayStartOf(ws)) return send(ws, { t: 'resting' });
      const started = await apply('start', { ...who, json: message.design, label: 'Started in the app' });
      if (started.error && started.error !== 'exists') return send(ws, { t: 'resting' });
    }
    const answer = await apply('join', { ...who, seen: message.seen });
    if (answer.error) return gone(ws);
    // The hand and nothing else: a room holds nothing about a person.
    ws.serializeAttachment({ hand: message.hand });
    return send(ws, welcome(answer));
  }

  // A browser that left mid-drag: its open step closes, so the others see it as a step.
  async function left(ws) {
    const hand = handOf(ws);
    if (!hand) return;
    try {
      await apply('set', { hand, by: PERSON, fields: [], label: '', done: true });
    } catch {
      // The tick closes it ten seconds on.
    }
  }

  return {
    /**
     * Runs one op on this room and returns its answer: the AI's path. An op
     * that throws rejects the call and leaves the room as it was; so does a
     * state too big to store, which answers { error: 'too-big' } instead.
     * @param {string} op @param {object} args @returns {Promise<object>}
     */
    run: (op, args) => apply(op, args),

    /**
     * The pot's 3D picture from a browser that has it open (C95): every browser
     * is asked, and the first PNG that comes back within PICTURE_WAIT_MS is it.
     * A browser without one (a hidden tab) says so; once every browser asked has
     * said so, the wait ends there (final review M8).
     * @returns {Promise<{ png: string } | null>} null without a browser, or without an answer in time
     */
    async pot() {
      const asked = browsers();
      if (!asked.length) return null;
      const id = crypto.randomUUID();
      return new Promise((resolve) => {
        const done = (answer) => {
          clearTimeout(timer);
          pictures.delete(id);
          resolve(answer);
        };
        const timer = setTimeout(() => done(null), PICTURE_WAIT_MS);
        let noes = 0;
        pictures.set(id, (png) => {
          if (png) return done({ png });
          noes += 1;
          if (noes >= asked.length) done(null);
          return undefined;
        });
        for (const { ws } of asked) send(ws, { t: 'picture?', id });
      });
    },

    /** A browser's socket. The Worker has checked the path and the origin. */
    async fetch(request) {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response(null, { status: 426, headers: { Upgrade: 'websocket' } });
      const full = ctx.getWebSockets().length >= MAX_SOCKETS;
      const [client, server] = pair();
      ctx.acceptWebSocket(server);
      // The mark outlives a sleep between the accept and the hello; the hello replaces it with the hand.
      server.serializeAttachment({ mayStart: mayStart(request.headers) });
      if (full) {
        send(server, { t: 'full' });
        server.close(TRY_LATER, 'full');
      }
      return upgrade(client);
    },

    async webSocketMessage(ws, text) {
      let bucket = buckets.get(ws);
      if (!bucket) buckets.set(ws, (bucket = createBucket(SOCKET_MESSAGES_PER_MINUTE, MINUTE_MS)));
      if (!bucket.take(now())) return send(ws, { t: 'slow' });
      // What is no message is nothing: no answer, no log, and the room as it was.
      const message = readMessage(text);
      if (!message) return undefined;
      try {
        if (message.t === 'hello') return await hello(ws, message);
        const hand = handOf(ws);
        if (!hand) return undefined;
        const who = { hand, by: PERSON };
        if (message.t === 'picture') return pictures.get(message.id)?.(message.png);
        if (message.t === 'set') {
          const answer = await apply('set', { ...who, fields: message.fields, label: message.label, done: message.done });
          if (answer.error === 'no-room') return gone(ws);
          if (answer.error) return send(ws, { t: 'resting' });
          // A change comes back to its sender as the `change` event; only one that changed nothing needs an answer.
          return answer.same ? send(ws, { t: 'same', seq: answer.seq }) : undefined;
        }
        if (message.t === 'undo') {
          const answer = await apply('undoStep', { ...who, step: message.step, parts: message.parts });
          if (answer.error === 'no-room') return gone(ws);
          return send(ws, answer.error === 'too-big' ? { t: 'resting' } : undone(message.step, answer));
        }
        const answer = await apply('join', who);
        return answer.error ? gone(ws) : send(ws, welcome(answer));
      } catch (error) {
        // The allowance used up, or storage out of reach: the room stays as it was.
        console.error(`Vasecreator room: a socket message failed (${error instanceof Error ? error.name : typeof error})`);
        return send(ws, { t: 'resting' });
      }
    },

    async webSocketClose(ws, code, reason) {
      try {
        ws.close(code, reason);
      } catch {
        // The runtime has already answered the close.
      }
      await left(ws);
    },

    async webSocketError(ws) {
      await left(ws);
    },

    /** Closes a burst that went quiet (C49); thirty days after the last change the room goes, all of it (C53). */
    async alarm() {
      alarmAt = null;
      const current = await load();
      const at = now();
      if (!current || expired(current, at)) {
        for (const ws of ctx.getWebSockets()) gone(ws);
        await ctx.storage.deleteAll();
        state = null;
        return;
      }
      const out = tick(current, at);
      if (out.state !== current) {
        await ctx.storage.put(KEY, out.state);
        state = out.state;
      }
      await arm(state);
      broadcast(out.events);
    },
  };
}
