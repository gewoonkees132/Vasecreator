// Times computePreview on the three cases of the ground check (spec section 4).
import { readFileSync } from 'node:fs';
import { computePreview } from '../../v2/core/engine.js';
import { makeCase, knit } from './src/cases.js';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const library = { layerPatterns: read('../../v2/library/layer-patterns.json').patterns };
const presets = read('../../v2/library/presets.json').presets;

const time = (make) => {
  const d = make();
  const t = performance.now();
  const r = computePreview(d, { library });
  return { ms: performance.now() - t, points: r.pointCount };
};
const second = (make) => { time(make); return time(make); };

console.log('| Design | Time | Points |\n| --- | --- | --- |');
const p = presets.map((_, i) => second(() => knit(structuredClone(presets[i]))));
const lo = (k) => Math.min(...p.map((x) => x[k])), hi = (k) => Math.max(...p.map((x) => x[k]));
console.log(`| The eight presets with Knit | ${lo('ms').toFixed(1)}-${hi('ms').toFixed(1)} ms | ${lo('points')}-${hi('points')} |`);
for (const [label, key] of [['Tall and patterned', 'tall'], ['Extreme', 'extreme']]) {
  const { ms, points } = second(() => makeCase(key, presets));
  console.log(`| ${label} | ${ms.toFixed(0)} ms | ${points.toLocaleString('en-US')} |`);
}
