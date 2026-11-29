// One pot's room as a SQLite-backed Durable Object. Everything it does is in
// room-host.js, which test/room-object.test.js drives without Cloudflare
// (final review M9); this class only hands over to it, and gives it what only
// the runtime has: the socket pair, the 101 answer and the auto-response.
//
// setWebSocketAutoResponse (read 2026-11-28) answers a matching text for every
// socket of the object without waking it; both texts may be 2,048 characters at most.

import { DurableObject } from 'cloudflare:workers';
import layerPatterns from '../library/layer-patterns.json';
import { createRoomHost } from './room-host.js';

/** The engine's library, built as main.js and the tests build it. */
export const library = { layerPatterns: layerPatterns.patterns };

// A browser's ping (store/room-client.js) and its answer: how a browser tells
// a line that is open from one that still carries something.
const PING = 'ping';
const PONG = 'pong';

export class Room extends DurableObject {
  #host;

  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    this.#host = createRoomHost(ctx, env, {
      library,
      pair: () => Object.values(new WebSocketPair()),
      // Every answer keeps search engines out, the socket's opening too (final review M10).
      upgrade: (client) => new Response(null, { status: 101, webSocket: client, headers: { 'X-Robots-Tag': 'noindex' } }),
    });
  }

  /** The AI's path: one op on this room (room-host.js). */
  async run(op, args) {
    return this.#host.run(op, args);
  }

  /** The pot's 3D picture from a browser that has it open (C95), or null. */
  async pot() {
    return this.#host.pot();
  }

  async fetch(request) {
    return this.#host.fetch(request);
  }

  async webSocketMessage(ws, text) {
    return this.#host.webSocketMessage(ws, text);
  }

  async webSocketClose(ws, code, reason) {
    return this.#host.webSocketClose(ws, code, reason);
  }

  async webSocketError(ws) {
    return this.#host.webSocketError(ws);
  }

  async alarm() {
    return this.#host.alarm();
  }
}
