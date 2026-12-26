// Profile curve (design §9.5, issue #6), the Curve part of Shape. Three curve types:
//   Smooth   centripetal Catmull-Rom with a tension (core 'catmullRomCentripetal')
//   Gentle   never bulges past the points (core 'monotone', Fritsch–Carlson)
//   Angular  straight lines with a corner radius in mm (core 'linear')
// Switching type keeps the points; the curve is redrawn through them.
// Per-point control (sharp points, one corner's radius) is in Profile points.

import { slider, numberField, segmented, h } from '../controls.js';
import { LIMITS } from '../../core/design.js';
import { choicesOf } from '../../core/fields.js';

const TYPES = choicesOf('form.profile.interp');
const NOTES = {
  catmullRomCentripetal: 'Flows through the points. Tension sets how round it is.',
  monotone: 'Flows through the points without bulging past them.',
  linear: 'Straight lines between the points, with rounded corners.',
};

export default {
  id: 'curve',

  mount(el, ctx) {
    const { store } = ctx;
    const p0 = store.state.design.form.profile;

    const kind = segmented({
      label: 'Profile curve',
      hideLabel: true,
      options: TYPES,
      value: p0.interp,
      onChange: (v) => store.apply(`${TYPES.find((t) => t.value === v).label} curve`, (d) => { d.form.profile.interp = v; }),
    });
    const note = h('p', { class: 'panel-note' });
    const tension = slider({
      label: 'Tension', min: 0, max: 1, step: 0.01, snap: 0.05, decimals: 2, value: p0.tension ?? 0.5,
      onInput: (v) => store.change('Tension', (d) => { d.form.profile.tension = v; }),
      onCommit: () => store.commit(),
    });
    // "All corners": a corner set on one point in Profile points gives way.
    const corner = numberField({
      label: 'Corner radius', unit: 'mm', ...LIMITS.cornerMm, decimals: 1,
      value: p0.cornerMm ?? 0, info: '',
      onInput: (v) => store.change('Corner radius', (d) => {
        d.form.profile.cornerMm = v;
        for (const k of d.form.profile.knots) delete k.corner;
      }),
      onCommit: () => store.commit(),
    });

    el.append(kind.el, note, tension.el, corner.el);

    const update = (state) => {
      const p = state.design.form.profile;
      kind.set(p.interp);
      note.textContent = NOTES[p.interp];
      tension.el.hidden = p.interp !== 'catmullRomCentripetal';
      corner.el.hidden = p.interp !== 'linear';
      tension.set(p.tension ?? 0.5);
      corner.set(p.cornerMm ?? 0);
      const own = p.knots.slice(1, -1).some((k) => Number.isFinite(k.corner));
      corner.setInfo(own
        ? 'Some points have their own corner (Profile points). Changing this sets every corner.'
        : 'Every corner. Profile points can set one corner on its own.');
    };
    update(store.state);

    return { update };
  },
};
