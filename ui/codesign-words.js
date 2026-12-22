// Every sentence a person reads about co-design, and the words of a step
// (co-design slice 3, spec §6). No DOM, so it is tested in Node. Text a person
// sees says "Co-design", "AI" and "link"; the one sentence that names the
// server is the one that says where the pot is kept (spec §6.1). The wording
// is a draft for the owner.

import { correctionText } from '../core/corrections.js';
import { SITE } from '../core/discovery.js';
import { SETUP_APPS, SETUP_PAID } from '../core/discovery-words.js';
import { PARTS, PART_LETTERS, PART_NAMES, partOf } from '../core/fields.js';
import { relativeTime } from '../store/store.js';

export const WORDS = Object.freeze({
  button: 'Co-design',
  buttonOn: 'Co-design, on',
  cardTitle: 'Design this pot with an AI',
  close: 'Close',
  before: 'Get a link to paste in your AI chat. The AI joins this pot, and you both see every change.',
  start: 'Start co-design',
  inPrint: 'Co-design starts from one of the design steps, not from Print.',
  paste: 'Paste this in your AI chat. It joins this pot, and you both see every change.',
  linkLabel: 'Co-design link',
  copy: 'Copy',
  copied: 'Link copied.',
  kept: 'While you co-design, this pot is kept on Vasecreator\'s server. Anyone with the link can change it. It is deleted 30 days after the last change.',
  connecting: 'Connecting…',
  waiting: 'Waiting for an AI…',
  joined: 'An AI joined',
  lost: 'Connection lost. Your pot is safe here. Trying again…',
  unavailable: 'Co-design is not available right now. Everything else works as always.',
  resting: 'Co-design is resting for today. Designing goes on.',
  reload: 'Vasecreator has been updated. Reload to go on co-designing.',
  reloadButton: 'Reload',
  gone: 'This co-design link has ended. Links stop 30 days after the last change.',
  full: 'Too many people have this pot open. Try again later.',
  image: 'This pot\'s Morph uses an image. Images do not travel, so the AI sees the pot without it.',
  stop: 'Stop co-design',
  stopped: 'Co-design stopped. The pot and its history stay here.',
  left: 'Co-design stopped: you opened another design.',
  setup: 'First time? Set up',
  setupTitle: 'Set up your AI once',
  back: 'Back',
  setupAddress: 'Add this address to your AI chat app as a connector. You do this once.',
  addressLabel: 'Address for your AI chat app',
  addressCopied: 'Address copied.',
  setupApps: SETUP_APPS,
  setupPaid: SETUP_PAID,
  setupNoConnector: 'No connector? Copy this pot as a link and paste that instead.',
  // The link to the page for people, shown only once discovery is on (C104).
  setupMore: 'More help',
  copyPot: 'Copy pot link',
  potCopied: 'Pot link copied.',
  potTooBig: 'This pot is too big for a link.',
  working: 'AI is working…',
  noticeTitle: 'AI changed your pot',
  closeNotice: 'Close the notice',
  undo: 'Undo',
  undone: 'Undone',
  keptYours: 'Kept your own changes: ',
  tooOld: 'This is too far back to undo here. The top bar\'s undo still works.',
});

/**
 * Where the set-up's More help goes: the page for people, which exists only
 * once discovery is on (D93). Off, there is no link at all.
 * @param {boolean} on DISCOVERY_ON
 * @returns {string | null}
 */
export function setupHelpHref(on) {
  return on ? SITE.help : null;
}

/** Who made a step, in a word: never the AI's own name here, which is its own text. */
export function whoOf(by) {
  if (by?.kind === 'ai') return 'AI';
  return by?.kind === 'guest' ? 'Guest' : '';
}

// A correction in words: the room sends them as text, the app's own are made here.
function correctionWords(c) {
  if (!c || typeof c !== 'object') return '';
  if (typeof c.text === 'string') return c.text;
  if (!('asked' in c) || !('made' in c)) return '';
  try {
    return correctionText(c);
  } catch {
    return '';
  }
}

/**
 * The words of a history step, for its tooltip and its label (spec §6.4). A
 * person's step reads as it always did; another hand's says who and which
 * parts. Corrections follow, one a line.
 * @param {object} step  a store Step @param {number} [now]
 * @returns {string}
 */
export function stepWords(step, now = Date.now()) {
  const who = whoOf(step.by);
  const parts = who && Array.isArray(step.parts) ? step.parts.map((p) => PART_NAMES[p]).filter(Boolean).join(', ') : '';
  const head = [who, parts, step.label, relativeTime(step.time, now)].filter(Boolean).join(' · ');
  const corrections = (Array.isArray(step.corrections) ? step.corrections : []).map(correctionWords).filter(Boolean);
  return [head, ...corrections].join('\n');
}

/**
 * The words a screen reader says for a history step in a history with an AI
 * step in it (final review M6): a person's step is said as it is in every
 * other history ("Twist, 2 min ago"); another hand's as stepWords has it.
 * @param {object} step  a store Step @param {number} [now]
 * @returns {string}
 */
export function stepSpoken(step, now = Date.now()) {
  if (whoOf(step.by)) return stepWords(step, now).replaceAll('\n', '. ');
  const time = relativeTime(step.time, now);
  const corrections = (Array.isArray(step.corrections) ? step.corrections : []).map(correctionWords).filter(Boolean);
  return [`${step.label}, ${time === 'now' ? 'just now' : `${time} ago`}`, ...corrections].join('. ');
}

/** The parts a step changed, as letters: `S·P` (C63). */
export function partLetters(step) {
  return (Array.isArray(step?.parts) ? step.parts : []).map((p) => PART_LETTERS[p]).filter(Boolean).join('·');
}

/** Whether a history holds a step by an AI: only then do the marks show (C46). */
export function hasAi(steps) {
  return steps.some((s) => s.by?.kind === 'ai');
}

/** Whether a pot uses an image, which does not travel (C57). */
export function usesImage(design) {
  if (!design || typeof design !== 'object') return false;
  if (String(design.form?.morph?.map ?? '').startsWith('img:')) return true;
  return Object.keys(design.assets ?? {}).some((id) => id.startsWith('img:'));
}

/**
 * The undo notice's rows: one per part that changed, in the journey's order,
 * merged over every step of the burst (C70: a person's step in the middle
 * splits a burst, the notice still covers all of it).
 * @param {{ id: number, parts: string[], lines: { part: string | null, lines: string[] }[], corrections: { path: string, text: string }[] }[]} closedSteps
 * @returns {{ part: string, name: string, lines: string[], corrections: string[], steps: number[] }[]}
 */
export function noticeRows(closedSteps) {
  const rows = new Map();
  const rowFor = (part) => {
    if (!rows.has(part)) rows.set(part, { part, name: PART_NAMES[part], lines: [], corrections: [], steps: [] });
    return rows.get(part);
  };
  const add = (list, text) => { if (text && !list.includes(text)) list.push(text); };
  for (const step of closedSteps) {
    const parts = (step.parts ?? []).filter((p) => PARTS.includes(p));
    for (const part of parts) rowFor(part).steps.push(step.id);
    for (const group of step.lines ?? []) {
      if (!PARTS.includes(group.part)) continue;
      for (const line of group.lines ?? []) add(rowFor(group.part).lines, line);
    }
    for (const c of step.corrections ?? []) {
      // A size was asked through the Height, Width and Depth controls' own argument: that is the shape.
      const part = partOf(String(c?.path ?? '')) ?? 'shape';
      const home = rows.has(part) || parts.includes(part) ? part : parts[0];
      if (home) add(rowFor(home).corrections, correctionWords(c));
    }
  }
  return PARTS.filter((p) => rows.has(p)).map((p) => rows.get(p));
}
