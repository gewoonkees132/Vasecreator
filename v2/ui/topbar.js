// Top bar actions (design §8.1): undo, redo, Designs, Co-design and Save design. Print is
// step 5 of the step frame (issue #1), so the bar has no print button. On a
// phone (C11) Designs and Save design move into the menu behind the logo, and
// the bar keeps undo and redo. While the 2D editor is open, undo and redo
// step through the editor's own history (ctx.editorHistory, D46), so its
// session stays one step of the design's history.
// Undo, redo and Save design each do one task, so they are icons (D49), named
// by labelIcon; Designs opens a screen and keeps its word.

import { labelIcon } from './press-label.js';
import { ICONS } from './icons.js';
import { WORDS } from './codesign-words.js';

const UNDO_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
const REDO_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');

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
 * Mounts the top bar actions and the logo menu.
 * @param {HTMLElement} header  header.topbar (holds #logo-button, #logo-menu, .topbar-actions)
 * @param {{ store, designs: { open(): void, promptSave(): void }, codesign?: object, codesignCard?: { open(opener?: HTMLElement): void } }} ctx
 *   with `ctx.codesign`, a Co-design button right of Designs and an entry in the logo's menu (co-design D99, C65)
 * @returns {{ destroy(): void }}
 */
export function mountTopbar(header, ctx) {
  const { store } = ctx;
  const actions = header.querySelector('.topbar-actions');
  const logo = header.querySelector('#logo-button');
  const menu = header.querySelector('#logo-menu');

  const undo = el('button', {
    type: 'button', class: 'btn btn-icon', html: UNDO_ICON,
    onclick: () => (ctx.editorHistory ? ctx.editorHistory.undo() : store.undo()),
  });
  const redo = el('button', {
    type: 'button', class: 'btn btn-icon', html: REDO_ICON,
    onclick: () => (ctx.editorHistory ? ctx.editorHistory.redo() : store.redo()),
  });
  const designsBtn = el('button', {
    type: 'button', class: 'btn designs-btn', text: 'Designs', 'data-desk-only': true,
    onclick: () => ctx.designs.open(),
  });
  const saveBtn = labelIcon(el('button', {
    type: 'button', class: 'btn btn-icon', html: ICONS.save, 'data-desk-only': true,
    onclick: () => ctx.designs.promptSave(),
  }), 'Save design');
  // Co-design opens a card and keeps its word, like Designs. Its dot says the pot is in co-design.
  const liveDot = () => el('span', { class: 'codesign-dot', 'aria-hidden': 'true' });
  const codesignBtn = ctx.codesign ? el('button', {
    type: 'button', class: 'btn codesign-btn', 'data-desk-only': true,
    onclick: () => ctx.codesignCard?.open(codesignBtn),
  }, [el('span', { text: WORDS.button }), liveDot()]) : null;
  actions.replaceChildren(...[undo, redo, el('span', { class: 'sep', 'aria-hidden': 'true' }), designsBtn, codesignBtn, saveBtn].filter(Boolean));

  // Logo menu: Designs and Save design (the only way to them on a phone), and
  // the credit, which has no room in the phone bar.
  const menuDesigns = el('button', { type: 'button', class: 'menu-item', role: 'menuitem', text: 'Designs' });
  const menuSave = el('button', { type: 'button', class: 'menu-item', role: 'menuitem', text: 'Save design' });
  const credit = el('p', {
    class: 'menu-note',
    html: 'Vase Creator · Created with ♥ by <a href="https://gewoonkees132.github.io/gewoonkees132/" target="_blank" rel="noopener noreferrer">Kees Leemeijer</a>',
  });
  const menuCodesign = ctx.codesign
    ? el('button', { type: 'button', class: 'menu-item menu-codesign', role: 'menuitem' }, [el('span', { text: WORDS.button }), liveDot()])
    : null;
  menu.replaceChildren(...[menuDesigns, menuSave, menuCodesign, credit].filter(Boolean));
  labelIcon(logo, logo.getAttribute('aria-label') || 'Menu');

  function openMenu() {
    menu.hidden = false;
    logo.setAttribute('aria-expanded', 'true');
    menuDesigns.focus();
    setTimeout(() => document.addEventListener('pointerdown', outside, true));
  }
  function closeMenu(focusLogo = false) {
    if (menu.hidden) return;
    menu.hidden = true;
    logo.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
    if (focusLogo) logo.focus();
  }
  function outside(e) {
    if (!menu.contains(e.target) && !logo.contains(e.target)) closeMenu();
  }
  logo.addEventListener('click', () => (menu.hidden ? openMenu() : closeMenu()));
  menu.addEventListener('keydown', (e) => {
    const items = [...menu.querySelectorAll('.menu-item')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
  });
  // Tabbing out of the menu closes it.
  menu.addEventListener('focusout', (e) => {
    if (e.relatedTarget && !menu.contains(e.relatedTarget) && e.relatedTarget !== logo) closeMenu();
  });
  menuDesigns.addEventListener('click', () => { closeMenu(); ctx.designs.open(); });
  menuSave.addEventListener('click', () => { closeMenu(); ctx.designs.promptSave(); });
  // The card gives the focus back to the logo when it closes: the menu entry is gone by then.
  menuCodesign?.addEventListener('click', () => { closeMenu(); ctx.codesignCard?.open(logo); });

  function updateCodesign() {
    const on = Boolean(ctx.codesign.state.room);
    for (const node of [codesignBtn, menuCodesign]) {
      node.classList.toggle('is-live', on);
      node.setAttribute('aria-label', on ? WORDS.buttonOn : WORDS.button);
    }
  }
  const stopCodesign = ctx.codesign ? ctx.codesign.subscribe((event) => { if (event.t === 'state') updateCodesign(); }) : () => {};
  if (ctx.codesign) updateCodesign();

  function update() {
    const printing = store.state.view.mode === 'print';
    // Undo, redo and saving in Print would change the design under a computed print (C31).
    const ed = ctx.editorHistory;
    undo.disabled = printing || !(ed ? ed.canUndo() : store.canUndo());
    redo.disabled = printing || !(ed ? ed.canRedo() : store.canRedo());
    const where = ed ? ' in the editor' : '';
    labelIcon(undo, `Undo${where}`, `Undo${where} (${isMac ? '⌘' : 'Ctrl+'}Z)`);
    labelIcon(redo, `Redo${where}`, `Redo${where} (${isMac ? '⇧⌘Z' : 'Ctrl+Y'})`);
    saveBtn.disabled = printing;
    menuSave.disabled = printing;
  }

  const unsubscribe = store.subscribe((state, what) => {
    if (what.has('history') || what.has('view') || what.has('design')) update();
  });
  update();

  return {
    destroy() {
      unsubscribe();
      stopCodesign();
      closeMenu();
      actions.replaceChildren();
      menu.replaceChildren();
    },
  };
}
