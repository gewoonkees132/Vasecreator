// Shape section (design §9.1, C6): height, width, depth with a lock,
// footprint, corner rounding and twist. Three parts of the Shape step
// (ui/steps.js): Size, Footprint and Twist. Also exports what the phone dock
// shares with them (the footprint's size, Twist's range, the depth lock).

import { numberField, slider, segmented, h } from '../controls.js';
import { LIMITS, setHeight, setWidth, setDepth, controlSize } from '../../core/design.js';
import { choicesOf } from '../../core/fields.js';
import { labelIcon } from '../press-label.js';

const round1 = (v) => Math.round(v * 10) / 10;

/**
 * Overall footprint at the widest point of the profile: width and depth in mm,
 * the rectangle's corner radius, and the perimeter (ellipse or rounded rectangle).
 * @param {object} design
 * @returns {{ widthMm: number, depthMm: number, cornerMm: number, perimeterMm: number }}
 */
export function footprintAt(design) {
  const plan = design.form.plan;
  const { widthMm, depthMm } = controlSize(design);
  if (plan.footprint === 'rectangle') {
    const cornerMm = ((plan.cornerRounding ?? 0) * Math.min(widthMm, depthMm)) / 2;
    return { widthMm, depthMm, cornerMm, perimeterMm: 2 * (widthMm + depthMm) - 8 * cornerMm + 2 * Math.PI * cornerMm };
  }
  // Ramanujan's ellipse perimeter: well under 0.1 % off for any ratio we allow.
  const a = widthMm / 2;
  const b = depthMm / 2;
  const perimeterMm = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  return { widthMm, depthMm, cornerMm: 0, perimeterMm };
}

/**
 * Footprint and corner-rounding controls.
 * @param {object} store
 * @param {{ hideLabel?: boolean }} [opts] hide the Footprint label where a heading already says it
 * @returns {{ els: HTMLElement[], update(design: object): void }}
 */
export function footprintControls(store, opts = {}) {
  const footprint = segmented({
    label: 'Footprint',
    hideLabel: opts.hideLabel,
    options: choicesOf('form.plan.footprint'),
    value: store.state.design.form.plan.footprint,
    onChange: (v) => store.apply('Footprint', (d) => { d.form.plan.footprint = v; }),
  });
  const corner = slider({
    label: 'Corner rounding',
    unit: '%',
    min: 0,
    max: 100,
    step: 1,
    snap: 5,
    decimals: 0,
    value: Math.round((store.state.design.form.plan.cornerRounding ?? 0) * 100),
    info: '',
    onInput: (v) => store.change('Corner rounding', (d) => { d.form.plan.cornerRounding = v / 100; }),
    onCommit: () => store.commit(),
  });
  return {
    els: [footprint.el, corner.el],
    update(design) {
      const plan = design.form.plan;
      footprint.set(plan.footprint);
      corner.el.hidden = plan.footprint !== 'rectangle';
      if (plan.footprint === 'rectangle') {
        corner.set(Math.round((plan.cornerRounding ?? 0) * 100));
        corner.setInfo(`≈ ${Math.round(footprintAt(design).cornerMm)} mm at the widest point`);
      }
    },
  };
}

const LOCK_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
const UNLOCK_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5 7V5a3 3 0 0 1 5.8-1" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';

/**
 * The Twist control's range either way, and what the slider's thumb snaps to,
 * in degrees (#16). A person sets and types twist from −180° to 180° (D119),
 * in the panel and on the phone's dial; the design holds LIMITS.twist (±720°),
 * so a saved pot or an AI's keeps a twist past that: it shows as it is, and
 * the first change the person makes lands inside the range.
 */
export const TWIST_TRACK = 180;
export const TWIST_SNAP = 5;

/** The note under Twist's slider, only past half a turn either way, so the slider doesn't look stuck (W1). */
export const twistPastNote = (degrees) => (Math.abs(degrees) > TWIST_TRACK
  ? 'Twists more than half a turn, as it was saved or as an AI set it. You can set up to 180° either way.' : '');

/** Depth follows width: the lock is on and the footprint is round or square. Shared with the size chip. */
export const depthLocked = (state) => state.view.sizeLocked !== false && (state.design.form.plan.depthRatio ?? 1) === 1;

/**
 * The lock beside Depth, in the panel and on the phone's dial: a toggle
 * button, whose aria-pressed carries the state. Locking makes the depth the width again.
 * @param {object} store
 * @param {(locked: boolean) => string[]} words labelIcon's label and tooltip
 * @returns {{ el: HTMLElement, update(state: object): void }}
 */
export function depthLock(store, words) {
  const el = h('button', { type: 'button', class: 'icon-btn lock-btn' });
  el.addEventListener('click', () => {
    const locked = depthLocked(store.state);
    if (!locked && (store.state.design.form.plan.depthRatio ?? 1) !== 1) store.apply('Depth', (d) => { d.form.plan.depthRatio = 1; });
    store.setView({ sizeLocked: !locked });
  });
  return {
    el,
    update(state) {
      const locked = depthLocked(state);
      if (el.getAttribute('aria-pressed') === String(locked)) return;
      el.setAttribute('aria-pressed', String(locked));
      labelIcon(el, ...words(locked));
      el.innerHTML = locked ? LOCK_ICON : UNLOCK_ICON;
    },
  };
}

/**
 * Twist turns corners, the morph and the Pattern; on a plain round pot it has
 * nothing to turn, so say why the pot doesn't change (C30).
 */
export const twistHidden = (d) => d.form.plan.footprint === 'circle' && (d.form.plan.depthRatio ?? 1) === 1 && !d.form.morph?.map
  && !d.pattern;

export default {
  id: 'shape',

  /** @param {object} design */
  summary(design) {
    const { widthMm } = footprintAt(design);
    return `${Math.round(design.form.height)} × ${Math.round(widthMm)} mm · ${design.form.plan.footprint} · twist ${Math.round(design.form.twist.degrees)}°`;
  },

  mount(el, ctx) {
    const { store } = ctx;
    const d0 = store.state.design;
    const commit = () => store.commit();

    const height = numberField({
      label: 'Height',
      unit: 'mm',
      ...LIMITS.height,
      decimals: 1,
      value: d0.form.height,
      onInput: (v) => store.change('Height', (d) => setHeight(d, v)),
      onCommit: commit,
    });
    const width = numberField({
      label: 'Width',
      unit: 'mm',
      ...LIMITS.width,
      decimals: 1,
      value: round1(footprintAt(d0).widthMm),
      onInput: (v) => store.change('Width', (d) => setWidth(d, v)),
      onCommit: commit,
    });
    const depth = numberField({
      label: 'Depth',
      unit: 'mm',
      min: 1,
      step: 1,
      decimals: 1,
      value: round1(footprintAt(d0).depthMm),
      onInput: (v) => store.change('Depth', (d) => setDepth(d, v)),
      onCommit: commit,
    });
    const lock = depthLock(store, (locked) => ['Lock depth to width', locked ? 'Depth follows width. Click to set it apart' : 'Lock depth to width']);
    depth.el.insertBefore(lock.el, depth.el.querySelector('.nf-box'));

    const fp = footprintControls(store, { hideLabel: true });
    // A slider from −180° to 180° that snaps every 5° (#16); typing takes any whole degree in the same range (D119).
    const twist = slider({
      label: 'Twist',
      unit: '°',
      min: -TWIST_TRACK,
      max: TWIST_TRACK,
      step: 1,
      snap: TWIST_SNAP,
      decimals: 0,
      value: d0.form.twist.degrees,
      info: '',
      onInput: (v) => store.change('Twist', (d) => { d.form.twist.degrees = v; }),
      onCommit: commit,
    });
    const twistNote = h('p', { class: 'panel-note', text: 'Twist shows once there’s a pattern, a corner or a morph.' });

    // The step frame shows these groups as the parts Size, Footprint and Twist.
    for (const e of [height.el, width.el, depth.el]) e.dataset.part = 'size';
    for (const e of fp.els) e.dataset.part = 'footprint';
    twist.el.dataset.part = 'twist';
    twistNote.dataset.part = 'twist';
    el.append(height.el, width.el, depth.el, ...fp.els, twist.el, twistNote);

    const update = (state) => {
      const d = state.design;
      const size = footprintAt(d);
      height.set(d.form.height);
      width.set(round1(size.widthMm));
      depth.set(round1(size.depthMm));
      depth.setLimits({ min: round1(size.widthMm * LIMITS.depthRatio.min), max: round1(size.widthMm * LIMITS.depthRatio.max) });
      depth.setDisabled(depthLocked(state));
      lock.update(state);
      fp.update(d);
      twist.set(d.form.twist.degrees);
      twist.setInfo(twistPastNote(d.form.twist.degrees));
      twistNote.hidden = !twistHidden(d);
    };
    update(store.state);

    return { update };
  },
};
