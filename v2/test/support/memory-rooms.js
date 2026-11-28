// Rooms in a Map, for the tools' tests. It does what the Durable Object does:
// load the state, run the op, store what comes back. An op that throws stores
// nothing, so the room stays as it was; a room that does not exist stays that
// way until `start` makes it. The arguments and the answer are cloned as an
// RPC call would clone them, so what a clone cannot take fails here too.

import { runOp } from '../../server/room.js';

/**
 * @param {{ library: object, now?: () => number, browsers?: () => number }} options
 * @returns {{ run: (roomId: string, op: string, args: object) => Promise<object>, states: Map<string, object>,
 *   events: object[], pot: (roomId: string) => Promise<{ png: string } | null> }}
 *   `events` holds every event of every op in order, each with its `room`; `pot` answers null until a test sets it
 */
export function memoryRooms({ library, now = () => Date.now(), browsers = () => 0 }) {
  const states = new Map();
  const events = [];
  async function run(roomId, op, args) {
    const out = runOp(states.get(roomId) ?? null, op, structuredClone(args), { now: now(), library, browsers: browsers() });
    if (out.state) states.set(roomId, out.state);
    for (const event of out.events) events.push({ room: roomId, ...structuredClone(event) });
    return structuredClone(out.answer);
  }
  return { run, states, events, pot: async () => null };
}
