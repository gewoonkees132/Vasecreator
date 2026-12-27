// The app's side of a room (co-design slice 3): what goes up to the room when
// the person changes the pot, and what the store does with what comes down.
// It knows no socket: `send` takes a message and `receive` is given one, so it
// runs under node --test against the room's real rules (test/room-sync.test.js).
// store/room-client.js is the socket around it.
//
// It keeps a shadow: the design as the room has it, built only from what the
// room said. What the person changed is the difference between the shadow and
// the store's design, and that difference is what goes up, as fields. The room
// is the order: on the same field the last change to arrive wins, here as
// everywhere (C51).

import { DESIGN_VERSION, normaliseDesign } from '../core/design.js';
import { PROTOCOL_VERSION, applyFields, fieldsBetween } from '../core/wire.js';

/** A drag is sent at most this often while it moves (C86). */
export const SEND_EVERY_MS = 250;
/** After the room said a message came too fast, it is sent again this much later. */
export const SLOW_RETRY_MS = 1000;
/** A room that is resting is asked again this often. */
export const RESTING_RETRY_MS = 60_000;

const PERSON = Object.freeze({ kind: 'person' });
const GUEST = Object.freeze({ kind: 'guest' });
/** After these the room has nothing more to say to this page. */
export const ENDED = ['reload', 'gone', 'full'];
const CAUGHT_UP = 'Co-design: caught up';

// Who made a step, as this browser shows it: any other browser is a guest (C52).
const shown = (by) => (by?.kind === 'ai' ? by : GUEST);

/**
 * @typedef {'joining' | 'live' | 'reload' | 'gone' | 'full' | 'resting'} SyncStatus
 * @typedef {{ t: 'status' } | { t: 'working' } | { t: 'closed', step: object, mine: boolean }
 *   | { t: 'undone', step: number, parts: string[], kept: string[], why?: string }} SyncEvent
 */

/**
 * @param {object} options
 * @param {object} options.store  the app's store (store/store.js)
 * @param {(message: object) => void} options.send  one message to the room; it may be lost
 * @param {() => number} options.now  ms
 * @param {(fn: () => void, ms: number) => unknown} [options.setTimer]
 * @param {(design: object, who: { by: object }) => void} [options.first]
 *   called once, with the room's pot and who made its newest step, before anything is sent:
 *   the caller opens the pot (a joined link) or leaves it (a pot it started itself)
 * @param {() => Promise<string | null>} [options.picture]  the pot's picture as base64 PNG, or null
 */
export function createRoomSync({ store, send, now, setTimer = setTimeout, first = null, picture = null }) {
  /** @type {SyncStatus} */
  let status = 'joining';
  let joined = false;
  let ai = false;
  let working = null;
  let seq = 0;
  // The design as the room has it; null until the first welcome.
  let shadow = null;
  // One `set` is on its way at a time: the fields sent, and the design they were read from.
  let flying = null;
  let sentDesign = null;
  // Fields of a `set` whose answer was lost with the line (path to value, as JSON): the room may
  // hold them or not. Until the next welcome has been read, such a value in the room's pot is this
  // browser's own earlier one, not another hand's work.
  let lost = null;
  // Steps of this browser's hand that it did not make itself: a second tab that was copied with its hand.
  const foreign = new Set();
  let lastSent = -Infinity;
  // A drag's changes went up without `done`: its end must go up too, even when nothing more changed.
  let dragOpen = false;
  let timerSet = false;
  // After a gap in the room's numbering, nothing is taken until the room has sent the pot again.
  let syncing = false;
  let stopped = false;
  // Where the history stood at the last notification, to tell an undo from a new step.
  let seenTop = null;
  let seenPointer = null;
  let seenIndex = 0;
  let moved = null;
  const listeners = new Set();

  function emit(event) {
    for (const fn of [...listeners]) {
      try {
        fn(event);
      } catch (err) {
        console.error('[co-design] a listener failed', err);
      }
    }
  }

  function setStatus(next) {
    if (status === next) return;
    status = next;
    emit({ t: 'status' });
  }

  function setWorking(next) {
    const was = JSON.stringify(working);
    working = next;
    if (JSON.stringify(working) !== was) emit({ t: 'working' });
  }

  function lookAtHistory() {
    seenTop = store.history()[0]?.id ?? null;
    seenPointer = store.state.historyId;
    seenIndex = store.state.historyIndex;
  }

  // The words the room gets for what goes up: the person's own newest step, or Undo and Redo.
  function labelNow() {
    if (moved) return moved;
    const current = store.currentStep();
    if (current.by.kind === 'person' && !current.room) return current.label;
    return store.history().find((s) => s.by.kind === 'person' && !s.room)?.label ?? 'Change';
  }

  const committed = (design) => fieldsBetween(store.currentStep().design, design).length === 0;

  function later(ms) {
    if (timerSet) return;
    timerSet = true;
    setTimer(() => {
      timerSet = false;
      pump(true);
    }, ms);
  }

  // Sends what the person changed, when there is something and nothing is on its way.
  function pump(fromTimer = false) {
    if (stopped || status !== 'live' || syncing || flying || !shadow) return;
    const design = store.state.design;
    const fields = fieldsBetween(shadow, design);
    const done = committed(design);
    if (!fields.length && !(dragOpen && done)) return;
    // A drag goes up by timer, never from inside the store's notification: a one-shot edit is a
    // change and a commit in one go, and should go up once, whole, with its name.
    if (!done && !fromTimer) return later(Math.max(0, lastSent + SEND_EVERY_MS - now()));
    flying = fields;
    sentDesign = design;
    lastSent = now();
    dragOpen = !done;
    send({ t: 'set', fields, label: done ? labelNow() : '', done });
    if (done) moved = null;
  }

  // The room answered the `set` that was on its way. When the person did nothing since and the
  // room made something else of it than was sent, the room's values win.
  function answered() {
    const quiet = store.state.design === sentDesign;
    flying = null;
    sentDesign = null;
    if (quiet) {
      const back = fieldsBetween(store.state.design, shadow);
      if (back.length) store.absorb(back);
    }
    pump();
  }

  // Another hand's fields into the store. A field of the `set` that is on its way stays as the
  // person left it: the room takes that `set` after this change, so there it wins too.
  function takeOutside(fields, by, step = {}) {
    const mine = flying ? new Set(flying.map((f) => f.path)) : null;
    const theirs = mine ? fields.filter((f) => !mine.has(f.path)) : fields;
    if (theirs.length) store.outside(theirs, { by, ...step });
  }

  function stepFrom(closed, mine) {
    const by = mine ? PERSON : shown(closed.by);
    store.outsideStep({ label: closed.summary || 'Changed', by, corrections: closed.corrections ?? [], room: { step: closed.id, mine } });
  }

  // The `set` on its way has no answer coming on this line any more.
  function unanswered() {
    if (flying) {
      lost ??= new Map();
      for (const field of flying) lost.set(field.path, JSON.stringify(field.value));
    }
    flying = null;
    sentDesign = null;
  }

  // What the room has that this browser did not send itself.
  const notOwn = (fields) => (lost ? fields.filter((f) => lost.get(f.path) !== JSON.stringify(f.value)) : fields);

  // A welcome after the first: the steps that were missed, each as a step while the room still
  // holds its pot (C93), and whatever is left as one step. A value this browser sent itself before
  // the line dropped goes onto the shadow only: what the person made of that field since is still
  // theirs, and goes up after the welcome.
  function catchUp(message) {
    let lastBy = null;
    for (const missed of Array.isArray(message.missed) ? message.missed : []) {
      if (!missed?.after) continue;
      const after = normaliseDesign(missed.after);
      lastBy = shown(missed.by);
      takeOutside(notOwn(fieldsBetween(shadow, after)), lastBy);
      shadow = after;
      store.outsideStep({ label: missed.summary || 'Changed', by: lastBy, corrections: missed.corrections ?? [], room: { step: missed.id, mine: false } });
    }
    const target = normaliseDesign(message.design);
    const rest = notOwn(fieldsBetween(shadow, target));
    shadow = target;
    if (!rest.length) return;
    const by = lastBy ?? shown(message.last);
    takeOutside(rest, by);
    store.outsideStep({ label: CAUGHT_UP, by });
  }

  function welcome(message) {
    if (message.protocol !== PROTOCOL_VERSION || message.version !== DESIGN_VERSION) return setStatus('reload');
    unanswered();
    syncing = false;
    if (!joined) {
      shadow = normaliseDesign(message.design);
      joined = true;
      if (first) first(shadow, { by: shown(message.last) });
    } else {
      catchUp(message);
    }
    lost = null;
    seq = message.seq;
    ai = message.ai === true;
    lookAtHistory();
    setWorking(message.working ? { by: message.working.by, summary: message.working.summary } : null);
    setStatus('live');
    pump();
  }

  function change(message) {
    if (syncing || !shadow) return;
    if (message.seq <= seq) return;
    if (message.seq !== seq + 1) {
      // Something was missed: ask for the pot as it is, and take nothing until it comes.
      syncing = true;
      send({ t: 'sync' });
      return;
    }
    seq = message.seq;
    shadow = applyFields(shadow, message.fields);
    const undo = message.step?.kind === 'undo';
    if (message.mine && !undo && flying) return answered();
    // A change by this browser's hand that it has nothing on its way for was made in another tab,
    // one copied together with its hand. It is another browser's work: taking it for an answer
    // would send this tab's older value back, and the two would go round without end.
    const copied = message.mine && !undo;
    if (copied) foreign.add(message.step.id);
    const mine = message.mine === true && !copied;
    // An undo the room did is not in this browser's design yet, whoever asked for it.
    // The step's words go along, for when the person's own step lands on top before this one closes (C70).
    takeOutside(message.fields, mine ? PERSON : shown(message.step.by), {
      label: message.step.summary || 'Changed', room: { step: message.step.id, mine },
    });
    if (!message.mine && message.step.by?.kind === 'ai' && message.step.open) {
      setWorking({ by: message.step.by, summary: message.step.summary });
    }
  }

  function closed(message) {
    if (syncing || !shadow) return;
    const step = message.step;
    const copied = foreign.delete(step.id);
    if (!message.mine || copied || step.kind === 'undo') stepFrom(step, message.mine === true && !copied);
    if (step.by?.kind === 'ai') setWorking(null);
    lookAtHistory();
    emit({ t: 'closed', step, mine: message.mine === true });
  }

  const unsubscribe = store.subscribe((_state, what) => {
    if (what.has('outside') || !joined) return lookAtHistory();
    if (!what.has('design') && !what.has('history')) return undefined;
    const top = store.history()[0]?.id ?? null;
    if (top === seenTop && store.state.historyId !== seenPointer) moved = store.state.historyIndex > seenIndex ? 'Undo' : 'Redo';
    else if (top !== seenTop) moved = null;
    lookAtHistory();
    return pump();
  });

  return {
    get status() { return status; },
    /** Whether the room has welcomed this page once: after that a reconnect says what it has seen, not the pot. */
    get joined() { return joined; },
    get ai() { return ai; },
    get working() { return working; },
    get seq() { return seq; },

    /**
     * The message to send first on a socket that just opened.
     * @param {{ hand: string, design?: object, seen?: number }} who
     */
    hello({ hand, design, seen }) {
      unanswered();
      syncing = false;
      if (!ENDED.includes(status)) setStatus('joining');
      const message = { t: 'hello', protocol: PROTOCOL_VERSION, version: DESIGN_VERSION, hand };
      if (design) message.design = design;
      if (Number.isInteger(seen)) message.seen = seen;
      return message;
    },

    /** One message from the room. */
    receive(message) {
      if (stopped || !message || typeof message !== 'object' || ENDED.includes(status)) return;
      switch (message.t) {
        case 'welcome': return welcome(message);
        case 'change': return change(message);
        case 'closed': return closed(message);
        case 'same': return flying ? answered() : undefined;
        case 'ai':
          if (!ai) {
            ai = true;
            emit({ t: 'status' });
          }
          return undefined;
        case 'undone': {
          const event = { t: 'undone', step: message.step, parts: message.parts ?? [], kept: message.kept ?? [] };
          if (message.nothing) event.why = message.why ?? 'too-old';
          return emit(event);
        }
        case 'picture?':
          if (picture) {
            // No picture is said at once (final review M8), so the room need not wait for it.
            Promise.resolve().then(picture).catch(() => null).then((png) => {
              if (!stopped) send({ t: 'picture', id: message.id, png: png || null });
            });
          }
          return undefined;
        case 'slow':
          // The message that was on its way was dropped: send what there is to send again, a little later.
          flying = null;
          sentDesign = null;
          return later(SLOW_RETRY_MS);
        case 'resting':
          flying = null;
          sentDesign = null;
          setStatus('resting');
          setTimer(() => {
            if (!stopped && status === 'resting') send({ t: 'sync' });
          }, RESTING_RETRY_MS);
          return undefined;
        case 'reload': case 'gone': case 'full':
          return setStatus(message.t);
        default:
          return undefined;
      }
    },

    /**
     * Asks the room to take back a step's parts (the undo notice).
     * @returns {boolean} whether it was asked: not while the line is down
     */
    undo(stepId, parts) {
      if (stopped || status !== 'live') return false;
      send(parts ? { t: 'undo', step: stepId, parts } : { t: 'undo', step: stepId });
      return true;
    },

    /**
     * @param {(event: SyncEvent) => void} fn
     * @returns {() => void} unsubscribe
     */
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /** Lets go of the store: nothing is sent or taken after this, and undo's floor is cleared. */
    stop() {
      stopped = true;
      unsubscribe();
      listeners.clear();
      store.setFloor(null);
    },
  };
}
