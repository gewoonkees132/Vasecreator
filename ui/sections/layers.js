// Layers & seam section (design §9.3): the seam, bead width and layer height,
// as the parts Seam and Bead of the Layers step (ui/steps.js). The overhang
// limit is a rule in the warnings card now (ui/chips.js, pattern studio D44).
// main.js shows the seam marker while that step is open.

import { h, numberField, segmented } from '../controls.js';
import { SEAM_STYLE_NOTES, SEAM_STYLE_OPTIONS } from '../dock-tools.js';
import { limit } from './shape.js';
import { changeLayerHeight, seamStepDeg, wrapAngle } from '../pattern-actions.js';

const SEAM_LABELS = { fixed: 'fixed angle', followTwist: 'follows twist', hidden: 'hidden' };

function layerInfo(layers) {
  const ratio = layers.layerHeightMm / layers.beadWidthMm;
  return ratio < 0.3 || ratio > 0.65 ? 'Unusual for this bead (0.3–0.65 × bead width)' : '';
}

const section = {
  id: 'layers',
  title: 'Layers & seam',

  summary(design) {
    const l = design.layers;
    return `bead ${l.beadWidthMm} mm · layer ${l.layerHeightMm} mm · seam ${SEAM_LABELS[l.seam.position] ?? l.seam.position}`;
  },

  mount(el, ctx) {
    const { store } = ctx;
    const l0 = store.state.design.layers;
    const commit = () => store.commit();

    const bead = numberField({
      label: 'Bead width', unit: 'mm', ...limit(['beadWidthMm', 'layers.beadWidthMm'], { min: 0.4, max: 12, step: 0.1 }), decimals: 2,
      value: l0.beadWidthMm,
      onInput: (v) => store.change('Bead width', (d) => { d.layers.beadWidthMm = v; }),
      onCommit: commit,
    });
    const layer = numberField({
      label: 'Layer height', unit: 'mm', ...limit(['layerHeightMm', 'layers.layerHeightMm'], { min: 0.1, max: 8, step: 0.05 }), decimals: 2,
      value: l0.layerHeightMm, info: layerInfo(l0),
      onInput: (v) => store.change('Layer height', (d) => changeLayerHeight(d, v, store.state.design)),
      onCommit: commit,
    });
    const ramp = numberField({
      label: 'Seam ramp', unit: 'points', ...limit(['rampPoints', 'layers.seam.rampPoints'], { min: 1, max: 40, step: 1 }), decimals: 0,
      value: l0.seam.rampPoints, info: 'The climb to the next layer; in a Pattern a point is a cell',
      onInput: (v) => store.change('Seam ramp', (d) => { d.layers.seam.rampPoints = Math.round(v); }),
      onCommit: commit,
    });
    const position = segmented({
      label: 'Seam position',
      options: [{ value: 'fixed', label: 'Fixed angle' }, { value: 'followTwist', label: 'Follows twist' }, { value: 'hidden', label: 'Hidden' }],
      value: l0.seam.position,
      onChange: (v) => store.apply('Seam position', (d) => { d.layers.seam.position = v; }),
    });
    const angle = numberField({
      // The angle wraps (0–359°), so scrubbing past either end carries on round.
      // In a Pattern a step is one printed point's angle (#17), so it keeps hundredths.
      label: 'Seam angle', unit: '°', min: -359, max: 718, step: seamStepDeg(store.state.design, ctx.library), decimals: 2,
      value: l0.seam.angleDeg, info: '',
      onInput: (v) => store.change('Seam angle', (d) => { d.layers.seam.angleDeg = wrapAngle(v); }),
      onCommit: commit,
    });
    // How the layers climb at the seam (D129).
    const style = segmented({
      label: 'Seam style', options: SEAM_STYLE_OPTIONS, value: l0.seam.style,
      onChange: (v) => store.apply('Seam style', (d) => { d.layers.seam.style = v; }),
    });
    const styleNote = h('p', { class: 'panel-note' });

    for (const e of [position.el, angle.el, ramp.el, style.el, styleNote]) e.dataset.part = 'seam';
    for (const e of [bead.el, layer.el]) e.dataset.part = 'bead';
    el.append(position.el, angle.el, ramp.el, style.el, styleNote, bead.el, layer.el);

    const update = (state) => {
      const l = state.design.layers;
      bead.set(l.beadWidthMm);
      layer.set(l.layerHeightMm);
      layer.setInfo(layerInfo(l));
      ramp.set(l.seam.rampPoints);
      style.set(l.seam.style);
      styleNote.textContent = SEAM_STYLE_NOTES[l.seam.style];
      position.set(l.seam.position);
      angle.setLimits({ step: seamStepDeg(state.design, ctx.library) });
      angle.set(l.seam.angleDeg);
      angle.setInfo(l.seam.position === 'hidden' ? 'Hidden takes a Pattern’s quietest column, else the corner nearest this angle' : '');
    };
    update(store.state);

    return { update, destroy() { el.replaceChildren(); } };
  },
};

export default section;
export const { id, title, summary, mount } = section;
