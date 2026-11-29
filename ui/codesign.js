// The Co-design card (co-design slice 3, spec §6.1, D99): the way into
// designing a pot with an AI. It has the warnings card's frame and place. The
// pot goes to the server only when the person presses Start co-design (C89),
// after reading that it will. Every sentence is in ui/codesign-words.js; what
// the card shows comes from ctx.codesign.state. Nothing here is shown until
// the person opens the card.

import { designLink } from '../store/link.js';
import { cardClosed, cardOpened, onOtherCard } from './cards.js';
import { DISCOVERY_ON } from '../core/discovery.js';
import { setupHelpHref, WORDS } from './codesign-words.js';
import { labelIcon } from './press-label.js';

const BACK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m15 18-6-6 6-6"/></svg>';
// What the status line says and how its dot looks, while the pot is in co-design.
const LINES = Object.freeze({
  connecting: [WORDS.connecting, 'is-waiting'],
  waiting: [WORDS.waiting, 'is-waiting'],
  joined: [WORDS.joined, 'is-joined'],
  lost: [WORDS.lost, 'is-lost'],
});
// The states that are one sentence.
const SENTENCES = Object.freeze({
  unavailable: WORDS.unavailable, gone: WORDS.gone, resting: WORDS.resting, reload: WORDS.reload, full: WORDS.full,
});

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const c of children) node.append(c);
  return node;
}

/**
 * Mounts the Co-design card.
 * @param {HTMLElement} host  div#codesign
 * @param {{ store, codesign: ReturnType<import('./codesign-session.js').createCodesign> }} ctx
 * @returns {{ open(opener?: HTMLElement): void, close(): void, get isOpen(): boolean, destroy(): void }}
 */
export function mountCodesign(host, ctx) {
  const { store, codesign } = ctx;
  let opener = null;
  let setup = false;          // the how-to is showing, in place of the link
  let justStopped = false;    // the person pressed Stop: say so until the card closes
  let said = '';              // the last "copied" line, for the live region

  const closeBtn = labelIcon(el('button', { type: 'button', class: 'icon-close', text: '×', onclick: () => close({ focusOpener: true }) }), WORDS.close);
  const title = el('span', { text: WORDS.cardTitle });
  const body = el('div', { class: 'codesign-body' });
  // What a copy button says when it worked. It stays in the card across renders, so it is said once.
  const live = el('p', { class: 'codesign-said', role: 'status', 'aria-live': 'polite' });
  const card = el('div', { class: 'warn-card codesign-card', id: 'codesign-card', role: 'region', 'aria-label': WORDS.cardTitle, hidden: true }, [
    el('div', { class: 'warn-card-head' }, [title, closeBtn]),
    body,
    live,
  ]);
  host.replaceChildren(card);

  const p = (text, cls = 'codesign-text') => el('p', { class: cls, text });

  function say(text) {
    said = text;
    live.textContent = text;
  }

  // A read-only field with what to copy, and its Copy button. When the clipboard refuses, the
  // field is selected, so the person can copy it themselves.
  function copyRow(value, { fieldClass, label, done }) {
    const field = el('input', { type: 'text', class: `codesign-field ${fieldClass}`, readonly: true, 'aria-label': label, value, spellcheck: 'false' });
    field.value = value;
    field.addEventListener('focus', () => field.select());
    const button = el('button', {
      type: 'button', class: 'btn codesign-copy', text: WORDS.copy,
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(value);
          say(done);
        } catch {
          field.focus();
          field.select();
        }
      },
    });
    return el('div', { class: 'codesign-row' }, [field, button]);
  }

  function startButton() {
    const printing = store.state.view.mode === 'print';
    const button = el('button', {
      type: 'button', class: 'btn btn-primary codesign-start', text: WORDS.start, disabled: printing,
      onclick: async () => {
        justStopped = false;
        button.disabled = true;
        // The session's own state change renders the card again; a failure ends in "not available".
        await codesign.start().catch((err) => console.warn('[co-design] could not start', err));
        render();
      },
    });
    // C31: the design does not change under a computed print, so co-design starts from a design step.
    return printing ? [button, p(WORDS.inPrint, 'codesign-text codesign-quiet')] : [button];
  }

  function offView(state) {
    const nodes = [];
    if (justStopped) nodes.push(p(WORDS.stopped, 'codesign-text codesign-strong'));
    else if (SENTENCES[state.status]) nodes.push(p(SENTENCES[state.status], 'codesign-text codesign-strong'));
    nodes.push(p(WORDS.before), p(WORDS.kept, 'codesign-text codesign-quiet'));
    if (state.usesImage) nodes.push(p(WORDS.image, 'codesign-text codesign-quiet'));
    nodes.push(...startButton());
    return nodes;
  }

  function onView(state) {
    const [line, look] = LINES[state.status] ?? LINES.connecting;
    const status = el('p', { class: `codesign-status ${look}`, role: 'status' }, [
      el('span', { class: 'codesign-status-dot', 'aria-hidden': 'true' }),
      el('span', { text: line }),
    ]);
    const nodes = [
      p(WORDS.paste),
      copyRow(state.link, { fieldClass: 'codesign-link', label: WORDS.linkLabel, done: WORDS.copied }),
      el('div', { class: 'codesign-line' }, [
        status,
        el('button', { type: 'button', class: 'btn btn-ghost codesign-setup', text: WORDS.setup, onclick: () => { setup = true; render(); focusFirst(); } }),
      ]),
      p(WORDS.kept, 'codesign-text codesign-quiet'),
    ];
    if (state.usesImage) nodes.push(p(WORDS.image, 'codesign-text codesign-quiet'));
    nodes.push(stopButton());
    return nodes;
  }

  function stopButton() {
    return el('button', {
      type: 'button', class: 'btn codesign-stop', text: WORDS.stop,
      onclick: () => {
        justStopped = true;
        setup = false;
        codesign.stop();
        render();
        focusFirst();
      },
    });
  }

  // Resting, a newer app and a full pot are one sentence each, with the one thing there is to do.
  function sentenceView(state) {
    const nodes = [p(SENTENCES[state.status], 'codesign-text codesign-strong')];
    if (state.status === 'reload') {
      nodes.push(el('button', { type: 'button', class: 'btn btn-primary codesign-reload', text: WORDS.reloadButton, onclick: () => location.reload() }));
    } else nodes.push(stopButton());
    return nodes;
  }

  function setupView() {
    const address = new URL('mcp', location.origin + location.pathname).href;
    const potButton = el('button', {
      type: 'button', class: 'btn codesign-pot', text: WORDS.copyPot,
      onclick: async () => {
        // The whole pot in a link: for an AI that takes no connector (level 0, spec §7.1).
        const link = await designLink(store.state.design, location.origin + location.pathname).catch(() => null);
        if (!link) return say(WORDS.potTooBig);
        try {
          await navigator.clipboard.writeText(link);
          say(WORDS.potCopied);
        } catch {
          say(link);
        }
        return undefined;
      },
    });
    return [
      el('div', { class: 'codesign-sub' }, [
        labelIcon(el('button', { type: 'button', class: 'btn btn-icon btn-ghost codesign-back', html: BACK_ICON, onclick: () => { setup = false; render(); focusFirst(); } }), WORDS.back),
        el('h3', { class: 'codesign-subtitle', text: WORDS.setupTitle }),
      ]),
      p(WORDS.setupAddress),
      copyRow(address, { fieldClass: 'codesign-address', label: WORDS.addressLabel, done: WORDS.addressCopied }),
      el('ul', { class: 'codesign-apps' }, WORDS.setupApps.map((line) => el('li', { text: line }))),
      p(WORDS.setupPaid, 'codesign-text codesign-quiet'),
      p(WORDS.setupNoConnector, 'codesign-text codesign-quiet'),
      potButton,
      ...moreHelp(),
    ];
  }

  // More help: the page for people, there only once discovery is on (C104).
  function moreHelp() {
    const href = setupHelpHref(DISCOVERY_ON);
    return href ? [el('a', { class: 'codesign-more', href, target: '_blank', rel: 'noopener', text: WORDS.setupMore })] : [];
  }

  function render() {
    if (card.hidden) return;
    const state = codesign.state;
    // Rendering replaces the controls: the one that had the focus gets it back by its class.
    const focused = body.contains(document.activeElement) ? document.activeElement.className : null;
    let nodes;
    if (!state.room) nodes = offView(state);
    else if (setup) nodes = setupView();
    else if (['resting', 'reload', 'full'].includes(state.status)) nodes = sentenceView(state);
    else nodes = onView(state);
    body.replaceChildren(...nodes);
    if (focused) [...body.querySelectorAll('button, input')].find((n) => n.className === focused && !n.disabled)?.focus({ preventScroll: true });
  }

  const focusFirst = () => (body.querySelector('button:not(:disabled), input') ?? closeBtn).focus({ preventScroll: true });

  function outside(e) {
    // The card stays open while the person turns the pot or picks the menu entry that opened it.
    if (e.target.closest?.('#scene, #overlay, .codesign-btn, #logo-menu, #logo-button')) return;
    if (!card.contains(e.target)) close();
  }

  function open(from = null) {
    opener = from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    if (!card.hidden) return focusFirst();
    card.hidden = false;
    setup = false;
    say('');
    cardOpened('codesign');
    document.addEventListener('pointerdown', outside, true);
    render();
    return focusFirst();
  }

  function close({ focusOpener = false } = {}) {
    if (card.hidden) return;
    const hadFocus = card.contains(document.activeElement);
    card.hidden = true;
    cardClosed('codesign');
    justStopped = false;
    document.removeEventListener('pointerdown', outside, true);
    if ((focusOpener || hadFocus) && opener?.isConnected && opener.getClientRects().length) opener.focus({ preventScroll: true });
  }

  card.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close({ focusOpener: true });
    }
  });

  const stopCards = onOtherCard('codesign', () => close());
  const stopSession = codesign.subscribe((event) => { if (event.t === 'state') render(); });
  // Print turns Start off and on again; a pot that gains or loses an image changes a sentence.
  let lastMode = store.state.view.mode;
  let lastImage = codesign.state.usesImage;
  const stopStore = store.subscribe((state, what) => {
    if (card.hidden) return;
    const image = what.has('design') ? codesign.state.usesImage : lastImage;
    if (state.view.mode !== lastMode || image !== lastImage) {
      lastMode = state.view.mode;
      lastImage = image;
      render();
    }
  });

  return {
    open,
    close,
    get isOpen() { return !card.hidden; },
    destroy() {
      stopCards();
      stopSession();
      stopStore();
      document.removeEventListener('pointerdown', outside, true);
      host.replaceChildren();
    },
  };
}
