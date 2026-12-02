// Colour pixels and the few things drawn on them besides the pot: lines,
// boxes and words (issue #23). Pure arithmetic, so a picture is the same
// bytes in every engine. server/png.js encodes an Rgb as PNG.

import { GLYPH_ADVANCE, GLYPH_HEIGHT, GLYPH_WIDTH, glyphOf } from './glyphs.js';

/** @typedef {{ width: number, height: number, channels: 3, data: Uint8Array }} Rgb three bytes a pixel, rows top-down */
/** @typedef {readonly [number, number, number]} Colour 0–255 each */

/**
 * @param {number} width @param {number} height @param {Colour} fill
 * @returns {Rgb}
 */
export function newRgb(width, height, fill) {
  const data = new Uint8Array(width * height * 3);
  for (let i = 0; i < data.length; i += 3) {
    data[i] = fill[0];
    data[i + 1] = fill[1];
    data[i + 2] = fill[2];
  }
  return { width, height, channels: 3, data };
}

/** One pixel; outside the picture it is left out. */
export function setPixel(img, x, y, c) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const i = 3 * (y * img.width + x);
  img.data[i] = c[0];
  img.data[i + 1] = c[1];
  img.data[i + 2] = c[2];
}

/** A box from (x, y), w by h pixels, clipped to the picture. */
export function fillBox(img, x, y, w, h, c) {
  const x0 = Math.max(0, Math.round(x)), x1 = Math.min(img.width, Math.round(x + w));
  const y0 = Math.max(0, Math.round(y)), y1 = Math.min(img.height, Math.round(y + h));
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) setPixel(img, px, py, c);
}

/**
 * A straight line one pixel wide, end points included. With `dash` the line
 * runs `dash` pixels in c and `dash` in `gap` (or not at all), so it shows on
 * any tone beneath it.
 */
export function line(img, x0, y0, x1, y1, c, { dash = 0, gap = null } = {}) {
  const ax = Math.round(x0), ay = Math.round(y0), bx = Math.round(x1), by = Math.round(y1);
  const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
  for (let s = 0; s <= steps; s++) {
    const t = steps === 0 ? 0 : s / steps;
    const px = Math.round(ax + (bx - ax) * t), py = Math.round(ay + (by - ay) * t);
    if (dash > 0 && Math.floor(s / dash) % 2 === 1) {
      if (gap) setPixel(img, px, py, gap);
    } else {
      setPixel(img, px, py, c);
    }
  }
}

/** How many pixels wide a text is at a scale. */
export function textWidth(text, scale = 1) {
  return text.length === 0 ? 0 : (text.length * GLYPH_ADVANCE - (GLYPH_ADVANCE - GLYPH_WIDTH)) * scale;
}

/** How many pixels tall a line of text is at a scale (the part below the line included). */
export function textHeight(scale = 1) {
  return GLYPH_HEIGHT * scale;
}

/**
 * Words in the tiny font, their top left at (x, y), each font pixel a
 * scale × scale box. `align` 'left', 'centre' or 'right' places x.
 */
export function drawText(img, x, y, text, c, { scale = 1, align = 'left' } = {}) {
  const w = textWidth(text, scale);
  let pen = Math.round(align === 'centre' ? x - w / 2 : align === 'right' ? x - w : x);
  const top = Math.round(y);
  for (const ch of text) {
    const rows = glyphOf(ch);
    for (let r = 0; r < GLYPH_HEIGHT; r++) {
      const bits = rows[r];
      if (!bits) continue;
      for (let col = 0; col < GLYPH_WIDTH; col++) {
        if (bits & (1 << (GLYPH_WIDTH - 1 - col))) fillBox(img, pen + col * scale, top + r * scale, scale, scale, c);
      }
    }
    pen += GLYPH_ADVANCE * scale;
  }
}

/** Whether every pixel of a picture is a shade of gray (no colour at all). */
export function isGray(img) {
  const d = img.data;
  for (let i = 0; i < d.length; i += 3) if (d[i] !== d[i + 1] || d[i] !== d[i + 2]) return false;
  return true;
}
