// Opening a design from the address bar (docs/design/v2-co-design.md §7.2).
// No DOM here, so it is tested in Node; main.js supplies the four hooks.

import { looksLikeDesign } from '../core/design.js';
import { normaliseDesignReport } from '../core/corrections.js';
import { readLinkHash } from '../core/link.js';

export const LINK_FAILED = 'That link could not be read. Your last design is still open.';

/**
 * @param {string} hash  location.hash
 * @param {{ unpack(value: string): Promise<object>, open(design: object, name: string, corrections: object[]): void,
 *   say(text: string): void, clear(): void }} hooks
 * @returns {Promise<'opened' | 'failed' | 'none'>}
 */
export async function openFromHash(hash, { unpack, open, say, clear }) {
  // A failing hook must not turn an opened design into an unhandled rejection.
  const wipe = () => { try { clear(); } catch (err) { console.warn('[link] could not clear the address bar', err); } };
  const link = readLinkHash(hash);
  if (link?.kind !== 'design') return 'none';
  try {
    const json = await unpack(link.value);
    if (!looksLikeDesign(json)) throw new TypeError('Not a design');
    const { design, corrections } = normaliseDesignReport(json);
    // The normaliser fills in a default name, so ask the text itself.
    const named = typeof json.meta?.name === 'string' && json.meta.name.trim();
    const name = (named ? design.meta.name : 'Design from a link').slice(0, 80);
    open(design, name, corrections);
  } catch (err) {
    console.warn('[link] could not be read', err);
    say(LINK_FAILED);
    wipe();
    return 'failed';
  }
  // Cleared on both outcomes, so a reload never opens the link again over later work.
  wipe();
  return 'opened';
}
