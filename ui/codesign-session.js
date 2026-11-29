// The co-design session (slice 3): what the Co-design card, the notice and
// main.js see of a room. It starts a room for the pot that is open, joins the
// room of a link, comes back to it after a reload, and leaves it. The
// conversation's rules are in store/room-sync.js and the socket in
// store/room-client.js; this file only decides when there is one.
//
// No DOM: main.js hands it the store, how to open a design, where to say a
// sentence, the page's address and the tab's storage, so it is tested in Node.
// The app works exactly as before without it, and without a server (anti-goal):
// a socket that does not open ends in "not available" and nothing else changes.

import { readLinkHash } from '../core/link.js';
import { fieldsBetween } from '../core/wire.js';
import { connectRoom, roomUrl } from '../store/room-client.js';
import { hashText } from '../core/raster.js';
import { createRoomSync } from '../store/room-sync.js';
import { WORDS, usesImage } from './codesign-words.js';

/** Where the tab keeps the room it is in, so a reload stays in co-design (C88). */
export const ROOM_KEY = 'vc2.room';
/** Where the tab keeps its hand: a random id, nothing about the person (C87). */
export const HAND_KEY = 'vc2.hand';
/**
 * Set while a page of this tab holds the hand. "Duplicate tab" copies a tab's storage, and two
 * live tabs with one hand would each take the other's changes for its own: a copy finds this
 * set by a page that is still there, and makes itself a new hand.
 */
export const HELD_KEY = 'vc2.hand.held';
/** A room that has not welcomed the page by now is not available. */
export const CONNECT_WAIT_MS = 8000;

const HAND_RE = /^b:[A-Za-z0-9_-]{22}$/;

/** 22 characters of base64url from 16 random bytes, as a room id and a hand are made (C48). */
function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

const isRoom = (id) => typeof id === 'string' && readLinkHash(`with=${id}`)?.room === id;

/**
 * @typedef {'off' | 'connecting' | 'waiting' | 'joined' | 'lost' | 'unavailable' | 'resting' | 'reload' | 'gone' | 'full'} CodesignStatus
 * @typedef {{ room: string | null, link: string | null, status: CodesignStatus, working: boolean, whole: boolean, usesImage: boolean }} CodesignState
 */

/**
 * @param {object} options
 * @param {object} options.store
 * @param {(design: object, name: string, who: { by: object }) => void} options.openDesign  opens the room's pot as a step by `by`
 * @param {(text: string) => void} options.say  a sentence where the link note goes
 * @param {string} options.base  the app's own address, without a hash: links and the socket are beside it
 * @param {{ getItem(k: string): string | null, setItem(k: string, v: string): void, removeItem(k: string): void } | null} [options.storage]  the tab's
 * @param {() => Promise<string | null>} [options.picture]  the pot's 3D picture as base64 PNG
 * @param {typeof WebSocket} [options.WebSocketImpl]
 * @param {(fn: () => void, ms: number) => unknown} [options.setTimer]
 * @param {() => number} [options.now]
 */
export function createCodesign({
  store, openDesign, say, base, storage = null, picture = null,
  WebSocketImpl = globalThis.WebSocket, setTimer = setTimeout, now = () => Date.now(),
}) {
  let room = null;
  let link = null;
  let sync = null;
  let client = null;
  let kind = null;            // how this room was entered: 'start', 'join' or 'resume'
  let floor = null;           // the step undo stops at
  let ended = null;           // what to say while off: 'unavailable' or 'gone'
  let waiting = null;         // { room, promise, resolve } until the room welcomed the page, or did not
  let noticeWhole = false;    // the working note or the undo notice is up (C73)
  let linkWhole = false;      // a joined link, until the person's first change (C98)
  let holding = false;        // this page holds the tab's hand
  let cameBack = false;       // a reload whose first try found no server: the room is waited for
  const listeners = new Set();

  const keep = (key, value) => { try { storage?.setItem(key, value); } catch { /* storage off: a reload leaves co-design */ } };
  const read = (key) => { try { return storage?.getItem(key) ?? null; } catch { return null; } };
  const forget = (key) => { try { storage?.removeItem(key); } catch { /* storage off */ } };

  function emit(event) {
    for (const fn of [...listeners]) {
      try {
        fn(event);
      } catch (err) {
        console.error('[co-design] a listener failed', err);
      }
    }
  }
  const changed = () => emit({ t: 'state' });

  function statusNow() {
    if (!room) return ended ?? 'off';
    if (['reload', 'full', 'resting'].includes(sync.status)) return sync.status;
    if (!sync.joined) return cameBack ? 'lost' : 'connecting';
    if (client.state !== 'open' || sync.status !== 'live') return 'lost';
    return sync.ai ? 'joined' : 'waiting';
  }

  function handOf() {
    const have = read(HAND_KEY);
    const copied = !holding && read(HELD_KEY) !== null;
    holding = true;
    keep(HELD_KEY, '1');
    if (have && HAND_RE.test(have) && !copied) return have;
    const hand = `b:${randomId()}`;
    keep(HAND_KEY, hand);
    return hand;
  }

  const remember = () => keep(ROOM_KEY, JSON.stringify({ room, floor }));

  function setFloor(stepId) {
    floor = stepId;
    store.setFloor(stepId);
    remember();
  }

  // The room's first word: its pot. A pot this page started is the store's own; a link's pot is
  // opened as a step by whoever made the room's newest one (spec §7.7); after a reload the pot at
  // the pointer is usually the room's already, and then nothing is opened.
  function first(design, { by }) {
    if (kind === 'start') return;
    const same = fieldsBetween(store.state.design, design).length === 0;
    if (kind === 'resume' && same) {
      const known = floor && store.history().some((s) => s.id === floor);
      return setFloor(known ? floor : store.currentStep().id);
    }
    openDesign(design, String(design.meta?.name || 'Co-design'), { by });
    setFloor(store.currentStep().id);
    // After the open's own notification, so that one does not count as the person's first change.
    linkWhole = kind === 'join';
  }

  function settle(outcome) {
    const was = waiting;
    waiting = null;
    was?.resolve(outcome);
  }

  // Out of the room: the socket closed, undo's floor cleared, the link forgotten. The pot and its history stay.
  // A start or a join still waiting for its room is overtaken, and says so (final review M7).
  function leave(say = null) {
    if (waiting) settle({ superseded: true });
    const wasSync = sync;
    const wasClient = client;
    room = null;
    link = null;
    sync = null;
    client = null;
    kind = null;
    floor = null;
    noticeWhole = false;
    linkWhole = false;
    cameBack = false;
    ended = say;
    forget(ROOM_KEY);
    store.setRoomMark?.(null);
    wasClient?.close();
    wasSync?.stop();
  }

  function fail(outcome) {
    // Settled first, so leave() finds nothing waiting to call overtaken.
    settle(outcome);
    leave(outcome);
    changed();
  }

  function onSync(event) {
    if (!sync) return;
    if (event.t === 'status') {
      if (sync.status === 'gone') return fail('gone');
      if (sync.status === 'live') {
        cameBack = false;
        if (waiting) settle(kind === 'start' ? 'started' : 'joined');
      }
      return changed();
    }
    if (event.t === 'working') return changed();
    emit(event);
  }

  function onLine() {
    if (!sync) return;
    if (client?.state === 'offline' && !sync.joined) {
      // A line that drops before the room ever welcomed the page: there is no room to wait for.
      if (kind !== 'resume') return fail('unavailable');
      // But a reload's room was there a moment ago: a phone without signal comes back to it by
      // itself. The socket goes on trying; only the room saying it has ended ends it.
      cameBack = true;
    }
    changed();
  }

  function dial() {
    const hand = handOf();
    // Every step made in the room carries it, as a hash, and this tab's hand: another tab of this
    // browser in the same room then lists each step once (store.setRoomMark).
    store.setRoomMark?.({ room: hashText(room), hand });
    const starts = kind === 'start';
    client = connectRoom({
      url: ({ start }) => roomUrl(base, room, { start }), sync, WebSocketImpl, setTimer,
      hello: () => ({ hand, design: starts ? store.state.design : undefined }),
    });
    client.on(onLine);
    // A socket that could not even be made is offline before anyone listens.
    onLine();
  }

  function enter(roomId, how) {
    room = roomId;
    link = `${base}#with=${roomId}`;
    kind = how;
    ended = null;
    remember();
    sync = createRoomSync({ store, send: (message) => client?.send(message), now, setTimer, first, picture });
    sync.on(onSync);
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    waiting = { room: roomId, promise, resolve };
    setTimer(() => {
      if (waiting?.room !== roomId) return;
      if (how !== 'resume') return fail('unavailable');
      cameBack = true;
      settle('unavailable');
      changed();
    }, CONNECT_WAIT_MS);
    dial();
    changed();
    return promise;
  }

  // The person's own change ends "drawn whole since the link opened" (C98). A new design object
  // that is not another hand's work is theirs: a drag, an edit, an undo.
  let lastDesign = store.state.design;
  const unsubscribe = store.subscribe((state, what) => {
    const mine = state.design !== lastDesign && what.has('design') && !what.has('outside');
    lastDesign = state.design;
    if (mine && linkWhole) {
      linkWhole = false;
      changed();
    }
  });

  return {
    /** @returns {CodesignState} */
    get state() {
      const status = statusNow();
      return {
        // While the line is down nobody can tell whether the AI is still at work (final review M3):
        // the note comes back with the welcome, which says whether its burst is still open.
        room, link, status, working: Boolean(sync?.working) && (status === 'joined' || status === 'waiting'),
        whole: noticeWhole || linkWhole, usesImage: usesImage(store.state.design),
      };
    },

    /**
     * The pot that is open goes to the server and gets a link (C89).
     * @returns {Promise<'started' | 'unavailable' | { superseded: true }>} superseded when a join or a stop came first
     */
    start() {
      if (room) return waiting?.promise ?? Promise.resolve('started');
      floor = store.currentStep().id;
      store.setFloor(floor);
      return enter(randomId(), 'start');
    },

    /**
     * Opens a co-design link's pot, live.
     * @param {string} roomId
     * @returns {Promise<'joined' | 'gone' | 'unavailable' | { superseded: true }>} superseded when another join or a stop came first
     */
    join(roomId) {
      if (!isRoom(roomId)) return Promise.resolve('gone');
      if (room === roomId) return waiting?.promise ?? Promise.resolve('joined');
      if (room) leave();
      return enter(roomId, 'join');
    },

    /**
     * After a page load: back into the room this tab was in (C88).
     * @returns {Promise<'none' | 'joined' | 'gone' | 'unavailable'>}
     */
    resume() {
      if (room) return waiting?.promise ?? Promise.resolve('joined');
      let kept = null;
      try {
        kept = JSON.parse(read(ROOM_KEY));
      } catch {
        kept = null;
      }
      if (!kept || !isRoom(kept.room)) {
        forget(ROOM_KEY);
        return Promise.resolve('none');
      }
      floor = typeof kept.floor === 'string' ? kept.floor : null;
      const keptFloor = floor;
      const promise = enter(kept.room, 'resume');
      // enter() remembered the room again; the floor is the one that was kept until the room answers.
      floor = keptFloor;
      remember();
      return promise;
    },

    /**
     * Leaves the room. The pot and its history stay in the browser (C66).
     * @param {'left'} [why]  'left' when another design was opened: that is said (spec §7.9)
     */
    stop(why) {
      if (!room) return;
      // A Stop is no later join: what waits is settled first, as not available, so a link
      // being opened still leaves the address bar (only a join overtakes another).
      settle('unavailable');
      leave();
      if (why === 'left') say(WORDS.left);
      changed();
    },

    /** Takes back parts of a step of the AI's (the undo notice). */
    undo(stepId, parts) {
      return sync?.undo(stepId, parts) ?? false;
    },

    /** The working note or the undo notice is up: the pot is drawn whole on every step (C73). */
    showWhole(on) {
      if (noticeWhole === Boolean(on)) return;
      noticeWhole = Boolean(on);
      changed();
    },

    /** The page is going away: the line closes, the tab still remembers its pot. */
    pageHidden() {
      client?.close();
      // The hand is let go, so the page that loads next in this tab is known for a reload, not a copy.
      if (holding) forget(HELD_KEY);
      holding = false;
    },

    /** The page came back from the browser's cache with its line closed. */
    pageShown() {
      if (!room || !sync || client?.state !== 'offline') return;
      dial();
      changed();
    },

    /**
     * @param {(event: { t: 'state' } | { t: 'closed', step: object, mine: boolean }
     *   | { t: 'undone', step: number, parts: string[], kept: string[], why?: string }) => void} fn
     * @returns {() => void} unsubscribe
     */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    destroy() {
      unsubscribe();
      if (room) leave();
      listeners.clear();
    },
  };
}
