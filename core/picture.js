// Pictures for an AI that cannot look at a canvas (co-design slice 2, C83;
// issue #23), made from the toolpath preview itself, so they never wait for
// a browser:
//
//   potView   the pot shaded, from the front, the side (a quarter turn),
//             above or three-quarter, with rulers in mm (core/shade.js draws
//             the beads);
//   wallView  the wall rolled out flat: round the pot from left to right, the
//             height from bottom to top, in and out as dark and light, with
//             the seam drawn in;
//   drawingView  a Pattern's drawing, its tile repeated.
//
// The pot and the wall are colour pictures: everything is a shade of gray
// except the beads that warn (a strong colour) and the notes (a quiet one),
// so a pot without either has no colour at all.
//
// The rulers measure the outside of the clay, as `size` in the answers does
// (the nozzle path is half a bead width inside it): the height from the bed,
// across from the pot's axis.

import { KIND } from './toolpath.js';
import { gridOf } from './bitmap.js';
import { createProfile } from './profile.js';
import { createPlan } from './plan.js';
import { PI, TAU, datan2, radians } from './math.js';
import { cameraOf, drawBeads, extentOf } from './shade.js';
import { drawText, fillBox, line, newRgb, textWidth } from './pixels.js';

/** @typedef {{ width: number, height: number, data: Uint8Array }} Gray one byte per pixel, 0 black … 255 white, rows top-down */
/** @typedef {import('./pixels.js').Rgb} Rgb */

/** The drawing view's longest side. */
export const PICTURE_SIDE = 480;
/** The pot's and the wall's longest side. */
export const VIEW_SIDE = 1000;

/**
 * The shaded views: where the camera stands (azimuth round from +x, −90 is
 * the front; elevation up) and the words at the top of the picture.
 */
export const POT_VIEWS = Object.freeze({
  front: Object.freeze({ azimuthDeg: -90, elevationDeg: 0, title: 'Front' }),
  side: Object.freeze({ azimuthDeg: 0, elevationDeg: 0, title: 'Side, a quarter turn: the front on the left' }),
  top: Object.freeze({ azimuthDeg: -90, elevationDeg: 90, title: 'From above: the front at the bottom' }),
  'three-quarter': Object.freeze({ azimuthDeg: -45, elevationDeg: 25, title: 'Three-quarter: from the front right, above' }),
});

/** Every picture the server draws, by the name get_picture knows it by. */
export const PICTURE_KINDS = Object.freeze([...Object.keys(POT_VIEWS), 'wall', 'pattern']);

// Gray everywhere but the marks. The clay is a little darker than white, so
// its lit side still stands off the paper.
const PAPER = Object.freeze([226, 226, 226]);
const GRID = Object.freeze([208, 208, 208]);
const CLAY = Object.freeze([238, 238, 238]);
const INK = Object.freeze([28, 28, 28]);
const WHITE = Object.freeze([255, 255, 255]);
const BLACK = Object.freeze([0, 0, 0]);
/** The marks: what warns in strong colours (as the app shows them), notes in a quiet one. */
const MARK = Object.freeze({
  error: Object.freeze({ colour: Object.freeze([214, 52, 52]), word: 'Error', name: 'red' }),
  warning: Object.freeze({ colour: Object.freeze([236, 140, 0]), word: 'Warning', name: 'orange' }),
  info: Object.freeze({ colour: Object.freeze([150, 196, 204]), word: 'Note', name: 'pale blue' }),
});
const MARK_ORDER = ['error', 'warning', 'info'];
/** A check's place on the pot in the key's words. */
const MARK_WORDS = Object.freeze({
  overhang: 'leans too far',
  narrow: 'too narrow',
  bed: 'off the printer',
  finePattern: 'too fine to print',
  support: 'the Pattern bridges too far',
  seam: 'seam steps or shifts',
});

// The light comes from the upper left, raking across the pot so the
// Pattern's and the Morph's relief cast light and shade (as the app's key
// light does): picture right, up and towards the viewer.
const LIGHT = Object.freeze([-0.709, 0.574, 0.41]);
const AMBIENT = 0.36;
const DIFFUSE = 0.74;
// Clay set into the wall gets less light than clay that stands out of it,
// so the Pattern and the Morph show even where the light falls square on:
// at the deepest point a quarter less light, at the highest a quarter more.
const RELIEF_SHADE = 0.25;

// Text and margins, in pixels. The tiny font at twice its size reads clearly.
const TEXT = 2;
const LINE_PX = 22;
const PAD = 12;
const LEFT = 84;
const RIGHT = 28;
const BOTTOM = 56;
const MIN_WIDTH = 640;
const MIN_HEIGHT = 360;
/** A label's numbers need this many pixels from the next. */
const LABEL_GAP_Y = 44;
const LABEL_GAP_X = 64;
const RULER_STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000];
/** How long the wall's scale bar is. */
const SCALE_PX = 160;

// Level of detail. A layer drawn thinner than this many pixels is drawn
// with the ones beside it as one thick bead; points closer together along the
// path than STEP_PX are passed over; and no picture draws more than
// POINT_BUDGET points, so the heaviest pot stays quick.
const MIN_LAYER_PX = 2.5;
const STEP_PX = 1.5;
const POINT_BUDGET = 120_000;

const isBead = (k) => k >= KIND.outer && k <= KIND.connector;
const gray = (v) => [v, v, v];
const finite = (v, or) => (Number.isFinite(v) ? v : or);
const positive = (v, or) => (Number.isFinite(v) && v > 0 ? v : or);

/**
 * What every picture of one pot shares, worked out once for several views:
 * the preview, how far each wall point stands in or out of the plain wall,
 * and which beads are marked in colour.
 * @param {object | null} design the normalised design the preview was made from (null: no relief)
 * @param {object} preview a PreviewResult
 */
export function lookOf(design, preview) {
  return { preview, relief: reliefOf(design, preview), marks: marksOf(preview) };
}

/**
 * How far each outer wall point stands out of (+) or into (−) the same pot
 * without its Pattern and Morph, in mm: its distance from the axis minus the
 * plain wall's at that angle and height (the profile's radius on the
 * footprint, turned by the twist). Every displacement is along the radius
 * (core/toolpath.js), so this is exactly what the Pattern and the Morph add.
 * Other points stand at 0. `values` is null when there is nothing to show.
 * @returns {{ values: Float32Array | null, most: number }}
 */
export function reliefOf(design, preview) {
  if (!design || (!design.pattern && !design.form?.morph)) return { values: null, most: 0 };
  const pos = preview.positions, kinds = preview.kinds;
  const n = Math.min(kinds.length, Math.floor(pos.length / 3));
  const profile = createProfile(design.form.profile);
  const unit = polarTable(createPlan(design.form.plan));
  const twistPerMm = radians(design.form.twist?.degrees ?? 0) / design.form.height;
  const rMin = 2 * design.layers.beadWidthMm;
  const values = new Float32Array(n);
  let most = 0;
  let lastZ = NaN, lastR = 0;
  for (let i = 0; i < n; i++) {
    if (kinds[i] !== KIND.outer) continue;
    const x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2];
    if (z !== lastZ) { lastZ = z; lastR = profile.at(z); }
    const plain = Math.max(rMin, lastR * unitRadius(unit, datan2(y, x) - twistPerMm * z));
    const v = Math.sqrt(x * x + y * y) - plain;
    values[i] = v;
    if (Math.abs(v) > most) most = Math.abs(v);
  }
  return { values, most };
}

// The footprint's radius at r = 1 by polar angle, one entry a 1/1024 turn:
// the outline is star-shaped about the axis (core/plan.js).
const POLAR_STEPS = 1024;
function polarTable(plan) {
  const table = new Float64Array(POLAR_STEPS);
  const at = new Float64Array(2);
  for (let j = 0; j < POLAR_STEPS; j++) {
    plan.unitPoint(plan.uAtAngle((TAU * j) / POLAR_STEPS), at);
    table[j] = Math.sqrt(at[0] * at[0] + at[1] * at[1]);
  }
  return table;
}

function unitRadius(table, angle) {
  const f = (angle / TAU - Math.floor(angle / TAU)) * POLAR_STEPS;
  const j = Math.floor(f) % POLAR_STEPS;
  const t = f - Math.floor(f);
  return table[j] + (table[(j + 1) % POLAR_STEPS] - table[j]) * t;
}

/**
 * The checks that mark beads, and which bits each colour takes, from the
 * preview's own warnings: a check marks its beads when it has a bit and is
 * an error, a warning or a note.
 * @returns {{ list: { id: string, severity: string, bit: number, message: string, colour: string }[], masks: Record<string, number> }}
 */
export function marksOf(preview) {
  const list = [];
  const masks = { error: 0, warning: 0, info: 0 };
  for (const w of preview.warnings ?? []) {
    if (!(w.bit > 0) || !Object.hasOwn(MARK, w.severity)) continue;
    list.push({ id: w.id, severity: w.severity, bit: w.bit, message: w.message, colour: MARK[w.severity].name });
    masks[w.severity] |= w.bit;
  }
  list.sort((a, b) => MARK_ORDER.indexOf(a.severity) - MARK_ORDER.indexOf(b.severity));
  return { list, masks };
}

/** The colour of a bead with these issue bits: the strongest mark it has, else the clay's. */
function markOf(bits, masks) {
  if (!bits) return null;
  if (bits & masks.error) return MARK.error.colour;
  if (bits & masks.warning) return MARK.warning.colour;
  if (bits & masks.info) return MARK.info.colour;
  return null;
}

/** The key's lines: one per colour on the pot, naming its checks. */
function keyLinesOf(marks) {
  const lines = [];
  for (const severity of MARK_ORDER) {
    const ids = [...new Set(marks.list.filter((m) => m.severity === severity).map((m) => m.id))];
    if (!ids.length) continue;
    lines.push({ colour: MARK[severity].colour, text: `${MARK[severity].word}: ${ids.map((id) => MARK_WORDS[id] ?? id).join(', ')}` });
  }
  return lines;
}

/**
 * Where a pot lands in one of POT_VIEWS, in mm along the picture's across
 * and up (the outside of the clay, its least and most each way), and the
 * lines its key takes.
 * @returns {{ minX: number, maxX: number, minY: number, maxY: number, keyLines: number }}
 */
export function frameOf(look, view) {
  const spec = POT_VIEWS[view];
  if (!spec) throw new TypeError(`no view called ${view}`);
  const overhead = spec.elevationDeg >= 90;
  const keyLines = keyLinesOf(look.marks).length;
  const ext = extentOf(safePreview(look.preview), cameraOf(spec.azimuthDeg, spec.elevationDeg));
  if (ext.count === 0) return { minX: -50, maxX: 50, minY: overhead ? -50 : 0, maxY: overhead ? 50 : 100, keyLines };
  const { minX, maxX, minY, maxY } = ext;
  return { minX, maxX, minY, maxY, keyLines };
}

/**
 * The pot shaded, seen from one of POT_VIEWS, with rulers in mm. It fills
 * the picture; with `frame` (frameOf, or several pots' frames together) it
 * is drawn at that frame's scale and place instead, so pots can be compared
 * pixel for pixel.
 * @param {ReturnType<typeof lookOf>} look
 * @param {keyof typeof POT_VIEWS} view
 * @returns {Rgb}
 */
export function potView(look, view, { side = VIEW_SIDE, frame = null } = {}) {
  const spec = POT_VIEWS[view];
  if (!spec) throw new TypeError(`no view called ${view}`);
  const preview = safePreview(look.preview);
  const cam = cameraOf(spec.azimuthDeg, spec.elevationDeg);
  const overhead = spec.elevationDeg >= 90;
  const ext = frame ?? frameOf(look, view);
  const key = keyLinesOf(look.marks);
  const top = PAD + LINE_PX * (2 + Math.max(key.length, ext.keyLines ?? 0)) + PAD;
  const spanX = Math.max(ext.maxX - ext.minX, 1), spanY = Math.max(ext.maxY - ext.minY, 1);
  const scale = Math.min((side - LEFT - RIGHT) / spanX, (side - top - BOTTOM) / spanY);
  const width = Math.min(side, Math.max(MIN_WIDTH, Math.ceil(spanX * scale) + LEFT + RIGHT));
  const height = Math.min(side, Math.max(MIN_HEIGHT, Math.ceil(spanY * scale) + top + BOTTOM));
  const boxW = width - LEFT - RIGHT, boxH = height - top - BOTTOM;
  // The pixel the axis at the bed lands on.
  const ox = LEFT + (boxW - spanX * scale) / 2 - ext.minX * scale;
  const oy = top + (boxH - spanY * scale) / 2 + ext.maxY * scale;
  const img = newRgb(width, height, PAPER);
  const depth = new Float32Array(width * height).fill(Infinity);

  // Where a height and a distance across land, and the rulers' marks.
  const upZ = cam.up[2];
  const rowOfZ = (z) => oy - z * upZ * scale;
  const colOfX = (x) => ox + x * scale;
  const rowOfY = (y) => oy - y * scale;
  const potLeft = colOfX(ext.minX), potRight = colOfX(ext.maxX);
  const potTop = oy - ext.maxY * scale, potBottom = oy - ext.minY * scale;
  const across = rulerSteps(scale, LABEL_GAP_X);
  const upward = rulerSteps(overhead ? scale : scale * upZ, LABEL_GAP_Y);
  const heightMm = Math.max(0, finite(preview.size?.heightMm, 0));

  // A faint grid behind the pot at the labelled marks, so a height or a
  // width can be read across the picture. Not in the three-quarter view,
  // where it would only hold at the axis.
  if (spec.elevationDeg === 0 || overhead) {
    for (const x of marksWithin(ext.minX, ext.maxX, across.label)) line(img, colOfX(x), potTop, colOfX(x), potBottom, GRID);
    const ys = overhead ? marksWithin(ext.minY, ext.maxY, upward.label) : marksWithin(0, heightMm, upward.label);
    for (const v of ys) {
      const r = overhead ? rowOfY(v) : rowOfZ(v);
      line(img, potLeft, r, potRight, r, GRID);
    }
  }

  const { keep, stack } = keepMask(preview, cam, scale);
  // A layer only a few pixels high is drawn as a box and lit nearly flat
  // (as the app's renderer eases its relief off, render/beads.js).
  const layerPx = preview.layerHeightMm * stack * scale * Math.max(Math.abs(cam.up[2]), 0.05);
  const ring = preview.beadWidthMm * scale < 8 || layerPx < 5 ? 4 : 8;
  const detail = Math.max(0.1, Math.min(1, (layerPx - 1) / 4));
  const masks = look.marks.masks;
  const issues = preview.issues;
  const relief = look.relief?.values ?? null;
  const reach = reliefReach(look.relief);
  drawBeads(img, depth, preview, {
    cam, scale, ox, oy, light: worldLight(cam), ambient: AMBIENT, diffuse: DIFFUSE, keep, stack, ring, detail,
    colourOf: (i) => markOf(issues?.[i] ?? 0, masks) ?? CLAY,
    shadeOf: relief && reach > 0 ? (i) => 1 + RELIEF_SHADE * Math.max(-1, Math.min(1, relief[i] / reach)) : null,
  });

  // The rulers: up the left side and along the bottom.
  const rulerX = Math.round(potLeft) - 14;
  if (overhead) {
    verticalRuler(img, rulerX, ext.minY, ext.maxY, upward, rowOfY);
  } else {
    verticalRuler(img, rulerX, 0, heightMm, upward, rowOfZ);
  }
  horizontalRuler(img, Math.round(potBottom) + 10, ext.minX, ext.maxX, across, colOfX);

  drawText(img, PAD, PAD, spec.title, INK, { scale: TEXT });
  drawText(img, PAD, PAD + LINE_PX, 'Rulers: mm to the outside of the clay', INK, { scale: TEXT });
  drawKey(img, PAD + 2 * LINE_PX, key);
  return img;
}

/**
 * The wall rolled out flat: one rectangle, round the pot from left to right
 * (the back at both ends, the front in the middle, the left and the right
 * side as seen from the front between), the height from bottom to top. Dark
 * is in, light is out of the plain wall (reliefOf), on one scale for both;
 * the seam is a dashed line.
 * @param {ReturnType<typeof lookOf>} look
 * @returns {Rgb}
 */
export function wallView(look, { side = VIEW_SIDE } = {}) {
  const preview = safePreview(look.preview);
  const pos = preview.positions, kinds = preview.kinds;
  const n = Math.min(kinds.length, Math.floor(pos.length / 3));
  const h = preview.layerHeightMm;
  const heightMm = Math.max(positive(preview.size?.heightMm, 0), h);
  const key = keyLinesOf(look.marks);
  const top = PAD + LINE_PX * (2 + key.length) + PAD;
  const stripW = side - LEFT - RIGHT;
  // As tall as the pot is against its widest round, within reason.
  const round = PI * Math.max(positive((preview.size?.widthMm + preview.size?.depthMm) / 2, 1), 1);
  const stripH = Math.round(Math.min(side - top - BOTTOM, Math.max(200, (stripW * heightMm) / round)));
  const width = side, height = top + stripH + BOTTOM;
  const img = newRgb(width, height, WHITE);
  const sx = LEFT, sy = top + stripH; // the strip's bottom left
  const pxPerMm = stripH / heightMm;
  const rowOf = (z) => sy - z * pxPerMm;
  // Round the pot: the back (+y) at the left edge, so the front (−y) is in the middle.
  const colOf = (theta) => {
    const turn = (theta - PI / 2) / TAU;
    return (turn - Math.floor(turn)) * stripW;
  };

  const relief = look.relief?.values ?? null;
  const { reach, text: scaleText } = wallScale(look.relief);
  const tone = (v) => {
    if (reach === 0) return 160;
    const t = Math.max(-1, Math.min(1, v / reach));
    return Math.round(160 + 85 * t);
  };
  const masks = look.marks.masks;
  const issues = preview.issues;
  const bandRows = h * pxPerMm;
  const { keep, stack } = keepMaskAlong(preview, Math.ceil(1 / Math.max(bandRows, 1e-9)), POINT_BUDGET, (i, out) => {
    out[0] = colOf(datan2(pos[3 * i + 1], pos[3 * i]));
    out[1] = rowOf(pos[3 * i + 2]);
  });
  const band = h * stack * pxPerMm;
  const lines = band >= 6;

  // Each wall bead, column by column between its two points, filled from the
  // top of the bead down over its layer. The path climbs, so a column is
  // filled from the bottom up; where the climb leaves a bead a little more
  // than a layer above the one below (the last layers, the rim levelling),
  // the bead reaches down to close the gap.
  const filled = new Int32Array(stripW).fill(sy);
  const reachDown = Math.ceil(band / 2) + 1;
  let lastI = -1, lastCol = 0;
  const data = img.data;
  for (let i = 0; i < n; i++) {
    if (keep && keep[i] === 0) { lastI = -1; continue; }
    if (keep && keep[i] === 2) continue;
    const col = colOf(datan2(pos[3 * i + 1], pos[3 * i]));
    if (kinds[i] === KIND.outer && lastI >= 0) {
      let a = lastCol, b = col;
      // The shorter way round: a bead never spans half the pot.
      if (b - a > stripW / 2) b -= stripW;
      else if (a - b > stripW / 2) b += stripW;
      const za = pos[3 * lastI + 2], zb = pos[3 * i + 2];
      const va = relief ? relief[lastI] : 0, vb = relief ? relief[i] : 0;
      const mark = markOf(issues?.[i] ?? 0, masks);
      const first = Math.round(Math.min(a, b)), end = Math.max(first, Math.round(Math.max(a, b)) - 1);
      for (let c = first; c <= end; c++) {
        const t = b === a ? 1 : Math.max(0, Math.min(1, (c + 0.5 - a) / (b - a)));
        const z = za + (zb - za) * t;
        // Each point holds its own in and out up to halfway to the next: in
        // the Pattern's range a point is a cell of the drawing, and reads as one.
        const g = tone(t < 0.5 ? va : vb);
        const at = ((c % stripW) + stripW) % stripW;
        const r0 = Math.max(top, Math.round(rowOf(z)));
        let r1 = Math.min(sy, Math.round(rowOf(z - h * stack)));
        if (filled[at] > r1 && filled[at] - r1 <= reachDown) r1 = filled[at];
        if (r0 < filled[at]) filled[at] = r0;
        const o0 = 3 * (sx + at);
        for (let r = r0; r < r1; r++) {
          // The bottom row of a bead a little darker, so the layers can be counted.
          const v = lines && r === r1 - 1 ? g - 12 : g;
          const o = o0 + 3 * r * width;
          if (mark) {
            // A mark lets the in and out show through: a note more, a warning less.
            const m = mark === MARK.info.colour ? 0.45 : 0.7;
            data[o] = Math.round(mark[0] * m + v * (1 - m));
            data[o + 1] = Math.round(mark[1] * m + v * (1 - m));
            data[o + 2] = Math.round(mark[2] * m + v * (1 - m));
          } else {
            data[o] = data[o + 1] = data[o + 2] = v < 0 ? 0 : v;
          }
        }
      }
    }
    lastI = i;
    lastCol = col;
  }

  // The seam: where each layer starts, joined up, dashed black and white so
  // it shows on dark and light alike.
  const seam = preview.seamLine;
  if (seam && seam.length >= 6) {
    for (let k = 3; k + 2 < seam.length; k += 3) {
      const a = colOf(datan2(seam[k - 2], seam[k - 3])), b = colOf(datan2(seam[k + 1], seam[k]));
      if (Math.abs(b - a) > stripW / 2) continue;
      const ra = rowOf(seam[k - 1]), rb = rowOf(seam[k + 2]);
      line(img, sx + a, ra, sx + b, rb, BLACK, { dash: 4, gap: WHITE });
      line(img, sx + a + 1, ra, sx + b + 1, rb, BLACK, { dash: 4, gap: WHITE });
    }
  }

  // Frame, rulers and where round the pot each part is.
  line(img, sx - 1, top - 1, sx + stripW, top - 1, INK);
  line(img, sx - 1, sy, sx + stripW, sy, INK);
  line(img, sx - 1, top - 1, sx - 1, sy, INK);
  line(img, sx + stripW, top - 1, sx + stripW, sy, INK);
  verticalRuler(img, sx - 8, 0, heightMm, rulerSteps(pxPerMm, LABEL_GAP_Y), rowOf);
  const places = [['back', 0, 'left'], ['left', 0.25, 'centre'], ['front', 0.5, 'centre'], ['right', 0.75, 'centre'], ['back', 1, 'right']];
  for (const [word, at, align] of places) {
    const x = sx + at * stripW;
    line(img, x, sy, x, sy + 8, INK);
    drawText(img, x, sy + 14, word, INK, { scale: TEXT, align });
  }

  drawText(img, PAD, PAD, 'The wall rolled out, as seen from outside. Rulers in mm', INK, { scale: TEXT });
  const second = PAD + LINE_PX;
  if (reach > 0) {
    // The scale: dark to light along a bar, the plain wall in its middle.
    let x = PAD;
    drawText(img, x, second, 'In', INK, { scale: TEXT });
    x += textWidth('In', TEXT) + 8;
    for (let k = 0; k < SCALE_PX; k++) fillBox(img, x + k, second, 1, 16, gray(tone(reach * ((2 * k) / (SCALE_PX - 1) - 1))));
    line(img, x + SCALE_PX / 2, second - 2, x + SCALE_PX / 2, second + 17, INK);
    x += SCALE_PX + 8;
    drawText(img, x, second, scaleText, INK, { scale: TEXT });
  } else {
    drawText(img, PAD, second, scaleText, INK, { scale: TEXT });
  }
  drawKey(img, PAD + 2 * LINE_PX, key);
  return img;
}

/**
 * A Pattern's drawing, the tile repeated so the AI sees how it meets itself.
 * Drawn as the app shows it (D127): the top row at the top, as an AI writes
 * recipe.rows, and the app's tones, out lightest, flat mid grey, in darkest
 * (ui/swatch.js), with lines in the swatches' tone between the layers.
 * @param {{ columns: number, rows: number, cells: string }} recipe a bitmap recipe
 * @returns {Gray}
 */
export function drawingView(recipe, { cell = 16, repeat = 2 } = {}) {
  const grid = gridOf(recipe);
  const cols = grid.columns * repeat, rows = grid.rows * repeat;
  // A cell that would not fit shrinks, down to a pixel; the image never passes the cap.
  const width = Math.min(PICTURE_SIDE, cols * cell);
  const height = Math.min(PICTURE_SIDE, rows * cell);
  const data = new Uint8Array(width * height);
  // Below 3 px a cell, grid lines would swallow the drawing, so they are left out.
  const lines = width >= 3 * cols && height >= 3 * rows;
  const tone = (v) => (v > 0 ? DRAWING_TONE.out : v < 0 ? DRAWING_TONE.in : DRAWING_TONE.flat);
  for (let y = 0; y < height; y++) {
    const r = Math.floor((y * rows) / height);
    const topEdge = lines && (y === 0 || Math.floor(((y - 1) * rows) / height) !== r);
    for (let x = 0; x < width; x++) {
      const c = Math.floor((x * cols) / width);
      const leftEdge = lines && (x === 0 || Math.floor(((x - 1) * cols) / width) !== c);
      // The grid keeps row 0 at the bottom; the picture's top shows the top row.
      data[y * width + x] = topEdge || leftEdge
        ? DRAWING_LINE
        : tone(grid.cells[(grid.rows - 1 - (r % grid.rows)) * grid.columns + (c % grid.columns)]);
    }
  }
  return { width, height, data };
}

// The app's Pattern tones (ui/swatch.js, ui/pattern-editor.js) and the
// swatches' tone between layers, unlike all three.
const DRAWING_TONE = { out: 252, flat: 212, in: 158 };
const DRAWING_LINE = 128;

// An empty or odd preview still gets a picture: a size that is not one counts as 1 mm.
function safePreview(p) {
  return {
    ...p,
    positions: p?.positions ?? new Float32Array(0),
    kinds: p?.kinds ?? new Uint8Array(0),
    // Without a layer table, every point counts as one layer's.
    layerStarts: p?.layerStarts ?? new Uint32Array([0, p?.kinds?.length ?? 0]),
    beadWidthMm: positive(p?.beadWidthMm, 1),
    layerHeightMm: positive(p?.layerHeightMm, 1),
  };
}

// The light's direction in the pot's own axes.
function worldLight(cam) {
  const back = cam.forward.map((v) => -v);
  return [0, 1, 2].map((a) => LIGHT[0] * cam.right[a] + LIGHT[1] * cam.up[a] + LIGHT[2] * back[a]);
}

/**
 * Which points a picture draws (core/shade.js `keep`): 1 drawn, 2 passed over
 * with the bead carried on to the next, 0 passed over with the bead broken.
 * null draws every point.
 */
function keepMask(preview, cam, scale) {
  const upZ = Math.abs(cam.up[2]);
  // Seen from the side, a layer thinner than MIN_LAYER_PX is drawn with its
  // neighbours. From above, layers lie on one another, so fewer will do.
  const thin = upZ > 0.2 ? Math.ceil(MIN_LAYER_PX / (preview.layerHeightMm * scale * upZ)) : 1;
  const budget = upZ > 0.2 ? POINT_BUDGET : POINT_BUDGET / 3;
  const [rx, ry, rz] = cam.right, [ux, uy, uz] = cam.up;
  const pos = preview.positions;
  return keepMaskAlong(preview, thin, budget, (i, out) => {
    const x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2];
    out[0] = (x * rx + y * ry + z * rz) * scale;
    out[1] = -(x * ux + y * uy + z * uz) * scale;
  });
}

/**
 * Which points to draw, for a picture whose pixel of point i pixelOf(i, out)
 * writes into out: every `thin`-th wall layer or more, and at most about
 * `budget` points. See keepMask. Exported for the tests, which read which
 * layers a thinned picture keeps.
 */
export function keepMaskAlong(preview, thin, budget, pixelOf) {
  const pos = preview.positions, kinds = preview.kinds;
  const n = Math.min(kinds.length, Math.floor(pos.length / 3));
  const layer = layersOf(preview.layerStarts, n);
  let walls = 0, topLayer = 0;
  for (let i = 0; i < n; i++) {
    if (kinds[i] !== KIND.outer) continue;
    walls++;
    if (layer[i] > topLayer) topLayer = layer[i];
  }
  const stack = Math.max(1, thin, Math.ceil(walls / budget));
  // A pot that needs no thinning is drawn whole: every point, exactly.
  if (stack === 1 && n <= budget) return { keep: null, stack: 1 };
  const keep = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    // Wall layers kept: every stack-th, counted down from the top, so the rim is one.
    keep[i] = kinds[i] !== KIND.outer || (topLayer - layer[i]) % stack === 0 ? 1 : 0;
  }
  // A kept layer starts where the one below it ended, on the seam.
  for (let i = n - 2; i >= 0; i--) if (keep[i] === 0 && keep[i + 1] === 1 && kinds[i] === KIND.outer) keep[i] = 3;
  for (let i = 0; i < n; i++) if (keep[i] === 3) keep[i] = 1;
  // Along the path: points closer than the step to the last one drawn are
  // passed over, the ends of a bead never; the step grows until the budget holds.
  const at = new Float64Array(2);
  let step = STEP_PX;
  for (let pass = 0; pass < 4; pass++) {
    let drawn = 0, lastX = NaN, lastY = NaN;
    for (let i = 0; i < n; i++) {
      if (keep[i] === 0) { lastX = NaN; continue; }
      pixelOf(i, at);
      const end = i + 1 >= n || keep[i + 1] === 0 || !isBead(kinds[i + 1]) || !isBead(kinds[i]);
      if (!end && lastX === lastX && Math.abs(at[0] - lastX) < step && Math.abs(at[1] - lastY) < step) {
        keep[i] = 2;
        continue;
      }
      keep[i] = 1;
      lastX = at[0]; lastY = at[1];
      drawn++;
    }
    if (drawn <= budget) break;
    step *= drawn / budget + 0.5;
    for (let i = 0; i < n; i++) if (keep[i] === 2) keep[i] = 1;
  }
  return { keep, stack };
}

/**
 * The layer of each of the first n points, from the preview's layer table
 * (layer k runs from point layerStarts[k] to the next layer's first). Not
 * from its height: a layer starts where the one below ended, and under the
 * rim it climbs past its own top, (k + 1)·h, by up to a layer (D113).
 */
export function layersOf(layerStarts, n) {
  const layer = new Uint32Array(n);
  for (let k = 0; k + 1 < layerStarts.length; k++) layer.fill(k, Math.min(layerStarts[k], n), Math.min(layerStarts[k + 1], n));
  return layer;
}

/** The ruler's labelled step and its small marks, so labels sit `gap` px apart or more. */
function rulerSteps(pxPerMm, gap) {
  const label = RULER_STEPS.find((s) => s * pxPerMm >= gap) ?? RULER_STEPS.at(-1);
  const lead = Number(String(label)[0]);
  const small = label / (lead === 2 ? 4 : 5);
  return { label, small: small * pxPerMm >= 5 ? small : label };
}

/** Multiples of step from lo to hi. */
function marksWithin(lo, hi, step) {
  const out = [];
  for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + 1e-9; k++) out.push(k * step);
  return out;
}

/** A ruler up the picture at column x, from a to b mm; labels give the distance from 0. */
function verticalRuler(img, x, a, b, steps, rowOf) {
  line(img, x, rowOf(a), x, rowOf(b), INK);
  for (const v of marksWithin(a, b, steps.small)) {
    const labelled = Math.abs(v / steps.label - Math.round(v / steps.label)) < 1e-9;
    const r = Math.round(rowOf(v));
    line(img, x - (labelled ? 8 : 4), r, x, r, INK);
    if (labelled) drawText(img, x - 12, r - 7, mmText(Math.abs(v)), INK, { scale: TEXT, align: 'right' });
  }
}

/** A ruler across the picture at row y, from a to b mm; labels give the distance from 0. */
function horizontalRuler(img, y, a, b, steps, colOf) {
  line(img, colOf(a), y, colOf(b), y, INK);
  for (const v of marksWithin(a, b, steps.small)) {
    const labelled = Math.abs(v / steps.label - Math.round(v / steps.label)) < 1e-9;
    const c = Math.round(colOf(v));
    line(img, c, y, c, y + (labelled ? 8 : 4), INK);
    if (labelled) drawText(img, c, y + 12, mmText(Math.abs(v)), INK, { scale: TEXT, align: 'centre' });
  }
}

/** The key: a swatch in each colour on the pot and what it marks. */
function drawKey(img, y, key) {
  key.forEach(({ colour, text }, k) => {
    const row = y + k * LINE_PX;
    fillBox(img, PAD, row, 16, 16, colour);
    drawText(img, PAD + 24, row, text, INK, { scale: TEXT });
  });
}

/**
 * The wall picture's scale: the relief at which the wall is black or white,
 * and its words, after the bar from In, or alone on a plain wall.
 * @param {{ most: number } | null} relief reliefOf
 * @returns {{ reach: number, text: string }}
 */
export function wallScale(relief) {
  const reach = reliefReach(relief);
  return { reach, text: reach > 0 ? `Out, ${mmText(reach)} mm each way; mid grey, at the tick, is the plain wall` : 'Plain: nothing goes in or out by half a mm or more' };
}

/** A number of mm as a label: whole, or to one decimal below 10. */
function mmText(v) {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/**
 * The relief at which the wall is black or white: the most there is, up to
 * the next half or whole mm, less a hair (0.001 mm) so a float's noise is not
 * a step up: the steps example's 3.0000019 mm is 3 (W64). Less than half a
 * millimetre is shown as plain.
 */
function reliefReach(relief) {
  const most = relief?.most ?? 0;
  if (!(most >= 0.5)) return 0;
  const m = most - 1e-3;
  return m <= 5 ? Math.ceil(m * 2) / 2 : Math.ceil(m);
}
