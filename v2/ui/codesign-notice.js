// The working note and the undo notice (co-design slice 3, spec §6.2, §6.3).
// While an AI is at work a small note at the foot of the stage says so, and
// the pot changes under it. When the AI is done, its work is one step in the
// history and a notice offers an Undo for each part it changed. There is no
// Keep: the change is already in (D95). Neither shows to someone who does not
// co-design. The notice's state is in ui/codesign-notice-state.js.

import { cardClosed, cardOpened, onOtherCard, onPlaceFree, openCard } from './cards.js';
import { NO_NOTICE, isOpen, noticeState } from './codesign-notice-state.js';
import { WORDS } from './codesign-words.js';
import { labelIcon } from './press-label.js';

export { NOTICE_MS, noticeState } from './codesign-notice-state.js';

const UNDO_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
const TICK_MS = 500;
// The cards a person is working in, and the phone's full history: the notice waits for them to close. The Co-design card's
// work is done once an AI has changed the pot, so the notice takes its place.
const WAITS_FOR = ['warnings', 'size', 'history'];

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
 * Mounts the working note and the undo notice.
 * @param {{ note: HTMLElement, notice: HTMLElement }} hosts  div#codesign-note and div#codesign-notice-host
 * @param {{ store, codesign: ReturnType<import('./codesign-session.js').createCodesign> }} ctx
 * @returns {{ destroy(): void }}
 */
export function mountCodesignNotice({ note, notice }, ctx) {
  const { store, codesign } = ctx;
  let state = NO_NOTICE;
  let shown = false;          // the notice is on screen
  let hovered = false;
  let timer = 0;

  // ---------- The note ----------
  // Text an AI sent is never shown here: the note says one fixed sentence.
  note.setAttribute('role', 'status');
  note.hidden = true;
  note.replaceChildren(
    el('span', { class: 'codesign-note-dot', 'aria-hidden': 'true' }),
    el('span', { text: WORDS.working }),
  );

  // ---------- The notice ----------
  const closeBtn = labelIcon(el('button', { type: 'button', class: 'icon-close', text: '×', onclick: () => dispatch({ t: 'close' }) }), WORDS.closeNotice);
  const rowsEl = el('div', { class: 'codesign-parts' });
  const keptEl = el('div', { class: 'codesign-kept' });
  const card = el('div', { class: 'warn-card codesign-notice', id: 'codesign-notice', role: 'region', 'aria-label': WORDS.noticeTitle, hidden: true }, [
    el('div', { class: 'warn-card-head' }, [el('span', { class: 'codesign-notice-title', text: WORDS.noticeTitle }), closeBtn]),
    rowsEl,
    keptEl,
  ]);
  // Said once when the notice opens; the notice itself never takes the focus.
  const live = el('p', { class: 'sr-only', 'aria-live': 'polite' });
  notice.replaceChildren(card, live);

  function undoRow(row) {
    // Undone is the room's word. Between the press and the answer the button only waits.
    const done = state.undoneParts.includes(row.part);
    const button = el('button', {
      type: 'button', class: 'btn codesign-undo', 'data-part': row.part, disabled: done || state.asked.includes(row.part),
      'aria-label': `${done ? WORDS.undone : WORDS.undo}: ${row.name}`,
      onclick: () => {
        // With the keyboard, the focus stays in the notice (on its close button, since this one
        // is about to be disabled). A press with the pointer leaves no focus behind: the focus
        // in the notice holds its clock, and it should go once the pointer has left.
        const byKeyboard = button.matches(':focus-visible');
        button.blur();
        // Newest first, so each step goes back onto the pot the one before it left. While the
        // line is down nothing is asked, and the button stays as it is.
        const sent = [...row.steps].sort((a, b) => b - a).map((id) => codesign.undo(id, [row.part]));
        if (sent.some(Boolean)) dispatch({ t: 'asked', part: row.part });
        if (byKeyboard) closeBtn.focus({ preventScroll: true });
      },
    }, [el('span', { class: 'codesign-undo-icon', html: UNDO_ICON }), el('span', { text: done ? WORDS.undone : WORDS.undo })]);
    const nodes = [el('div', { class: 'codesign-part-head' }, [el('span', { class: 'codesign-part-name', text: row.name }), button])];
    if (row.lines.length) nodes.push(el('p', { class: 'codesign-part-lines', text: row.lines.join(', ') }));
    for (const text of row.corrections) nodes.push(el('p', { class: 'codesign-correction', text }));
    return el('div', { class: 'codesign-part' }, nodes);
  }

  function render() {
    if (!shown) return;
    const focusedPart = rowsEl.contains(document.activeElement) ? document.activeElement.dataset.part : null;
    rowsEl.replaceChildren(...state.rows.map(undoRow));
    keptEl.replaceChildren(...state.keptLines.map((text) => el('p', { class: 'codesign-kept-line', text })));
    if (focusedPart) (rowsEl.querySelector(`[data-part="${focusedPart}"]:not(:disabled)`) ?? closeBtn).focus({ preventScroll: true });
  }

  function syncWhole() {
    codesign.showWhole(!note.hidden || shown);
  }

  function show() {
    if (shown) return;
    // A card the person is working in keeps its place: the notice comes when it closes, with its full time.
    if (WAITS_FOR.includes(openCard())) {
      state = noticeState(state, { t: 'hold' }, Date.now());
      return;
    }
    shown = true;
    card.hidden = false;
    cardOpened('notice');
    live.textContent = WORDS.noticeTitle;
    if (!hovered) state = noticeState(state, { t: 'release' }, Date.now());
    clearInterval(timer);
    timer = setInterval(() => dispatch({ t: 'tick' }), TICK_MS);
    syncWhole();
  }

  function hide() {
    if (!shown) return;
    const hadFocus = card.contains(document.activeElement);
    shown = false;
    card.hidden = true;
    live.textContent = '';
    clearInterval(timer);
    timer = 0;
    hovered = false;
    cardClosed('notice');
    // The focus never stays on something that is gone.
    if (hadFocus) document.querySelector('.codesign-btn, #logo-button')?.focus({ preventScroll: true });
    syncWhole();
  }

  function dispatch(event) {
    const next = noticeState(state, event, Date.now());
    if (next === state) return;
    state = next;
    if (isOpen(state)) {
      show();
      render();
    } else hide();
  }

  // The clock stands still while the pointer is over the notice or the focus is in it.
  const hold = () => {
    hovered = true;
    dispatch({ t: 'hold' });
  };
  const release = () => {
    // Left by the pointer and by the focus both.
    if (card.matches(':hover') || card.contains(document.activeElement)) return;
    hovered = false;
    dispatch({ t: 'release' });
  };
  card.addEventListener('pointerenter', hold);
  card.addEventListener('focusin', hold);
  card.addEventListener('pointerleave', () => setTimeout(release, 0));
  card.addEventListener('focusout', () => setTimeout(release, 0));
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      dispatch({ t: 'close' });
    }
  });

  const stopCards = onOtherCard('notice', () => dispatch({ t: 'close' }));
  // The warnings or the size card closed while a notice was waiting for the place.
  const stopFree = onPlaceFree(() => {
    if (isOpen(state) && !shown) {
      show();
      render();
    }
  });

  const stopSession = codesign.subscribe((event) => {
    if (event.t === 'closed' || event.t === 'undone') return dispatch(event);
    const now = codesign.state;
    // Out of co-design: nothing of it stays on screen.
    if (!now.room) {
      state = NO_NOTICE;
      hide();
    }
    note.hidden = !now.working;
    return syncWhole();
  });

  // The person's own committed change closes the notice: a new step of their own on top, or the
  // top bar's undo and redo. A thumbnail that lands, or another hand's step, is neither.
  let lastTop = store.history()[0]?.id ?? null;
  let lastPointer = store.state.historyId;
  const stopStore = store.subscribe((s, what) => {
    if (!what.has('history')) return;
    const top = store.history()[0];
    const moved = top?.id === lastTop && s.historyId !== lastPointer;
    const own = top?.id !== lastTop && top?.by?.kind === 'person' && !top.room;
    lastTop = top?.id ?? null;
    lastPointer = s.historyId;
    if (!what.has('outside') && (moved || own)) dispatch({ t: 'own-change' });
  });

  return {
    destroy() {
      stopCards();
      stopFree();
      stopSession();
      stopStore();
      clearInterval(timer);
      if (shown) cardClosed('notice');
      note.replaceChildren();
      note.hidden = true;
      notice.replaceChildren();
    },
  };
}
