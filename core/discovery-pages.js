// The three pages for people (slice 4, spec §7.11, C104, C105): "Vasecreator
// with an AI", privacy and terms. Built from code like every discovery file
// (C99), and written out only at the swap. Every sentence is in PAGE_WORDS, a
// draft for the owner to read in one place. The pages load nothing from
// anywhere else: no script, no font, no picture.

import { SITE, siteUrl } from './discovery.js';
import { SETUP_APPS, SETUP_PAID } from './discovery-words.js';

// A page's title in a search result: its own name, then whose page it is.
const BRAND = 'Vasecreator';
const GPL = 'https://www.gnu.org/licenses/gpl-3.0.html';

export const PAGE_WORDS = Object.freeze({
  // Shared by the three pages.
  back: 'Open Vasecreator',
  footHelp: 'Vasecreator with an AI',
  footPrivacy: 'Privacy',
  footTerms: 'Terms',
  footSource: 'Source code',
  changed: 'Last changed 29 November 2026.',

  help: Object.freeze({
    title: 'Vasecreator with an AI',
    description: 'Design a clay pot for 3D printing together with an AI, such as Claude or ChatGPT. Free, with no account.',
    lead: 'You can design a pot together with an AI, such as Claude or ChatGPT. The AI changes the pot while you watch. You can keep designing at the same time, and undo what the AI did.',
    free: 'It is free, and there is no account to make.',
    fromAppTitle: 'Start in Vasecreator',
    fromApp: Object.freeze([
      'Open Vasecreator and press Co-design at the top. On a phone, Co-design is in the menu under the logo.',
      'Press Start co-design and copy the link.',
      'Paste the link in your AI chat and say what you would like. The AI joins your pot, and you both see every change.',
    ]),
    fromChatTitle: 'Start in your AI chat',
    fromChat: Object.freeze([
      'Add Vasecreator to your AI chat app once, as below.',
      'Ask for a pot, for example: "Design me a vase in Vasecreator for a single tulip, about 20 cm tall."',
      'The AI asks a question or two, then gives you a link. Open it: the pot is live, and you see every change the AI makes.',
    ]),
    photo: 'You can also show the AI a photo and ask for a pot that fits it. The photo stays in your chat.',
    setupTitle: 'Add Vasecreator to your AI chat app',
    setupAddress: 'Add this address to your AI chat app as a connector. You do this once.',
    setupInCard: 'Vasecreator shows the same address once co-design has started: press "First time? Set up" under the link.',
    withoutTitle: 'An AI without a connector',
    without: 'Some AIs cannot take a connector. They can still make a pot: ask for "a Vasecreator link for this pot". The link opens the pot in Vasecreator. It does not change after that, so ask for a new link after each change.',
    withoutPot: 'To show such an AI your own pot, start co-design, press "First time? Set up", then "Copy pot link". Paste that in the chat.',
    keptTitle: 'What is kept',
    kept: 'While you co-design, the pot is kept on Vasecreator\'s server. Anyone with the link can change it. It is deleted 30 days after the last change. Nothing about you is kept.',
    keptMore: 'Read more about privacy.',
  }),

  privacy: Object.freeze({
    title: 'Privacy',
    description: 'What Vasecreator keeps, and for how long.',
    lead: 'Vasecreator is free and has no accounts. It does not know who you are, and it keeps nothing about you.',
    aloneTitle: 'When you design on your own',
    alone: 'Your pots, your saved designs and your history stay in your browser, on your own computer or phone. They are not sent anywhere.',
    loadsTitle: 'What your browser loads',
    loads: 'Everything the app needs comes from vasecreator.com itself: the app, the 3D drawing code and the letters. Your browser loads nothing from any other site.',
    codesignTitle: 'When you co-design with an AI',
    codesign: 'When you press Start co-design, or open a co-design link, the pot and its steps are kept on Vasecreator\'s server, so that you and the AI can both change it.',
    codesignLink: 'Anyone with the link can see and change the pot. Share it only with the AI and the people you want.',
    codesignDays: 'The pot is deleted 30 days after its last change. The copy in your browser stays.',
    notKeptTitle: 'What is not kept',
    notKept: 'No account, no name, no email address. Your computer\'s internet address is used for a moment to count requests, so that no one can flood the server, and it is never stored or written down.',
    chatTitle: 'Your AI chat',
    chat: 'What you say to your AI, and any photo you show it, stays in your AI chat app. Vasecreator never gets the photo. The AI sends Vasecreator only the pot and a short line about each change. Your chat app\'s own privacy rules apply to your chat.',
    hostTitle: 'Where it runs',
    host: 'The site and the server are hosted on Cloudflare, which carries the traffic. Vasecreator has turned off the stored logs of its server there.',
    cookies: 'Vasecreator sets no cookies, shows no ads and has no tracking of its own.',
    questionsTitle: 'Questions',
    questions: 'Ask on GitHub, where the source code is.',
  }),

  terms: Object.freeze({
    title: 'Terms',
    description: 'Vasecreator is free, and given as it is.',
    lead: 'Vasecreator is free. There is no account and nothing to pay.',
    asIsTitle: 'As it is',
    asIs: 'Vasecreator is given as it is, without any promise that it works or that a pot will print well. Look at a pot before you print it: Vasecreator does not know your printer or your clay.',
    yoursTitle: 'Your pots',
    yours: 'What you design is yours. Vasecreator claims nothing in it.',
    codesignTitle: 'Co-design',
    codesign: 'A pot you co-design is kept for 30 days after its last change, and anyone with its link can change it. Do not put anything private in it.',
    resting: 'Co-design can rest for a while, for example when the free allowance of the day is used up. Designing goes on as always.',
    fair: 'Use it fairly: do not flood it, and do not use it to harm anyone.',
    licenceTitle: 'The code',
    licence: 'The code is free software under the GNU General Public License, version 3 (GPL-3.0). You may use, study, share and change it under that licence.',
    licenceLink: 'Read the licence.',
    change: 'These terms may change. The date below says when they last did.',
  }),
});

const escapeHtml = (text) => String(text)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const p = (text) => `<p>${escapeHtml(text)}</p>`;
const h2 = (id, text) => `<h2 id="${id}">${escapeHtml(text)}</h2>`;
const a = (href, text) => `<a href="${escapeHtml(href)}">${escapeHtml(text)}</a>`;
const steps = (lines) => `<ol>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ol>`;
const list = (lines) => `<ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>`;

// The app's own colours (styles/app.css), as values: the pages carry no file of the app.
const STYLE = `
:root { color-scheme: light dark; --ink: rgb(18,47,45); --ink-2: rgba(18,47,45,.72); --paper: rgb(248,248,248); --card: #fff; --line: rgba(0,0,0,.1); --link: rgb(26,47,48); --band: rgb(139,197,193); }
@media (prefers-color-scheme: dark) {
  :root { --ink: rgb(226,238,237); --ink-2: rgba(226,238,237,.74); --paper: rgb(16,30,31); --card: rgb(26,47,48); --line: rgba(255,255,255,.14); --link: rgb(168,214,210); --band: rgb(44,76,78); }
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--paper); color: var(--ink); font: 17px/1.6 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
header { background: var(--band); padding: 12px 20px; }
header a { color: var(--ink); font-weight: 600; text-decoration: none; }
main { max-width: 40rem; margin: 0 auto; padding: 24px 20px 40px; }
h1 { font-size: 2rem; line-height: 1.2; margin: 8px 0 16px; }
h2 { font-size: 1.25rem; line-height: 1.3; margin: 32px 0 8px; }
p, ol, ul { margin: 0 0 12px; }
ol, ul { padding-left: 1.4em; }
li { margin: 4px 0; }
a { color: var(--link); text-underline-offset: 2px; }
.lead { font-size: 1.1rem; }
.quiet { color: var(--ink-2); }
.address { display: block; margin: 8px 0 16px; padding: 12px 14px; background: var(--card); border: 1px solid var(--line); border-radius: 8px; font: 1rem/1.4 ui-monospace, Consolas, monospace; overflow-wrap: anywhere; user-select: all; }
footer { max-width: 40rem; margin: 0 auto; padding: 16px 20px 32px; border-top: 1px solid var(--line); font-size: .95rem; }
footer nav { display: flex; flex-wrap: wrap; gap: 8px 20px; margin-bottom: 8px; }
`;

/**
 * One page: the shell every page shares. Exported for its test only; the
 * title and the description are escaped here, the body is the caller's HTML.
 * With a path, the page names its own address as the one to be found under.
 * @param {{ title: string, description: string, body: string, path?: string }} parts
 * @returns {string}
 */
export function page({ title, description, body, path }) {
  const w = PAGE_WORDS;
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}">`,
    ...(path ? [`<link rel="canonical" href="${escapeHtml(siteUrl(path))}">`] : []),
    `<style>${STYLE}</style>`,
    '</head>',
    '<body>',
    `<header>${a(SITE.app, w.back)}</header>`,
    `<main>${body}</main>`,
    '<footer>',
    `<nav>${a(SITE.help, w.footHelp)}${a(SITE.privacy, w.footPrivacy)}${a(SITE.terms, w.footTerms)}${a(SITE.repository, w.footSource)}</nav>`,
    `<p class="quiet">${escapeHtml(w.changed)}</p>`,
    '</footer>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/** /with-an-ai/: the page the Co-design card's set-up links to (C104). */
export function helpPage() {
  const w = PAGE_WORDS.help;
  const body = [
    `<h1>${escapeHtml(w.title)}</h1>`,
    `<p class="lead">${escapeHtml(w.lead)}</p>`,
    p(w.free),
    h2('from-vasecreator', w.fromAppTitle),
    steps(w.fromApp),
    h2('from-your-chat', w.fromChatTitle),
    steps(w.fromChat),
    p(w.photo),
    h2('set-up', w.setupTitle),
    p(w.setupAddress),
    `<code class="address">${escapeHtml(siteUrl(SITE.mcp))}</code>`,
    list(SETUP_APPS),
    `<p class="quiet">${escapeHtml(SETUP_PAID)}</p>`,
    `<p class="quiet">${escapeHtml(w.setupInCard)}</p>`,
    h2('without-a-connector', w.withoutTitle),
    p(w.without),
    p(w.withoutPot),
    h2('kept', w.keptTitle),
    p(w.kept),
    `<p>${a(SITE.privacy, w.keptMore)}</p>`,
  ].join('\n');
  return page({ title: w.title, description: w.description, body, path: SITE.help });
}

/** /privacy/ (C105), a draft for the owner. */
export function privacyPage() {
  const w = PAGE_WORDS.privacy;
  const body = [
    `<h1>${escapeHtml(w.title)}</h1>`,
    `<p class="lead">${escapeHtml(w.lead)}</p>`,
    h2('alone', w.aloneTitle), p(w.alone),
    h2('loads', w.loadsTitle), p(w.loads),
    h2('co-design', w.codesignTitle), p(w.codesign), p(w.codesignLink), p(w.codesignDays),
    h2('not-kept', w.notKeptTitle), p(w.notKept),
    h2('chat', w.chatTitle), p(w.chat),
    h2('host', w.hostTitle), p(w.host), p(w.cookies),
    h2('questions', w.questionsTitle), `<p>${a(`${SITE.repository}/issues`, w.questions)}</p>`,
  ].join('\n');
  return page({ title: `${w.title} | ${BRAND}`, description: w.description, body, path: SITE.privacy });
}

/** /terms/ (C105), a draft for the owner. */
export function termsPage() {
  const w = PAGE_WORDS.terms;
  const body = [
    `<h1>${escapeHtml(w.title)}</h1>`,
    `<p class="lead">${escapeHtml(w.lead)}</p>`,
    h2('as-it-is', w.asIsTitle), p(w.asIs),
    h2('yours', w.yoursTitle), p(w.yours),
    h2('co-design', w.codesignTitle), p(w.codesign), p(w.resting), p(w.fair),
    h2('code', w.licenceTitle), p(w.licence), `<p>${a(GPL, w.licenceLink)}</p>`,
    p(w.change),
  ].join('\n');
  return page({ title: `${w.title} | ${BRAND}`, description: w.description, body, path: SITE.terms });
}

/** Where each page goes in the site's root. */
export const PAGES = Object.freeze([
  Object.freeze({ path: 'with-an-ai/index.html', build: helpPage }),
  Object.freeze({ path: 'privacy/index.html', build: privacyPage }),
  Object.freeze({ path: 'terms/index.html', build: termsPage }),
]);
