// The three ground-check designs, shared by measure-local.mjs and the Worker.
import { defaultDesign } from '../../../v2/core/design.js';

export function knit(d, extra = {}) {
  d.pattern = {
    drawing: 'lib:knit@1', depthMm: 0.75, density: { by: 'spacing', spacingMm: 3, points: 96 },
    fromMm: 0, toMm: d.form.height, fade: { shape: 'even', amount: 1 }, softenCells: 0, ...extra,
  };
  return d;
}

export function makeCase(name, presets) {
  if (name === 'preset') return knit(structuredClone(presets[0]));
  const d = defaultDesign();
  d.base.layers = 2;
  if (name === 'tall') {
    d.form.height = 600;
    d.form.profile = { interp: 'catmullRomCentripetal', tension: 0.5, knots: [{ z: 0, r: 90 }, { z: 300, r: 140 }, { z: 600, r: 80 }] };
    return knit(d, { density: { by: 'points', spacingMm: 3, points: 1600 }, softenCells: 1, fromMm: 0, toMm: 600 });
  }
  if (name === 'extreme') {
    d.form.height = 1000;
    d.form.profile = { interp: 'linear', tension: 0.5, cornerMm: 0, knots: [{ z: 0, r: 50 }, { z: 1000, r: 50 }] };
    d.layers.beadWidthMm = 0.5;
    d.layers.layerHeightMm = 0.2;
    d.finish.wallSpacingMm = 0.45;
    return d;
  }
  return null;
}
