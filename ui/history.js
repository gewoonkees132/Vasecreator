// The right column (design §8.4, D14): the history card with a thumbnail per
// step, newest on top. On a phone it is a narrow column with the three newest
// steps; tapping it opens the full list over the controls area. (The Advanced
// button that sat below it went with issue #1, D33.)
//
// Co-design (spec §6.4, D97): once an AI has made a step, every step gets small
// marks on its picture: AI for who made it, an amber dot when the app corrected
// something, and the letters of the parts it changed. The column keeps its
// width; the words are in the tooltip and the label. A history without an AI's
// step has exactly the markup it always had (C46).
//
// Clear (D128) sits on the card's head, and on a phone on the full list's
// head: after a confirmation only the pot you have now stays, as the first
// step. Saved designs are not part of the history and stay.

import { relativeTime } from '../store/store.js';
import { attachPressLabel, labelIcon } from './press-label.js';
import { hasAi, partLetters, stepSpoken, stepWords, whoOf } from './codesign-words.js';
import { cardClosed, cardOpened, onOtherCard } from './cards.js';
import { createAsker } from './ask.js';

const PHONE = '(max-width: 760px)';

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const c of children) node.append(c);
  return node;
}

/**
 * Mounts the history card.
 * @param {HTMLElement} root  div#rightcol
 * @param {{ store }} ctx
 * @returns {{ destroy(): void }}
 */
export function mountHistory(root, ctx) {
  const { store } = ctx;
  const phone = matchMedia(PHONE);

  // Object URLs per step, made once per thumbnail Blob and revoked when the
  // step leaves the history.
  /** @type {Map<string, { blob: Blob, url: string }>} */
  const urls = new Map();
  function thumbUrl(step) {
    if (!step.thumb) return null;
    const have = urls.get(step.id);
    if (have && have.blob === step.thumb) return have.url;
    if (have) URL.revokeObjectURL(have.url);
    const url = URL.createObjectURL(step.thumb);
    urls.set(step.id, { blob: step.thumb, url });
    return url;
  }

  const clearButton = () => el('button', {
    type: 'button', class: 'history-clear', text: 'Clear', title: 'Clear history', 'aria-label': 'Clear history',
    onclick: () => clearHistory(),
  });
  const cardClear = clearButton();
  const overlayClear = clearButton();

  const list = el('ol', { class: 'history-list', 'aria-label': 'Steps, newest first' });
  const more = el('span', { class: 'history-more', 'aria-hidden': 'true', text: 'All ›' });
  const card = el('section', { class: 'history-card', 'aria-labelledby': 'history-title' }, [
    el('div', { class: 'history-head' }, [
      el('h2', { class: 'history-title', id: 'history-title', text: 'History' }),
      cardClear,
    ]),
    list,
    more,
  ]);

  // Full list for the phone, over the controls area and the step bar.
  const overlayList = el('ol', { class: 'history-list', 'aria-label': 'Steps, newest first' });
  const overlayClose = labelIcon(el('button', {
    type: 'button', class: 'icon-close', text: '×',
    onclick: () => closeOverlay(),
  }), 'Close history');
  const overlay = el('div', {
    class: 'history-overlay', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'history-overlay-title', hidden: true,
  }, [
    el('div', { class: 'history-overlay-head' }, [
      el('h2', { id: 'history-overlay-title', text: 'History', style: 'font-size:16px' }),
      el('div', { class: 'history-overlay-actions' }, [overlayClear, overlayClose]),
    ]),
    overlayList,
  ]);
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeOverlay(); });

  root.replaceChildren(card, overlay);

  // The phone's full list opens over the controls, where the cards open too: one of them at a time (ui/cards.js).
  function openOverlay() {
    cardOpened('history');
    overlay.hidden = false;
    renderInto(overlayList, false);
    overlayClose.focus();
  }
  function closeOverlay() {
    if (overlay.hidden) return;
    overlay.hidden = true;
    cardClosed('history');
    card.focus?.();
  }

  // On a phone the whole narrow column is one button that opens the list.
  card.addEventListener('click', (e) => {
    if (!phone.matches) return;
    e.preventDefault();
    e.stopPropagation();
    openOverlay();
  }, true);
  card.addEventListener('keydown', (e) => {
    if (phone.matches && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openOverlay(); }
  });
  function syncPhone() {
    if (phone.matches) {
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.setAttribute('aria-label', 'History: show all steps');
    } else {
      card.removeAttribute('role');
      card.removeAttribute('tabindex');
      card.removeAttribute('aria-label');
      closeOverlay();
    }
    renderInto(list, phone.matches);
  }
  phone.addEventListener('change', syncPhone);
  const stopCards = onOtherCard('history', () => closeOverlay());

  function renderInto(target, compact) {
    const steps = store.history();
    // Nothing to clear with one step left.
    cardClear.disabled = steps.length <= 1;
    overlayClear.disabled = steps.length <= 1;
    const currentId = store.state.historyId;
    const now = Date.now();
    const shown = compact ? steps.slice(0, 3) : steps;
    // Print works on the current design; going back in history happens in the design steps (C31).
    const printing = store.state.view.mode === 'print';
    // Thumbnails and the clock re-render the list; keyboard focus stays put.
    const focusedId = target.contains(document.activeElement) ? document.activeElement.dataset.step : null;
    // The marks show only in a history that holds an AI's step (C46), over all of it, not only what is listed.
    const marked = hasAi(steps);
    target.replaceChildren(...shown.map((step) => {
      const url = thumbUrl(step);
      const time = relativeTime(step.time, now);
      const img = url
        ? el('img', { class: 'history-thumb', src: url, alt: '', draggable: 'false' })
        : el('span', { class: 'history-thumb is-empty', 'aria-hidden': 'true' });
      const current = step.id === currentId;
      const words = marked ? stepWords(step, now) : '';
      const item = el('button', {
        type: 'button',
        class: `history-item${current ? ' is-current' : ''}`,
        'data-step': step.id,
        title: marked ? words : `${step.label} · ${time}`,
        'aria-label': marked
          ? `${stepSpoken(step, now)}${current ? ', current' : ''}`
          : `${step.label}, ${time === 'now' ? 'just now' : `${time} ago`}${current ? ', current' : ''}`,
        'aria-current': current ? 'step' : false,
        tabindex: compact ? '-1' : false,
        disabled: printing,
        onclick: () => {
          store.restore(step.id);
          if (target === overlayList) closeOverlay();
        },
      }, [marked ? pictureWithMarks(img, step) : img, el('span', { class: 'history-time', text: time })]);
      // On a phone a long press shows the words the tooltip holds on desktop.
      if (marked && !compact) attachPressLabel(item, () => words.replaceAll('\n', '. '));
      return el('li', {}, [item]);
    }));
    if (focusedId) {
      // The same step keeps the focus; if it fell off the end, the current one takes it.
      const next = target.querySelector(`[data-step="${CSS.escape(focusedId)}"]`) || target.querySelector('.history-item.is-current');
      next?.focus({ preventScroll: true });
    }
  }

  // The step's picture with its marks on the corners: who (top left), a correction (top right),
  // the parts (bottom right). They are for the eye; the button's label says the same in words.
  function pictureWithMarks(img, step) {
    const marks = [];
    if (whoOf(step.by) === 'AI') marks.push(el('span', { class: 'history-by', text: 'AI' }));
    if (Array.isArray(step.corrections) && step.corrections.length > 0) marks.push(el('span', { class: 'history-dot' }));
    const letters = partLetters(step);
    if (letters) marks.push(el('span', { class: 'history-parts', text: letters }));
    return el('span', { class: 'history-pic' }, [img, el('span', { class: 'history-marks', 'aria-hidden': 'true' }, marks)]);
  }

  // Asks first: the steps cannot be brought back. The focus lands on the one
  // step left, or on the close button of the phone's list.
  let asking = false;
  async function clearHistory() {
    if (asking || store.history().length <= 1) return;
    asking = true;
    const fromOverlay = !overlay.hidden;
    try {
      const answer = await createAsker().ask({
        title: 'Clear the history?',
        text: "Every step goes except the pot you have now, in your other open tabs too, and can't be brought back. Your saved designs stay.",
        buttons: [{ value: 'clear', label: 'Clear history', danger: true }],
      });
      if (!answer) return;
      store.clearHistory();
      if (fromOverlay && !overlay.hidden) overlayClose.focus();
      else list.querySelector('.history-item.is-current')?.focus({ preventScroll: true });
    } finally {
      asking = false;
    }
  }

  function render() {
    renderInto(list, phone.matches);
    if (!overlay.hidden) renderInto(overlayList, false);
    // Drop URLs of steps that fell off the end.
    const live = new Set(store.history().map((s) => s.id));
    for (const [id, { url }] of urls) {
      if (!live.has(id)) { URL.revokeObjectURL(url); urls.delete(id); }
    }
  }

  let lastMode = store.state.view.mode;
  const unsubscribe = store.subscribe((state, what) => {
    if (what.has('history')) render();
    if (what.has('view') && state.view.mode !== lastMode) { lastMode = state.view.mode; render(); }
  });

  // Keep "1 min", "3 min"… honest without re-rendering on every change.
  const timer = setInterval(render, 30000);

  syncPhone();

  return {
    destroy() {
      unsubscribe();
      clearInterval(timer);
      phone.removeEventListener('change', syncPhone);
      stopCards();
      for (const { url } of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
      root.replaceChildren();
    },
  };
}
