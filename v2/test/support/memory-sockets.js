// One room and its browsers in memory, for the tests of the app's side of a
// room (store/room-sync.js). It does what server/room-object.js does with a
// socket's message, with the same pure pieces: readMessage, runOp, forSocket,
// welcome, undone and tick. Nothing is delivered until deliver() says so, so a
// test decides the order two hands' messages arrive in. Every message crosses
// as JSON, as it would a socket.

import { normaliseDesign } from '../../core/design.js';
import { runOp, tick } from '../../server/room.js';
import { forSocket, readMessage, undone, versionsMatch, welcome } from '../../server/sockets.js';
import { createStore } from '../../store/store.js';
import { createRoomSync } from '../../store/room-sync.js';

const PERSON = { kind: 'person' };
const AI = { hand: 'ai:claude', by: { kind: 'ai', name: 'Claude' } };

/**
 * @param {{ library: object, start?: number }} options
 */
export function memorySockets({ library, start = 1_000_000 }) {
  let state = null;
  let clock = start;
  let nextHand = 0;
  const browsers = [];
  const queue = [];
  const timers = [];

  const online = () => browsers.filter((b) => b.online && b.joined);

  function broadcast(events) {
    for (const b of online()) for (const event of events) queue.push({ to: b, message: forSocket(event, b.hand) });
  }

  function apply(op, args) {
    const out = runOp(state, op, args, { now: clock, library, browsers: online().length });
    if (out.state) state = out.state;
    broadcast(out.events);
    return out.answer;
  }

  const reply = (b, message) => queue.push({ to: b, message });

  // server/room-object.js webSocketMessage, without the storage.
  function onMessage(b, text) {
    const message = readMessage(text);
    if (!message) return;
    if (message.t === 'hello') {
      if (!versionsMatch(message)) return reply(b, { t: 'reload' });
      const who = { hand: message.hand, by: PERSON };
      if (!state) {
        if (!message.design) return reply(b, { t: 'gone' });
        apply('start', { ...who, json: message.design, label: 'Started in the app' });
      }
      const answer = apply('join', { ...who, seen: message.seen });
      b.joined = true;
      return reply(b, welcome(answer));
    }
    if (!b.joined) return;
    const who = { hand: b.hand, by: PERSON };
    if (message.t === 'picture') return void b.pictures.push(message);
    if (message.t === 'set') {
      const answer = apply('set', { ...who, fields: message.fields, label: message.label, done: message.done });
      if (answer.same) reply(b, { t: 'same', seq: answer.seq });
      return;
    }
    if (message.t === 'undo') return reply(b, undone(message.step, apply('undoStep', { ...who, step: message.step, parts: message.parts })));
    reply(b, welcome(apply('join', who)));
  }

  function setTimer(fn, ms) {
    const timer = { fn, at: clock + ms };
    timers.push(timer);
    return timer;
  }

  function runTimers() {
    for (const timer of timers.filter((t) => t.at <= clock)) {
      timers.splice(timers.indexOf(timer), 1);
      timer.fn();
    }
  }

  const room = {
    get state() { return state; },
    get design() { return state?.design; },
    get now() { return clock; },
    browsers,

    /**
     * A browser with its own store (no db). `design` is what it has open.
     * @param {{ design: object, hooks?: object, drop?: (message: object) => boolean }} options
     */
    browser({ design, hooks = {} }) {
      nextHand += 1;
      const b = {
        hand: `b:${String(nextHand).padStart(22, 'A')}`, online: false, joined: false, pictures: [], sent: [], events: [],
        store: createStore({ design: normaliseDesign(design), label: 'Start' }),
      };
      // What this browser puts on its socket. Offline, it is lost.
      b.send = (message) => {
        b.sent.push(message);
        if (b.online) queue.push({ to: 'room', from: b, text: JSON.stringify(message) });
      };
      b.sync = createRoomSync({
        store: b.store,
        send: b.send,
        now: () => clock,
        setTimer,
        ...hooks,
      });
      b.sync.on((event) => b.events.push(event));
      // Opens the socket: the hello goes out, with the pot when this browser starts the room.
      b.connect = ({ starts = false } = {}) => {
        b.online = true;
        b.joined = false;
        b.send(b.sync.hello({ hand: b.hand, ...(starts ? { design: b.store.state.design } : {}), ...(b.sync.joined ? { seen: b.sync.seq } : {}) }));
      };
      // The connection drops: nothing gets through either way until connect().
      b.disconnect = () => {
        b.online = false;
        b.joined = false;
      };
      browsers.push(b);
      return b;
    },

    /** Delivers every message waiting, and those they cause, in order. Returns how many. */
    deliver() {
      let count = 0;
      runTimers();
      while (queue.length) {
        const item = queue.shift();
        if (item.to === 'room') {
          if (item.from.online) onMessage(item.from, item.text);
        } else if (item.to.online) item.to.sync.receive(JSON.parse(JSON.stringify(item.message)));
        count += 1;
        runTimers();
      }
      return count;
    },

    /** Delivers only what is on its way to the room; the room's answers stay on their way. */
    deliverToRoom() {
      for (const item of queue.splice(0).filter((x) => x.to === 'room' || (queue.push(x), false))) {
        if (item.from.online) onMessage(item.from, item.text);
      }
    },

    /** Loses every message that is on its way. */
    lose() {
      queue.length = 0;
    },

    /** An AI's op on the room, as a tool call makes it. */
    ai(op, args = {}) {
      return apply(op, { ...AI, ...args });
    },

    /** Time passes: timers run, and the room's alarm closes what went quiet. */
    pass(ms) {
      clock += ms;
      runTimers();
      if (state) {
        const out = tick(state, clock);
        state = out.state;
        broadcast(out.events);
      }
    },
  };
  return room;
}
