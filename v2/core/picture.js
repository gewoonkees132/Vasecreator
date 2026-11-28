// Pictures for an AI that cannot look at a canvas: gray pixels made from the
// toolpath preview itself (co-design slice 2, C83). Pure arithmetic and one
// pass per question, so the heaviest pot stays linear. A later module encodes
// a Gray as PNG.

import { KIND } from './toolpath.js';
import { gridOf } from './bitmap.js';

/** @typedef {{ width: number, height: number, data: Uint8Array }} Gray one byte per pixel, 0 black … 255 white, rows top-down */

export const PICTURE_SIDE = 480;

const MARGIN = 8;
const MIN_HEIGHT = 120;
const PAPER = 255;
const BODY = 225;
const DOT = 60;
const GROUND = 150;
const FRAME = 200;

const isBead = (k) => k >= KIND.outer && k <= KIND.connector;

/**
 * The pot from the front, with the widest layer seen from above in the corner.
 * @param {{ positions: Float32Array, kinds: Uint8Array, bounds: { min: number[], max: number[] }, beadWidthMm: number, layerHeightMm?: number }} preview
 * @returns {Gray}
 */
export function sideView(preview, { side = PICTURE_SIDE } = {}) {
  const { positions: pos, kinds } = preview;
  // An empty or odd preview still gets a picture: a number that is not one counts as 0.
  const fin = (v) => (Number.isFinite(v) ? v : 0);
  const beadWidthMm = fin(preview.beadWidthMm);
  const bounds = { min: (preview.bounds?.min ?? []).map(fin), max: (preview.bounds?.max ?? []).map(fin) };
  for (let a = 0; a < 3; a++) { bounds.min[a] = fin(bounds.min[a]); bounds.max[a] = fin(bounds.max[a]); }
  const n = Math.min(kinds?.length ?? 0, Math.floor((pos?.length ?? 0) / 3));
  const half = beadWidthMm / 2;
  const x0 = bounds.min[0] - half;
  const spanX = Math.max(bounds.max[0] - bounds.min[0] + beadWidthMm, 1e-6);
  const spanZ = Math.max(bounds.max[2] + beadWidthMm, 1e-6);
  const fit = side - 2 * MARGIN;
  const scale = Math.min(fit / spanX, fit / spanZ);
  const height = Math.min(side, Math.max(MIN_HEIGHT, Math.ceil(spanZ * scale) + 2 * MARGIN));
  const left = Math.floor((side - spanX * scale) / 2);
  const base = height - MARGIN - 1;
  const data = new Uint8Array(side * height).fill(PAPER);

  const colOf = (x) => left + Math.round((x - x0) * scale);
  const rowOf = (z) => base - Math.round(z * scale);
  const put = (px, py, v) => {
    if (px >= 0 && px < side && py >= 0 && py < height) data[py * side + px] = v;
  };

  // A layer climbs as it goes round, so one pixel row sees only part of a
  // turn: each row takes the edges of the rows within half a layer height.
  const lh = preview.layerHeightMm > 0 && Number.isFinite(preview.layerHeightMm) ? preview.layerHeightMm : 1;
  const hit = new Int32Array(height).fill(side);
  const hitMax = new Int32Array(height).fill(-1);
  for (let i = 0; i < n; i++) {
    if (!isBead(kinds[i])) continue;
    const py = rowOf(pos[3 * i + 2]);
    if (py < 0 || py >= height) continue;
    const px = colOf(pos[3 * i]);
    if (px < hit[py]) hit[py] = px;
    if (px > hitMax[py]) hitMax[py] = px;
  }
  const reachRows = Math.ceil((lh * scale) / 2);
  const rowMin = new Int32Array(height).fill(side);
  const rowMax = new Int32Array(height).fill(-1);
  let widest = -1, widestRow = -1;
  for (let y = 0; y < height; y++) {
    const from = Math.max(0, y - reachRows), to = Math.min(height - 1, y + reachRows);
    for (let k = from; k <= to; k++) {
      if (hit[k] < rowMin[y]) rowMin[y] = hit[k];
      if (hitMax[k] > rowMax[y]) rowMax[y] = hitMax[k];
    }
    if (rowMax[y] - rowMin[y] > widest) { widest = rowMax[y] - rowMin[y]; widestRow = y; }
  }
  const widestZ = (base - widestRow) / scale;

  // Layers can lie more than a pixel apart, so a row between two layers takes
  // its edges from them, in proportion.
  let prev = -1;
  for (let y = 0; y < height; y++) {
    if (rowMax[y] < 0) continue;
    if (prev >= 0 && y - prev > 1) {
      for (let k = prev + 1; k < y; k++) {
        const t = (k - prev) / (y - prev);
        rowMin[k] = Math.round(rowMin[prev] + (rowMin[y] - rowMin[prev]) * t);
        rowMax[k] = Math.round(rowMax[prev] + (rowMax[y] - rowMax[prev]) * t);
      }
    }
    prev = y;
  }

  // The silhouette: every row from its leftmost to its rightmost bead.
  let groundA = side, groundB = -1;
  for (let y = 0; y < height; y++) {
    if (rowMax[y] < 0) continue;
    const a = Math.max(0, rowMin[y]);
    const b = Math.min(side - 1, rowMax[y]);
    if (a < groundA) groundA = a;
    if (b > groundB) groundB = b;
    data.fill(BODY, y * side + a, y * side + b + 1);
  }
  // The front half on top, so the rows and the Pattern show.
  for (let i = 0; i < n; i++) {
    if (isBead(kinds[i]) && pos[3 * i + 1] <= 0) put(colOf(pos[3 * i]), rowOf(pos[3 * i + 2]), DOT);
  }
  if (groundB >= 0) for (let x = groundA; x <= groundB; x++) put(x, base + 1, GROUND);

  // The inset: that layer from above, a quarter of the picture, on a frame.
  if (widestRow >= 0 && widest >= 0) {
    const q = Math.floor(side / 4);
    const ox = side - MARGIN - q, oy = MARGIN;
    for (let k = 0; k < q; k++) {
      put(ox + k, oy, FRAME); put(ox + k, oy + q - 1, FRAME);
      put(ox, oy + k, FRAME); put(ox + q - 1, oy + k, FRAME);
    }
    const inner = q - 2 * 4;
    const reach = Math.max(
      bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], 1e-6,
    ) + beadWidthMm;
    const s = inner / reach;
    const cx = (bounds.max[0] + bounds.min[0]) / 2, cy = (bounds.max[1] + bounds.min[1]) / 2;
    for (let i = 0; i < n; i++) {
      if (!isBead(kinds[i]) || Math.abs(pos[3 * i + 2] - widestZ) > lh / 2) continue;
      put(ox + (q >> 1) + Math.round((pos[3 * i] - cx) * s), oy + (q >> 1) + Math.round((pos[3 * i + 1] - cy) * s), DOT);
    }
  }
  return { width: side, height, data };
}

/**
 * A Pattern's drawing, the tile repeated so the AI sees how it meets itself.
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
  const tone = (v) => (v > 0 ? 40 : v < 0 ? 120 : 200);
  for (let y = 0; y < height; y++) {
    const r = Math.floor((y * rows) / height);
    const topEdge = lines && (y === 0 || Math.floor(((y - 1) * rows) / height) !== r);
    for (let x = 0; x < width; x++) {
      const c = Math.floor((x * cols) / width);
      const leftEdge = lines && (x === 0 || Math.floor(((x - 1) * cols) / width) !== c);
      data[y * width + x] = topEdge || leftEdge
        ? 255
        : tone(grid.cells[(r % grid.rows) * grid.columns + (c % grid.columns)]);
    }
  }
  return { width, height, data };
}
