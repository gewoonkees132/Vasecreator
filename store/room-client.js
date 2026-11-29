// The socket around store/room-sync.js (co-design slice 3, C85): one WebSocket
// to the pot's room, opened again when it drops. It decides nothing about the
// pot; every message goes to the sync as it comes. The app works without it:
// a socket that never opens only means co-design is not there.

/** How long to wait before each new try; the last one repeats. */
export const RECONNECT_MS = Object.freeze([1000, 2000, 5000, 10_000, 30_000]);

/**
 * While the line is open the room is pinged this often. A beat that finds the ping before it
 * unanswered, with nothing else heard either, takes the line for dead: a phone that lost its
 * signal can keep a socket "open" for minutes.
 */
export const PING_MS = 25_000;

// After these the room has nothing more to say to this page, so it is not tried again.
const ENDED = ['reload', 'gone', 'full'];

/**
 * The room's address beside the app's own: `room/<room id>` as a socket.
 * With `start`, it asks to start the room: the Worker counts that against the
 * limit on new pots, and the room starts only for a socket it marked (C107).
 * @param {string} base  the page's address @param {string} room
 * @param {{ start?: boolean }} [options]
 * @returns {string} ws:// or wss://
 */
export function roomUrl(base, room, { start = false } = {}) {
  const url = new URL(`room/${room}`, base);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.search = start ? '?start=1' : '';
  url.hash = '';
  return url.href;
}

/**
 * @param {object} options
 * @param {string | ((options: { start: boolean }) => string)} options.url  from roomUrl; as a function,
 *   it is asked for each try whether that try starts the room: while the hello carries the pot
 * @param {ReturnType<import('./room-sync.js').createRoomSync>} options.sync
 * @param {() => { hand: string, design?: object }} options.hello
 *   who this page is, and the pot when it starts the room; the pot is sent until the room has welcomed the page once
 * @param {typeof WebSocket} [options.WebSocketImpl]
 * @param {(fn: () => void, ms: number) => unknown} [options.setTimer]
 * @returns {{ state: 'connecting' | 'open' | 'offline', send(message: object): void, close(): void, on(fn: () => void): () => void }}
 */
export function connectRoom({ url, sync, hello, WebSocketImpl = WebSocket, setTimer = setTimeout }) {
  let state = 'connecting';
  let socket = null;
  let tries = 0;
  let closed = false;
  // A ping went out and nothing has come back since.
  let unheard = false;
  const listeners = new Set();

  function setState(next) {
    if (state === next) return;
    state = next;
    for (const fn of [...listeners]) fn();
  }

  // A welcome means the line works: the next drop starts the waits over.
  const stopListening = sync.on((event) => {
    if (event.t === 'status' && sync.status === 'live') tries = 0;
  });

  // The room answers a ping by itself, without waking (server/room-object.js). Anything heard
  // counts: a timer a hidden tab runs late only makes the beats longer.
  function beat(ws) {
    if (ws !== socket || closed) return;
    if (unheard) {
      try {
        ws.close();
      } catch {
        // Already closed.
      }
      // A dead line's own close may be minutes away: do not wait for it.
      return dropped(ws);
    }
    unheard = true;
    try {
      ws.send('ping');
    } catch {
      // A socket that is closing takes no more; the close brings a new one.
    }
    setTimer(() => beat(ws), PING_MS);
  }

  function open() {
    if (closed) return;
    setState('connecting');
    let ws;
    try {
      ws = new WebSocketImpl(typeof url === 'function' ? url({ start: !sync.joined && Boolean(hello().design) }) : url);
    } catch {
      return dropped(null);
    }
    socket = ws;
    ws.addEventListener('open', () => {
      if (ws !== socket) return;
      setState('open');
      unheard = false;
      setTimer(() => beat(ws), PING_MS);
      const { hand, design } = hello();
      api.send(sync.hello(sync.joined ? { hand, seen: sync.seq } : { hand, design }));
    });
    ws.addEventListener('message', (event) => {
      if (ws !== socket) return;
      unheard = false;
      if (typeof event.data !== 'string' || event.data === 'pong') return;
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      sync.receive(message);
    });
    // An error is followed by a close; the close is what counts.
    ws.addEventListener('close', () => dropped(ws));
  }

  function dropped(ws) {
    if (ws !== socket && ws !== null) return;
    socket = null;
    setState('offline');
    if (closed || ENDED.includes(sync.status)) return;
    const wait = RECONNECT_MS[Math.min(tries, RECONNECT_MS.length - 1)];
    tries += 1;
    setTimer(open, wait);
  }

  const api = {
    get state() { return state; },

    /** One message to the room; lost when the socket is not open, as any message may be. */
    send(message) {
      if (!socket || state !== 'open') return;
      try {
        socket.send(JSON.stringify(message));
      } catch {
        // A socket that is closing takes no more; the close brings a new one.
      }
    },

    /** Closes the socket for good. */
    close() {
      closed = true;
      stopListening();
      const ws = socket;
      socket = null;
      try {
        ws?.close();
      } catch {
        // Already closed.
      }
      setState('offline');
    },

    /** @param {() => void} fn called when `state` changes @returns {() => void} unsubscribe */
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };

  open();
  return api;
}
