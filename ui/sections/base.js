// Base section (design §9.4, docs/design/v2-base-infill.md): a switch, since
// a pot has no base until it is turned on (#13), then the floor thickness in
// pairs of layers, the infill (spiral or crossed lines) and a drainage hole:
// the parts Base and Hole of the Base step.

import { numberField, segmented, toggle, h } from '../controls.js';
import { limit } from './shape.js';
import { BASE_START_LAYERS } from '../../core/design.js';
import { setBase } from '../dock-tools.js';

const INFILLS = [
  { value: 'spiral', label: 'Spiral', note: 'In to the middle on one layer, back out to the seam on the next' },
  { value: 'lines', label: 'Lines', note: 'Straight lines across the floor, turned 90° on every layer' },
];
const infillOf = (b) => INFILLS.find((i) => i.value === b.pattern) || INFILLS[0];

const section = {
  id: 'base',
  title: 'Base',

  summary(design) {
    const b = design.base;
    if (!(b.layers > 0)) return 'no base';
    const hole = b.hole?.diameter > 0 ? `hole ${b.hole.diameter} mm` : 'no hole';
    return `${b.layers} base layers · ${infillOf(b).label.toLowerCase()} · ${hole}`;
  },

  /** Only the switch until there is a base; then the Hole too (C34, #13). */
  applies(state) {
    return state.design.base.layers > 0 ? ['base', 'hole'] : ['base'];
  },

  mount(el, ctx) {
    const { store } = ctx;
    const b0 = store.state.design.base;

    const on = toggle({
      label: 'Base', value: b0.layers > 0,
      onChange: (v) => store.apply(v ? 'Base on' : 'Base off', (d) => setBase(d, v)),
    });
    const offNote = h('p', { class: 'panel-note', text: 'No base: the pot is open at the bottom. Turn it on for a floor, with or without a hole.' });
    const layers = numberField({
      label: 'Base layers', ...limit(['baseLayers', 'base.layers'], { min: 0, max: 20, step: 2 }), min: BASE_START_LAYERS, decimals: 0,
      value: Math.max(b0.layers, BASE_START_LAYERS), info: 'In pairs: one layer in, one back out',
      onInput: (v) => store.change('Base layers', (d) => { d.base.layers = Math.max(BASE_START_LAYERS, 2 * Math.round(v / 2)); }),
      onCommit: () => store.commit(),
    });
    const infill = segmented({
      label: 'Infill',
      options: INFILLS.map(({ value, label }) => ({ value, label })),
      value: infillOf(b0).value,
      onChange: (v) => store.apply('Infill', (d) => { d.base.pattern = v; }),
    });
    const hint = h('p', { class: 'panel-note', text: infillOf(b0).note });
    const hole = numberField({
      label: 'Hole', unit: 'mm', ...limit(['holeDiameter', 'base.hole.diameter', 'holeMm'], { min: 0, max: 200, step: 1 }), decimals: 1,
      value: b0.hole?.diameter ?? 0, info: '',
      onInput: (v) => store.change('Hole', (d) => { d.base.hole = { ...(d.base.hole || {}), diameter: v }; }),
      onCommit: () => store.commit(),
    });

    // The Base step's parts: Base (layers and infill) and Hole.
    for (const e of [on.el, offNote, layers.el, infill.el, hint]) e.dataset.part = 'base';
    hole.el.dataset.part = 'hole';
    el.append(on.el, offNote, layers.el, infill.el, hint, hole.el);

    const update = (state) => {
      const b = state.design.base;
      const has = b.layers > 0;
      on.set(has);
      offNote.hidden = has;
      // Off, the base's own settings wait out of sight; they are kept for when it is turned on again.
      for (const e of [layers.el, infill.el, hint, hole.el]) e.hidden = !has;
      if (has) layers.set(b.layers);
      infill.set(infillOf(b).value);
      hint.textContent = infillOf(b).note;
      const dia = b.hole?.diameter ?? 0;
      hole.set(dia);
      // Design §9.4: under two bead widths the hole may close up (checked again in Prepare print).
      const twoBeads = 2 * state.design.layers.beadWidthMm;
      const fmt = (v) => String(Math.round(v * 10) / 10);
      if (!(dia > 0)) hole.setInfo('0 mm = no hole');
      else if (dia < twoBeads) hole.setInfo(`Narrower than two beads (${fmt(twoBeads)} mm), so it may close up`);
      else hole.setInfo('');
      hole.setDisabled(!(b.layers > 0));
    };
    update(store.state);

    return { update, destroy() { on.destroy?.(); el.replaceChildren(); } };
  },
};

export default section;
export const { id, title, summary, applies, mount } = section;
