// A tiny 8-bit PNG writer, gray or colour. Web-standard APIs only, so it runs in a Worker and under node --test.

// Built once: the CRC-32 lookup table.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Colour rows go through the Paeth filter: a shaded picture's neighbouring
// pixels are close, so what is left to compress is mostly small numbers.
function paethRows(data, width, height) {
  const stride = 3 * width;
  const rows = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const at = y * (stride + 1);
    rows[at] = 4;
    const row = y * stride, up = row - stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= 3 ? data[row + x - 3] : 0;
      const b = y > 0 ? data[up + x] : 0;
      const c = x >= 3 && y > 0 ? data[up + x - 3] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const guess = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      rows[at + 1 + x] = (data[row + x] - guess) & 255;
    }
  }
  return rows;
}

/**
 * A picture as PNG bytes. A Gray (`core/picture.js`, one byte a pixel) is a
 * grayscale PNG with its rows unfiltered; an Rgb (`core/pixels.js`,
 * `channels: 3`) is a colour PNG.
 * @param {{ width: number, height: number, data: Uint8Array, channels?: 1 | 3 }} picture
 * @returns {Promise<Uint8Array>}
 */
export async function encodePng(picture) {
  const { width, height, data } = picture;
  const colour = picture.channels === 3;
  const header = new Uint8Array(13);
  const hv = new DataView(header.buffer);
  hv.setUint32(0, width);
  hv.setUint32(4, height);
  header[8] = 8; // bit depth
  header[9] = colour ? 2 : 0; // colour type: truecolour or grayscale; compression, filter and interlace stay 0
  let rows;
  if (colour) {
    rows = paethRows(data, width, height);
  } else {
    rows = new Uint8Array((width + 1) * height); // each row starts with filter byte 0
    for (let y = 0; y < height; y++) rows.set(data.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  }
  const parts = [
    Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', await deflate(rows)),
    chunk('IEND', new Uint8Array(0)),
  ];
  const png = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { png.set(p, at); at += p.length; }
  return png;
}

export function toBase64(bytes) {
  // In slices, so a large picture never spreads into one huge argument list.
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
