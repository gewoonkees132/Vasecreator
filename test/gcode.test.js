import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { GcodeError, computePrint, emitGcode } from '../core/engine.js';
import { beadAreaMm2, fnv1a, profileHash } from '../core/gcode.js';
import { KIND, buildToolpath, createWallModel, onBody } from '../core/toolpath.js';
import { defaultPrinter, normalisePrinter } from '../core/printer.js';
import { normaliseDesign } from '../core/design.js';
import { cylinder, library, presets, spiralEnds } from './support/fixtures.js';

const gcode = (design, printer = defaultPrinter(), onProgress) => emitGcode(design, null, printer, { library, onProgress }).join('');
const moves = (text) => text.split('\n').filter((l) => l.startsWith('G1 '));
const word = (line, letter) => {
  const m = line.match(new RegExp(`\\b${letter}(-?\\d+(?:\\.\\d+)?)`));
  return m ? Number(m[1]) : undefined;
};

const classic = gcode(presets[0]);

test('the header names the design, the draft printer, the profile hash and the design', () => {
  const lines = classic.split('\n');
  assert.equal(lines[0], '; Vasecreator v2');
  assert.equal(lines[1], '; Design: Classic vase');
  assert.equal(lines[2], '; Printer: Generic gantry (draft, not tested on a printer)');
  assert.match(lines[3], /^; Printer profile hash: [0-9a-f]{8}$/);
  const design = lines.find((l) => l.startsWith('; design: '));
  assert.equal(JSON.parse(design.slice(10)).meta.name, 'Classic vase');
  assert.ok(lines.includes(';LAYER_COUNT:34'));
  assert.ok(lines.includes('M83'));
  assert.ok(lines.includes(';LAYER:0') && lines.includes(';LAYER:33') && lines.includes(';Z:170.000'));
  for (const t of ['WALL-OUTER', 'SKIRT', 'PRIME']) assert.ok(lines.includes(`;TYPE:${t}`), t);
  // The Classic vase has no base (#13); a pot with one says so.
  assert.ok(!lines.includes(';TYPE:BASE'));
  assert.ok(gcode(cylinder()).split('\n').includes(';TYPE:BASE'));
});

test('no NaN, no "-0.000", no heater codes, fixed decimals', () => {
  assert.doesNotMatch(classic, /NaN|Infinity|undefined/);
  assert.doesNotMatch(classic, /-0\.0+(?!\d*[1-9])/);
  assert.doesNotMatch(classic, /\bM(104|109|140|190)\b/);
  for (const line of moves(classic)) {
    for (const m of line.matchAll(/([XYZEF])(-?[\d.]+)/g)) {
      const digits = m[2].split('.')[1]?.length ?? 0;
      assert.equal(digits, { X: 3, Y: 3, Z: 3, E: 5, F: 0 }[m[1]], line);
    }
  }
});

test('the same design gives byte-identical G-code', () => {
  assert.equal(gcode(presets[0]), classic);
  assert.equal(gcode(presets[1]), gcode(presets[1]));
});

test('relative E is never negative and Z only climbs while printing', () => {
  let z = 0;
  let printing = false;
  for (const line of moves(classic)) {
    const e = word(line, 'E');
    const nz = word(line, 'Z');
    if (nz !== undefined) z = nz;
    if (line.includes(' X') && e !== undefined && !line.startsWith('G1 E')) printing = true;
    if (e !== undefined) assert.ok(e >= 0, line);
    if (printing && e !== undefined && nz !== undefined) assert.ok(nz >= z - 1e-9);
  }
});

test('absolute E increases and matches the relative total', () => {
  const printer = defaultPrinter();
  printer.extrusion.eMode = 'absolute';
  const text = gcode(presets[2], printer);
  assert.ok(text.split('\n').includes('M82'));
  let last = 0;
  for (const line of moves(text)) {
    const e = word(line, 'E');
    if (e === undefined) continue;
    assert.ok(e > last, line);
    last = e;
  }
  let sum = 0;
  for (const line of moves(gcode(presets[2]))) sum += word(line, 'E') ?? 0;
  assert.ok(Math.abs(sum - last) < 1e-4, `relative sum ${sum} vs absolute ${last}`);
});

test('E follows the bead volume', () => {
  // A straight 100 mm bead of 3 × 1.5 mm on a 3.1 mm feed.
  const area = beadAreaMm2(3, 1.5);
  assert.ok(Math.abs(area - ((3 - 1.5) * 1.5 + (Math.PI * 1.5 * 1.5) / 4)) < 1e-12);
  const text = gcode(cylinder());
  const first = moves(text).find((l) => l.includes(' X') && l.includes(' E'));
  assert.ok(first);
  const perMm = area / ((Math.PI * 3.1 * 3.1) / 4);
  assert.ok(perMm > 0.5 && perMm < 0.6);
});

// The moves with clay of each layer, read back from the G-code: where each
// starts and ends, its E and the ;TYPE it is under.
function layerMoves(text) {
  const layers = [];
  let layer = null;
  let type = '';
  let x = NaN, y = NaN, z = NaN;
  for (const line of text.split('\n')) {
    if (line.startsWith(';LAYER:')) layers.push(layer = []);
    else if (line.startsWith(';TYPE:')) type = line.slice(6);
    else if (line.startsWith('G1 ')) {
      const nx = word(line, 'X') ?? x;
      const ny = word(line, 'Y') ?? y;
      const nz = word(line, 'Z') ?? z;
      const e = word(line, 'E');
      if (layer && e > 0 && (nx !== x || ny !== y)) layer.push({ x0: x, y0: y, z0: z, x1: nx, y1: ny, z1: nz, e, type });
      x = nx;
      y = ny;
      z = nz;
    }
  }
  return layers;
}

test('with Spiral ends E per mm follows the gap under the bead off the wall\'s body, outer and inner wall, and is a full bead on the body (D113)', () => {
  const printer = defaultPrinter();
  const feed = printer.extrusion.feedDiameterMm;
  const twoWalls = spiralEnds(presets[0]);
  twoWalls.finish.walls = 2;
  const pots = [['Classic vase', spiralEnds(presets[0])], ['plain cylinder', spiralEnds(cylinder())], ['Classic vase, two walls', twoWalls]].map(([name, d]) => [name, d, gcode(d)]);
  for (const [name, design, text] of pots) {
    const d = normaliseDesign(design);
    const m = createWallModel(d, library);
    const h = d.layers.layerHeightMm;
    const w = d.layers.beadWidthMm;
    // E per mm of a full bead, as the writer works it out.
    const full = (beadAreaMm2(w, h) * printer.extrusion.eScale) / ((Math.PI * feed * feed) / 4);
    const layers = layerMoves(text);
    const L = layers.length;
    const first = Math.max(d.base.layers, 1);
    // Off the body, and on its first layer, the bead follows the gap (toolpath.js).
    const follows = (k) => k > first && (!onBody(m, k) || !onBody(m, k - 1));
    const length = (mv) => Math.hypot(mv.x1 - mv.x0, mv.y1 - mv.y0, mv.z1 - mv.z0);
    const share = (mv) => mv.e / length(mv) / full;
    // The pot's axis on the bed, and the angle round it.
    const cx = printer.machine.bedWidthMm / 2, cy = printer.machine.bedDepthMm / 2;
    const angle = (x, y) => Math.atan2(y - cy, x - cx);
    // The height of the outer wall under angle a: the layer below's moves
    // that run forward across it, and this layer's first (the step onto a
    // seam that moved on, at the height where the layer below ended).
    const below = (k, a) => {
      const under = layers[k - 1].filter((mv) => mv.type === 'WALL-OUTER');
      const own = layers[k][0].type === 'WALL-OUTER' ? layers[k][0] : null;
      let top = -Infinity;
      for (const mv of own ? [...under, own] : under) {
        const a0 = angle(mv.x0, mv.y0);
        const span = (((angle(mv.x1, mv.y1) - a0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        const da = (((a - a0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        if (span > Math.PI || da > span + 1e-9) continue;
        top = Math.max(top, mv.z0 + (span > 0 ? da / span : 0) * (mv.z1 - mv.z0));
      }
      return top;
    };
    let grown = 0;
    let followed = 0;
    let inner = 0;
    for (let k = 0; k < L; k++) {
      const start = layers[k][0];
      const innerBelow = k > 0 ? layers[k - 1].find((mv) => mv.type === 'WALL-INNER') : null;
      for (const mv of layers[k]) {
        if (length(mv) < 0.5) continue;
        if (mv.type === 'BASE') {
          assert.ok(Math.abs(share(mv) - printer.extrusion.baseFlow) < 0.005, `${name}, layer ${k}: the base's flow`);
        } else if (mv.type === 'WALL-OUTER' && k === first) {
          // The growing bead sits on the flat layer under it: its height is its middle's height above that.
          const height = (mv.z0 + mv.z1) / 2 - first * h;
          assert.ok(Math.abs(share(mv) - height / h) < 0.02, `${name}, layer ${k}: E for ${share(mv).toFixed(3)} of a bead on a bead ${(height / h).toFixed(3)} h high`);
          grown += 1;
        } else if (mv.type === 'WALL-OUTER' && follows(k)) {
          if (Math.hypot((mv.x0 + mv.x1) / 2 - start.x0, (mv.y0 + mv.y1) / 2 - start.y0) < w) continue;
          const gap = (mv.z0 - below(k, angle(mv.x0, mv.y0)) + mv.z1 - below(k, angle(mv.x1, mv.y1))) / 2;
          if (!(gap < Infinity)) continue;
          assert.ok(Math.abs(share(mv) - gap / h) < 0.03, `${name}, layer ${k}: E for ${share(mv).toFixed(3)} of a bead on a gap of ${(gap / h).toFixed(3)} h`);
          followed += 1;
        } else if (mv.type === 'WALL-OUTER') {
          assert.ok(Math.abs(share(mv) - 1) < 0.005, `${name}, layer ${k}: E for ${share(mv).toFixed(3)} of a full bead on the body`);
        } else if (mv.type === 'WALL-INNER' && innerBelow && mv.z0 === mv.z1) {
          // The inner loop is level where the outer wall ended: its bead is the climb from the loop below.
          const gap = mv.z0 - innerBelow.z0;
          assert.ok(Math.abs(share(mv) - gap / h) < 0.005, `${name}, layer ${k}: E for ${share(mv).toFixed(3)} of an inner bead on a gap of ${(gap / h).toFixed(3)} h`);
          inner += 1;
        }
      }
    }
    assert.ok(grown > 20 && followed > 200, `${name}: ${grown} growing and ${followed} gap-following beads read`);
    if (name.endsWith('two walls')) assert.ok(inner > 1000, `${name}: ${inner} inner beads read`);
  }
});

test('with Planar E per mm is a full bead on every wall layer, outer and inner wall, but over the first wall layer\'s ramp, where it follows the bead\'s height (D129)', () => {
  const printer = defaultPrinter();
  const feed = printer.extrusion.feedDiameterMm;
  const twoWalls = structuredClone(presets[0]);
  twoWalls.finish.walls = 2;
  for (const [name, design, text] of [['Classic vase', presets[0], classic], ['plain cylinder', cylinder(), gcode(cylinder())], ['Classic vase, two walls', twoWalls, gcode(twoWalls)]]) {
    const d = normaliseDesign(design);
    const h = d.layers.layerHeightMm;
    const full = (beadAreaMm2(d.layers.beadWidthMm, h) * printer.extrusion.eScale) / ((Math.PI * feed * feed) / 4);
    const layers = layerMoves(text);
    const first = Math.max(d.base.layers, 1);
    let ramp = 0;
    let beads = 0;
    for (let k = first; k < layers.length; k++) {
      for (const mv of layers[k]) {
        const length = Math.hypot(mv.x1 - mv.x0, mv.y1 - mv.y0, mv.z1 - mv.z0);
        if (length < 0.5 || !['WALL-OUTER', 'WALL-INNER', 'CONNECTOR'].includes(mv.type)) continue;
        const share = mv.e / length / full;
        if (k === first && mv.type === 'WALL-OUTER' && mv.z0 < (first + 1) * h - 1e-3) {
          // The ramp's bead sits on the flat layer: its height is its middle's height above that.
          const height = (mv.z0 + mv.z1) / 2 - first * h;
          assert.ok(Math.abs(share - height / h) < 0.02, `${name}: E for ${share.toFixed(3)} of a bead on a bead ${(height / h).toFixed(3)} h high`);
          ramp += 1;
        } else {
          assert.ok(Math.abs(share - 1) < 0.005, `${name}, layer ${k}: E for ${share.toFixed(3)} of a full bead (${mv.type})`);
          beads += 1;
        }
      }
    }
    assert.ok(ramp > 0 && beads > 1000, `${name}: ${ramp} beads on the ramp, ${beads} full beads read`);
  }
});


test('the origin maps the centred part onto the bed', () => {
  const xs = (text) => moves(text).map((l) => word(l, 'X')).filter((x) => x !== undefined && !Number.isNaN(x));
  const front = xs(gcode(cylinder()));
  const printer = defaultPrinter();
  printer.machine.origin = 'centre';
  const centre = xs(gcode(cylinder(), printer));
  const mid = (v) => (Math.max(...v) + Math.min(...v)) / 2;
  assert.ok(Math.abs(mid(front.slice(10)) - 150) < 1 && Math.abs(mid(centre.slice(10))) < 1);
});

test('short layers slow down, then dwell for the rest of the minimum layer time', () => {
  const text = gcode(cylinder({ radius: 8, height: 15 }));
  assert.match(text, /\nG4 P\d+\n/);
  const feeds = moves(text).filter((l) => l.includes(' E') && l.includes(' X')).map((l) => word(l, 'F')).filter(Boolean);
  assert.ok(feeds.every((f) => f >= 8 * 60 - 1e-9));
  assert.ok(feeds.some((f) => f < 25 * 60));
});

test('each layer\'s ;Z:, a refill\'s {layer_z} and the end\'s are the layer\'s top, (k + 1)·h, wherever its bead ends (D113)', () => {
  // The last layers climb 1.17 h a lap to meet the level top (D113), so the
  // path's heights there run ahead of the layer count; the comments and the
  // templates keep the layer's own top, as every height people read does.
  const printer = normalisePrinter({ reservoirMl: 60, templates: { refill: '; refill at {layer_z}\n{pause_cmd}', end: '; ended at {layer_z}' } });
  const lines = gcode(presets[0], printer).split('\n');
  const h = presets[0].layers.layerHeightMm;
  let k = -1;
  let refills = 0;
  for (const line of lines) {
    if (line.startsWith(';LAYER:')) k = Number(line.slice(7));
    if (line.startsWith(';Z:')) assert.equal(line, `;Z:${((k + 1) * h).toFixed(3)}`, `layer ${k}`);
    const at = line.match(/^; refill at (.*)$/);
    if (at) {
      // The pause comes before the layer's own comment; {layer_z} is the top of the layer it starts.
      assert.equal(at[1], ((k + 2) * h).toFixed(3), `refill after layer ${k}`);
      refills++;
    }
  }
  assert.equal(k, 33);
  assert.ok(refills > 0);
  assert.ok(lines.includes('; ended at 170.000'));
});

test('a refill pause goes in at a layer start with the firmware pause command', () => {
  for (const [firmware, cmd] of [['marlin', 'M0'], ['rrf', 'M226'], ['klipper', 'PAUSE']]) {
    const printer = defaultPrinter();
    printer.machine.firmware = firmware;
    printer.reservoirMl = 60;
    printer.speeds.minLayerTimeS = 0;
    const text = gcode(presets[0], printer);
    const lines = text.split('\n');
    const at = lines.indexOf(cmd);
    assert.ok(at > 0, firmware);
    assert.match(lines.slice(at - 3, at).join('\n'), /; Refill 1 of \d/);
    const layer = lines.slice(at, at + 8).findIndex((l) => l.startsWith(';LAYER:'));
    assert.ok(layer > 0);
    // The template moved the head at speeds of its own: the first bead after it writes every word again.
    assert.match(lines.slice(at + layer).find((l) => l.startsWith('G1 ')), /^G1 X\S+ Y\S+ Z\S+ E\S+ F\S+$/);
  }
});

test('the reservoir is never drawn past its usable share between refills', () => {
  // An 8 mm by 5 mm bead takes about 40 ml a layer of this pot.
  for (const ml of [100, 150, 250]) {
    const printer = defaultPrinter();
    printer.reservoirMl = ml;
    const text = gcode(presets[0], printer);
    const feedArea = (Math.PI * 3.1 * 3.1) / 4;
    const usableE = (ml * 1000 * printer.usableFraction) / feedArea;
    let e = 0;
    let pauses = 0;
    for (const line of text.split('\n')) {
      if (line === 'M0') {
        assert.ok(e <= usableE + 1e-3, `${ml} ml: ${(e * feedArea / 1000).toFixed(1)} ml used before pause ${pauses + 1}`);
        e = 0;
        pauses++;
      }
      if (line.startsWith('G1 ')) e += word(line, 'E') ?? 0;
    }
    assert.ok(e <= usableE + 1e-3, `${ml} ml after the last pause`);
    assert.ok(pauses > 0);
  }
});

test('a pause comes before the first layer that would take the clay past the usable share, to the mm³', () => {
  // The clay laid before each layer, and at the end: the prime, the skirt, and every bead with its flow.
  const feedArea = (Math.PI * 3.1 * 3.1) / 4;
  const used = [];
  let e = 0;
  for (const line of [...gcode(cylinder()).split('\n'), ';LAYER:']) {
    if (line.startsWith(';LAYER:')) used.push(e * feedArea);
    if (line.startsWith('G1 ')) e += word(line, 'E') ?? 0;
  }
  const pausesAt = (mm3) => {
    const lines = gcode(cylinder(), normalisePrinter({ reservoirMl: mm3 / 1000, usableFraction: 1 })).split('\n');
    return lines.slice(lines.indexOf('M0')).find((l) => l.startsWith(';LAYER:'));
  };
  for (const k of [1, 2, 3, 4, 5, 9]) {
    assert.equal(pausesAt(used[k + 1] - 1), `;LAYER:${k}`, `a mm³ short for layer ${k}`);
    assert.equal(pausesAt(used[k + 1] + 1), `;LAYER:${k + 1}`, `a mm³ to spare after layer ${k}`);
  }
});

test('the first travel writes X and Y in full after a template\'s own {prime}, which may have parked anywhere', () => {
  const travel = (printer) => {
    const lines = gcode(presets[0], normalisePrinter(printer)).split('\n');
    return lines[lines.indexOf(';TYPE:SKIRT') + 1];
  };
  const [x, y] = ['X', 'Y'].map((letter) => word(travel(), letter));
  for (const prime of [{ parkX: x - 150 }, { parkY: y - 150 }]) {
    const after = travel({ prime, templates: { start: 'G28\n{prime}' } });
    assert.deepEqual([word(after, 'X'), word(after, 'Y')], [x, y]);
  }
  // After the writer's own prime the nozzle is at the park point.
  assert.equal(word(travel({ prime: { parkX: x - 150 } }), 'X'), undefined);
  assert.equal(word(travel({ prime: { parkY: y - 150 } }), 'Y'), undefined);
  // It goes at the lift's height, and from a low park point at the first bead's.
  assert.equal(word(travel(), 'Z'), undefined);
  assert.equal(word(travel({ prime: { parkZ: 2, liftMm: 0 } }), 'Z'), presets[0].layers.layerHeightMm);
});

test('a G92 E0 in a template restarts E, after its own prime too', () => {
  const firstE = (printer) => {
    const lines = gcode(cylinder(), printer).split('\n');
    const at = lines.findIndex((l) => l.startsWith(';TYPE:SKIRT'));
    return word(lines.slice(at).find((l) => / X.* E/.test(l)), 'E');
  };
  const plain = defaultPrinter();
  plain.extrusion.eMode = 'absolute';
  const expected = firstE(plain) - word(gcode(cylinder(), plain).split('\n').find((l) => l.startsWith('G1 E')), 'E');
  for (const eMode of ['absolute', 'relative']) {
    for (const start of ['G21\nG90\n{e_mode_cmd}\nG28\nG92 E0\n{prime}\nG92 E0', 'G21\nG90\n{e_mode_cmd}\nG28\n{prime}']) {
      const printer = defaultPrinter();
      printer.extrusion.eMode = eMode;
      printer.templates.start = start;
      // The prime happened in the template, then E was reset: the skirt starts from zero.
      assert.ok(Math.abs(firstE(printer) - expected) < 1e-4, `${eMode} ${start}`);
    }
  }
});

test('moves without clay never climb faster than the Z speed', () => {
  for (const d of [presets[0], cylinder({ baseLayers: 4 }), { ...structuredClone(presets[0]), form: { ...presets[0].form, plan: { footprint: 'circle', depthRatio: 0.6, cornerRounding: 0 } } }]) {
    let x = 0, y = 0, z = 0;
    for (const line of moves(gcode(d))) {
      const nx = word(line, 'X') ?? x;
      const ny = word(line, 'Y') ?? y;
      const nz = word(line, 'Z') ?? z;
      const f = word(line, 'F');
      if (f !== undefined) var feed = f;
      if (word(line, 'E') === undefined && nz > z) {
        const length = Math.hypot(nx - x, ny - y, nz - z);
        assert.ok(((nz - z) / length) * feed <= 600 * 1.01, line);
      }
      x = nx;
      y = ny;
      z = nz;
    }
  }
});

test('V16: heater codes and unknown placeholders block the export', () => {
  const heater = defaultPrinter();
  heater.templates.start = 'G28\nM104 S200';
  assert.throws(() => gcode(cylinder(), heater), GcodeError);
  const unknown = defaultPrinter();
  unknown.templates.end = 'G28 {nope}';
  assert.throws(() => gcode(cylinder(), unknown), /Unknown placeholder \{nope\}/);
  // Known, but nothing this template can give.
  for (const [name, key] of [['end', 'prime'], ['end', 'resume_x'], ['start', 'layer_z'], ['start', 'refill_index']]) {
    const misplaced = defaultPrinter();
    misplaced.templates[name] = `{${key}}`;
    assert.throws(() => gcode(cylinder(), misplaced), { name: 'GcodeError', message: `The placeholder {${key}} can't be used in the ${name} G-code` });
  }
  // A heater code in a comment is fine.
  const comment = defaultPrinter();
  comment.templates.start += '\n; never send M104 here';
  assert.doesNotThrow(() => gcode(cylinder(), comment));
});

test('progress runs to 1', () => {
  const seen = [];
  gcode(cylinder(), defaultPrinter(), (f) => seen.push(f));
  assert.equal(seen.at(-1), 1);
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] > seen[i - 1]);
});

test('a print result from computePrint is reused', () => {
  const d = cylinder();
  const print = computePrint(d, { library });
  assert.equal(emitGcode(d, print, defaultPrinter(), { library }).join(''), gcode(d));
});

test('the profile hash is FNV-1a and ignores key order', () => {
  assert.equal(fnv1a(''), '811c9dc5');
  assert.equal(fnv1a('a'), 'e40c292c');
  const p = defaultPrinter();
  const shuffled = Object.fromEntries(Object.entries(p).reverse());
  assert.equal(profileHash(normalisePrinter(shuffled)), profileHash(p));
});

// Golden files (research §8.5): a change to the output needs UPDATE_GOLDEN=1
// and a look at the diff. Every preset has one, named by its id
// ('preset:classic-vase@1' → classic-vase.gcode), so between them they guard
// the Morph, the Gentle and Angular curves, a sharp point and an oval as
// well as the first three's features.
const goldens = [
  ['plain-cylinder', cylinder()],
  // The infill other than the spiral, with a hole in the floor.
  ['plain-cylinder-lines', { ...cylinder(), base: { ...cylinder().base, pattern: 'lines', hole: { diameter: 12 } } }],
  ...presets.map((p) => [p.meta.id.replace(/^preset:|@\d+$/g, ''), p]),
];
// With Spiral ends (D129) each prints as it did before Planar became the
// standard, byte for byte but for the design line, which names the seam
// style and the design version: golden/spiral-ends/ holds those.
for (const [name, design] of goldens) for (const dir of ['', 'spiral-ends/']) {
  test(`golden: ${dir}${name}`, () => {
    const file = new URL(`./golden/${dir}${name}.gcode`, import.meta.url);
    const text = dir ? gcode(spiralEnds(design)) : name === 'classic-vase' ? classic : gcode(design);
    if (process.env.UPDATE_GOLDEN === '1' || !existsSync(file)) {
      writeFileSync(file, text);
      return;
    }
    const expected = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    if (text !== expected) {
      const a = text.split('\n');
      const b = expected.split('\n');
      const i = a.findIndex((line, k) => line !== b[k]);
      assert.fail(`${dir}${name}.gcode differs at line ${i + 1}:\n  got      ${a[i]}\n  expected ${b[i]}\nRun UPDATE_GOLDEN=1 npm test after checking the change.`);
    }
  });
}

// A tiny Marlin model of the modes: G90/G91 also set the E mode there.
function marlinModes(text) {
  let absolute = true;
  let eAbsolute = true;
  const states = [];
  for (const line of text.split('\n')) {
    const code = line.split(';')[0].trim().toUpperCase();
    if (code === 'G90') absolute = eAbsolute = true;
    else if (code === 'G91') absolute = eAbsolute = false;
    else if (code === 'M82') eAbsolute = true;
    else if (code === 'M83') eAbsolute = false;
    else if (/^G1 .*E/.test(code)) states.push({ absolute, eAbsolute, line });
  }
  return states;
}

test('templates that switch G90/G91 or the E mode never leave the print in the wrong mode', () => {
  const templates = [
    { refill: 'G91\nG1 Z10 F600\nG90\nG1 X{park_x} Y{park_y} F{travel_f}\n{pause_cmd}\n{prime}' },
    { refill: 'G91\nG1 Z10 F600\n{pause_cmd}' },
    { refill: 'g91\nG1 Z10 F600\n{pause_cmd}' },
    { start: 'G28\nM83' },
    { start: 'G28 ; then G90 and M83' },
    { start: 'G90\n{e_mode_cmd}\nM82\nG28' },
    { start: '{prime}\nG28' },
  ];
  for (const t of templates) {
    for (const eMode of ['relative', 'absolute']) {
      const printer = normalisePrinter({ reservoirMl: 0.5, extrusion: { eMode }, templates: { ...defaultPrinter().templates, ...t } });
      for (const s of marlinModes(gcode(cylinder(), printer))) {
        assert.ok(s.absolute, `${JSON.stringify(t)}: ${s.line}`);
        assert.equal(s.eAbsolute, eMode === 'absolute', `${JSON.stringify(t)} ${eMode}: ${s.line}`);
      }
    }
  }
});

test('the default templates come out exactly as before (no extra mode lines)', () => {
  const lines = classic.split('\n');
  const start = lines.indexOf('G21');
  assert.deepEqual(lines.slice(start, start + 6), ['G21', 'G90', 'M83', 'G28', 'G92 E0', ';TYPE:PRIME']);
  const refilled = gcode(presets[0], normalisePrinter({ reservoirMl: 100 })).split('\n');
  const at = refilled.indexOf('M0');
  assert.deepEqual(refilled.slice(at - 3, at + 5).map((l) => l.match(/^(; Refill 1|;LAYER:|G1 [XZE]|M0)/)?.[0] ?? l),
    ['; Refill 1', 'G1 Z', 'G1 X', 'M0', 'G1 E', 'G1 X', 'G1 Z', ';LAYER:']);
});

test('V16: G92 other than G92 E0, {prime} inside a line and padded heater codes are refused', () => {
  for (const [key, text] of [
    ['start', 'G28\nG92 X0 Y0'], ['refill', 'g92'], ['refill', 'G92 E5'], ['end', 'G92 Z0'],
    ['start', 'G1 X10 {prime}'], ['start', 'M0104 S0'], ['start', ' m109 S0'], ['end', 'm140'],
  ]) {
    const printer = defaultPrinter();
    printer.templates[key] = text;
    assert.throws(() => gcode(cylinder(), printer), GcodeError, text);
  }
  const ok = defaultPrinter();
  ok.templates.refill = `G92 E0.0 ; reset\n${ok.templates.refill}`;
  assert.doesNotThrow(() => gcode(cylinder(), ok));
});

test('a refill template that does not resume still comes back over the top onto the seam', () => {
  const printer = normalisePrinter({ reservoirMl: 0.5, templates: { refill: '{pause_cmd}' } });
  const lines = gcode(cylinder(), printer).split('\n');
  const at = lines.indexOf('M0');
  assert.ok(at > 0);
  const [lift, over, down] = lines.slice(at + 1, at + 4);
  const z = word(lines.slice(0, at).filter((l) => / Z/.test(l)).at(-1), 'Z');
  assert.ok(word(lift, 'Z') >= z + 5, lift);
  assert.ok(word(over, 'X') !== undefined && word(over, 'Y') !== undefined && word(over, 'E') === undefined, over);
  assert.equal(word(down, 'Z'), z);
});

test('no move goes below the printed height, and the end and refill lifts clear the rim', () => {
  const printer = normalisePrinter({ reservoirMl: 0.5, end: { liftMm: 0 }, prime: { parkZ: 0, liftMm: 0 } });
  assert.equal(printer.end.liftMm, 5);
  assert.equal(printer.prime.parkZ, 2);
  const text = gcode(presets[0], printer);
  let z = NaN;
  let top = -Infinity;
  let parked = 0;
  for (const line of text.split('\n')) {
    z = word(line, 'Z') ?? z;
    if (/^G1 [XY].* E/.test(line)) top = Math.max(top, z);
    else if (line.startsWith('G1 ') && top > -Infinity) assert.ok(z >= top - 1e-9, line);
    if (line === 'M0') { parked++; assert.ok(z >= top + 5 - 1e-9, `refill park at ${z}, print at ${top}`); }
  }
  assert.ok(parked > 0);
  const end = text.split('\n');
  const homing = end.indexOf('G28 X Y');
  assert.ok(word(end.slice(0, homing).filter((l) => / Z/.test(l)).at(-1), 'Z') >= top + 5);
});

test('with Planar the end wipe runs on along the path the top layer stopped short of, then along the start of the last layer: end.wipeMm, or to the path\'s end (D129)', () => {
  const reachesEnd = [];
  for (const [name, design, wipeMm] of [
    ['Classic vase', presets[0], 10], ['Classic vase, a 40 mm wipe', presets[0], 40], ['plain cylinder', cylinder(), 10],
    ['plain cylinder, two walls', cylinder({ walls: 2 }), 10], ['small cylinder, a 100 mm wipe', cylinder({ radius: 8 }), 100],
  ]) {
    const printer = normalisePrinter({ end: { wipeMm } });
    const print = computePrint(design, { library, printer });
    const { path, layerStarts, kinds } = print.toolpath.tp;
    const n = path.length / 3;
    const L = layerStarts.length - 1;
    // The path the stop left out, laid on its own: with one wall the top
    // outer loop of the same pot's preview with two walls, which runs whole;
    // with two walls, on a cylinder, the inner loop of the layer below,
    // which runs round the same points.
    let rest;
    if (design.finish.walls === 1) {
      const whole = buildToolpath(normaliseDesign({ ...design, finish: { ...design.finish, walls: 2 } }), library, { walls: 1 }).path;
      assert.deepEqual(whole.subarray(0, 3 * n), path, `${name}: the same path up to the stop`);
      rest = whole.subarray(3 * n);
      for (let k = 2; k < rest.length; k += 3) assert.ok(Math.abs(rest[k] - path[3 * n - 1]) < 1e-9, `${name}: level at the height the path ends`);
    } else {
      const loopStart = (from, to) => from + kinds.subarray(from, to).lastIndexOf(KIND.connector);
      const below = loopStart(layerStarts[L - 2], layerStarts[L - 1]);
      const kept = n - loopStart(layerStarts[L - 1], n);
      for (let k = 0; k < 3 * kept; k++) if (k % 3 < 2) assert.ok(Math.abs(path[3 * (n - kept) + k] - path[3 * below + k]) < 1e-9, `${name}: the same points round`);
      rest = path.subarray(3 * (below + kept), 3 * layerStarts[L - 1]);
    }
    assert.ok(rest.length > 0, name);
    // In plan from the path's end: that, then the last layer from its second point.
    const along = [[path[3 * n - 3], path[3 * n - 2]]];
    for (let k = 0; k < rest.length; k += 3) along.push([rest[k], rest[k + 1]]);
    for (let p = layerStarts[L - 1] + 1; p < n; p++) along.push([path[3 * p], path[3 * p + 1]]);
    const total = along.reduce((sum, [x, y], j) => sum + (j ? Math.hypot(x - along[j - 1][0], y - along[j - 1][1]) : 0), 0);
    // The wipe, read back in the part's frame: the moves after ;TYPE:END, without clay and at the height the path ended, up to the lift.
    const ox = printer.machine.bedWidthMm / 2, oy = printer.machine.bedDepthMm / 2;
    let x = NaN, y = NaN, from = null;
    const wipe = [];
    for (const line of emitGcode(design, print, printer, { library }).join('').split('\n')) {
      if (line === ';TYPE:END') from = [x - ox, y - oy];
      else if (line.startsWith('G1 ')) {
        if (from && word(line, 'Z') !== undefined) break;
        x = word(line, 'X') ?? x;
        y = word(line, 'Y') ?? y;
        if (from) {
          assert.equal(word(line, 'E'), undefined, line);
          wipe.push([x - ox, y - oy]);
        }
      }
    }
    assert.ok(Math.hypot(from[0] - along[0][0], from[1] - along[0][1]) < 0.001, `${name}: the wipe starts where the path ends`);
    // Each move ends on that path, as far along it from the move's start as the move is long.
    let s = 0, before = 0, at = 0;
    let [px, py] = from;
    for (const [qx, qy] of wipe) {
      let on = -1;
      for (let a = before; s < along.length - 1; s++) {
        const [[ax, ay], [bx, by]] = [along[s], along[s + 1]];
        const length = Math.hypot(bx - ax, by - ay);
        const t = length > 0 ? Math.min(Math.max(((qx - ax) * (bx - ax) + (qy - ay) * (by - ay)) / (length * length), 0), 1) : 0;
        if (Math.hypot(ax + t * (bx - ax) - qx, ay + t * (by - ay) - qy) < 0.002) { on = a + t * length; break; }
        before = a += length;
      }
      assert.ok(on >= 0, `${name}: the wipe leaves the path at ${qx.toFixed(3)}, ${qy.toFixed(3)}`);
      assert.ok(Math.abs(on - at - Math.hypot(qx - px, qy - py)) < 0.002, `${name}: a move cuts across the path`);
      [at, px, py] = [on, qx, qy];
    }
    assert.ok(Math.abs(at - Math.min(wipeMm, total)) < 0.002, `${name}: wiped ${at.toFixed(3)} mm of ${total.toFixed(3)}`);
    reachesEnd.push(total < wipeMm);
  }
  assert.deepEqual(reachesEnd, [false, false, false, false, true]);
});

test('a skirt of several loops runs outermost first, so the travel in crosses none of them', () => {
  const printer = normalisePrinter({ skirt: { loops: 3, offsetMm: 10 } });
  const lines = gcode(cylinder(), printer).split('\n');
  const at = lines.indexOf(';TYPE:SKIRT');
  const first = lines[at + 1];
  const x0 = word(first, 'X') - 150;
  assert.ok(Math.abs(x0 - (30 + 10 + 2 * 3)) < 1e-3, first);
});
