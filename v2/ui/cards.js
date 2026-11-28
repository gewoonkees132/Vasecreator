// One card at a time: the warnings card, the size card, the Co-design card
// and the undo notice share one place (below the top bar on desktop, over the
// dock on a phone), so opening one closes the others. Each says when it opens
// and closes, and closes itself when another opens; none knows the others.

const OPENED = 'vc2:card';
const CLOSED = 'vc2:card-closed';
let open = null;

/** Says that the card `id` has opened. */
export function cardOpened(id) {
  open = id;
  document.dispatchEvent(new CustomEvent(OPENED, { detail: id }));
}

/** Says that the card `id` has closed. */
export function cardClosed(id) {
  if (open !== id) return;
  open = null;
  document.dispatchEvent(new CustomEvent(CLOSED, { detail: id }));
}

/** The card that is open, or null. */
export const openCard = () => open;

/**
 * Calls `close` when a card other than `id` opens.
 * @param {string} id @param {() => void} close
 * @returns {() => void} stops listening
 */
export function onOtherCard(id, close) {
  const heard = (event) => { if (event.detail !== id) close(); };
  document.addEventListener(OPENED, heard);
  return () => document.removeEventListener(OPENED, heard);
}

/**
 * Calls `fn` each time a card closes and the place is free.
 * @param {() => void} fn
 * @returns {() => void} stops listening
 */
export function onPlaceFree(fn) {
  document.addEventListener(CLOSED, fn);
  return () => document.removeEventListener(CLOSED, fn);
}
