// Opening a design from the address bar (docs/design/v2-co-design.md §7.2).
// No DOM here, so it is tested in Node; main.js supplies the hooks.

import { looksLikeDesign } from '../core/design.js';
import { normaliseDesignReport } from '../core/corrections.js';
import { readLinkHash } from '../core/link.js';
import { WORDS } from './codesign-words.js';

export const LINK_FAILED = 'That link could not be read. Your last design is still open.';

/**
 * @param {string} hash  location.hash
 * @param {{ unpack(value: string): Promise<object>, open(design: object, name: string, corrections: object[]): void,
 *   say(text: string): void, clear(): void, join?(room: string): Promise<'joined' | 'gone' | 'unavailable' | { superseded: true }> }} hooks
 *   `join` opens a co-design link's pot live; without it such a link does nothing
 * @returns {Promise<'opened' | 'joined' | 'failed' | 'superseded' | 'none'>} 'failed' also when `open` threw, then with no note; 'superseded' when a later link took its place
 */
export async function openFromHash(hash, { unpack, open, say, clear, join }) {
  // A failing hook must not turn an opened design into an unhandled rejection.
  const wipe = () => { try { clear(); } catch (err) { console.warn('[link] could not clear the address bar', err); } };
  const link = readLinkHash(hash);
  if (link?.kind === 'with' && join) {
    // The link leaves the address bar whatever happens (C88): the tab remembers its pot, the bar need not.
    let outcome;
    try {
      outcome = await join(link.room);
    } catch (err) {
      console.warn('[link] could not join', err);
      outcome = 'unavailable';
    }
    // A later link took its place (final review M7): that one speaks, and clears the bar.
    if (outcome?.superseded) return 'superseded';
    if (outcome !== 'joined') say(outcome === 'gone' ? WORDS.gone : WORDS.unavailable);
    wipe();
    return outcome === 'joined' ? 'joined' : 'failed';
  }
  if (link?.kind !== 'design') return 'none';
  let design;
  let name;
  let corrections;
  try {
    const json = await unpack(link.value);
    if (!looksLikeDesign(json)) throw new TypeError('Not a design');
    ({ design, corrections } = normaliseDesignReport(json));
    // The normaliser fills in a default name, so ask the text itself.
    const named = typeof json.meta?.name === 'string' && json.meta.name.trim();
    name = (named ? design.meta.name : 'Design from a link').slice(0, 80);
  } catch (err) {
    console.warn('[link] could not be read', err);
    say(LINK_FAILED);
    wipe();
    return 'failed';
  }
  try {
    open(design, name, corrections);
  } catch (err) {
    // The design may be open already, so the person is not told it could not be read.
    console.warn('[link] could not open the design', err);
    wipe();
    return 'failed';
  }
  // Cleared on both outcomes, so a reload never opens the link again over later work.
  wipe();
  return 'opened';
}
