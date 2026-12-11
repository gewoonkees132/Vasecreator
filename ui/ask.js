// A small modal on top of everything: asks for a name or a confirmation.
// The Designs screen asks for names and before a delete; the History card
// before it clears (D128).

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

let shared = null;

/**
 * A small modal on top of everything (also on top of the Designs screen):
 * asks for a name or a confirmation. One element for the whole app, made on
 * first use and reused, so its title's id is never there twice.
 */
export function createAsker() {
  shared ??= makeAsker();
  return shared;
}

function makeAsker() {
  const dialog = el('dialog', { class: 'small-dialog', 'aria-labelledby': 'ask-title' });
  document.body.append(dialog);
  let resolveFn = null;

  dialog.addEventListener('close', () => {
    const r = resolveFn;
    resolveFn = null;
    r?.(dialog.returnValue === 'cancel' || dialog.returnValue === '' ? null : dialog.returnValue);
  });

  /**
   * @param {{ title: string, text?: string, name?: string, buttons: { value: string, label: string, primary?: boolean, danger?: boolean }[] }} o
   * @returns {Promise<{ action: string, name: string } | null>}
   */
  function ask({ title, text, name, buttons, readonly = false }) {
    const input = name != null
      ? el('input', { type: 'text', name: 'name', value: name, maxlength: readonly ? false : '80', readonly, autocomplete: 'off', required: true, spellcheck: 'false' })
      : null;
    const form = el('form', { method: 'dialog' }, [
      el('h2', { id: 'ask-title', text: title }),
      text ? el('p', { text }) : '',
      input ? el('label', {}, [readonly ? 'Link' : 'Name', input]) : '',
      el('div', { class: 'dialog-actions' }, [
        el('button', { type: 'submit', value: 'cancel', class: 'btn', formnovalidate: true, text: 'Cancel' }),
        ...buttons.map((b) => el('button', {
          type: 'submit', value: b.value,
          class: `btn${b.primary ? ' btn-primary' : ''}${b.danger ? ' btn-danger' : ''}`,
          text: b.label,
        })),
      ]),
    ]);
    // Enter in the name field must not pick the first submit button (Cancel).
    input?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      const primary = form.querySelector('.btn-primary, .btn-danger');
      if (primary) form.requestSubmit(primary);
    });
    dialog.replaceChildren(form);
    dialog.returnValue = '';
    return new Promise((resolve) => {
      resolveFn = (action) => resolve(action ? { action, name: (input?.value || '').trim() } : null);
      dialog.showModal();
      if (input) { input.focus(); input.select(); }
      else form.querySelector('.btn-primary, .btn-danger')?.focus();
    });
  }
  return { ask };
}
