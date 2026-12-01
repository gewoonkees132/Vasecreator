// The questions an AI asks before it writes a design, and how to ask them.
// A draft: the owner reads the wording before slice 2 is done (spec §9).
// Each field of the catalogue names its question by id (`ask`).

/** @typedef {import('./fields.js').Part} Part */

/** @type {readonly { id: string, part: Part, text: string }[]} */
export const QUESTIONS = Object.freeze([
  { id: 'size', part: 'shape', text: 'How tall and how wide should it be?' },
  { id: 'outline', part: 'shape', text: 'What outline: straight, a belly, a neck, a bowl? A picture works too.' },
  { id: 'footprint', part: 'shape', text: 'Round or square from above?' },
  { id: 'twist', part: 'shape', text: 'Straight up, or twisted?' },
  { id: 'pattern', part: 'pattern', text: 'A smooth wall, or a pattern? Which one, and how strong?' },
  { id: 'patternRange', part: 'pattern', text: 'The pattern all the way up, or only on part of the height?' },
  { id: 'seam', part: 'layers', text: 'Where may the seam show: hidden as well as it goes, or at one side?' },
  { id: 'base', part: 'base', text: 'No base (open at the bottom), a closed base, or a base with a hole?' },
].map((q) => Object.freeze(q)));

/** @type {readonly string[]} */
export const HOW_TO_ASK = Object.freeze([
  'Ask in the order of the parts: Shape, Pattern, Layers & seam, Base.',
  'Ask two or three questions at a time.',
  'Skip what the person or their picture already answered.',
  'Fill everything else with the standards (the Classic vase preset, which has no base) and say that you did.',
]);
