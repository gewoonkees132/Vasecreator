// Geometry morph (design §9.6, D23), the Morph part of Shape: a soft greyscale map that
// pushes the whole form in and out before patterns go on top. None, the
// built-in maps (core/morph.js MORPH_MAPS), the maps of your own an AI wrote
// into the design (D116: picked here, never edited here) or your own image,
// then Softness, Strength, Repeats around and Blend. A map of your own goes
// once round, so it has no Repeats. Facets (D69) have their own settings:
// Facets around, Rows, Stagger, Irregularity with Shuffle, Round rim, Edges
// and Blend; their depth follows from the number of faces, so no Strength.

import { h, slider, numberField, toggle } from '../controls.js';
import { LIMITS } from '../../core/design.js';
import { MORPH_MAPS, MORPH_DEFAULTS as CORE_DEFAULTS, MORPH_START_STRENGTH_MM, evaluateMorphMap, newMorph, FACETS_MAP, FACETS_DEFAULTS, FACETS_MIN_AROUND, isOwnMap, levelValues, levelsFault } from '../../core/morph.js';
import { fileProblem, importImage } from '../image-swatch.js';
import { loadImage } from '../../store/assets.js';
import { actionTile, swatchTile } from '../swatch.js';

// The numbers a morph starts with (newMorph in core/morph.js): the core's
// defaults at the start strength.
const { map: _defaultMap, ...CORE_REST } = CORE_DEFAULTS;
const MORPH_DEFAULTS = { ...CORE_REST, strengthMm: MORPH_START_STRENGTH_MM };

const SWATCH_PX = 52;

const greyOf = (value) => Math.round(Math.max(0, Math.min(1, (value + 1) / 2)) * 255);

/** Fills a tile with greys: greyAt(x, y) is the grey, 0 to 255, at x across and y down, each from 0 to just under 1. */
function drawGreys(canvas, greyAt) {
  const px = Math.round(SWATCH_PX * Math.min(2, globalThis.devicePixelRatio || 1));
  canvas.width = px;
  canvas.height = px;
  const g = canvas.getContext('2d');
  if (!g) return;
  const img = g.createImageData(px, px);
  for (let y = 0; y < px; y += 1) {
    for (let x = 0; x < px; x += 1) {
      const c = greyAt((x + 0.5) / px, (y + 0.5) / px);
      img.data.set([c, c, c, 255], (y * px + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
}

/** One repeat of a map of MORPH_MAPS, from the core's own evaluator, which gives −1 to 1: the rim at the top. */
function drawMap(canvas, id) {
  drawGreys(canvas, (x, y) => greyOf(evaluateMorphMap(id, x, 1 - y)));
}

/** Fills a tile with equal blocks, the top row at the top: greyOfBlock(i) is the grey of block i. */
function drawBlocks(canvas, columns, rows, greyOfBlock) {
  drawGreys(canvas, (x, y) => greyOfBlock(Math.floor(y * rows) * columns + Math.floor(x * columns)));
}

/** An image map: a block for each pixel. */
function drawRaster(canvas, { width, height, data }) {
  drawBlocks(canvas, width, height, (i) => data[i]);
}

/** A map of your own (D116): a block for each level, as the pot takes it. */
function drawLevels(canvas, levels) {
  const { columns, rows, values } = levelValues(levels);
  drawBlocks(canvas, columns, rows, (i) => greyOf(values[i]));
}

// The maps of your own a design carries, readable ones only, in the order they were written.
const ownMaps = (design) => Object.entries(design.assets ?? {})
  .filter(([id, a]) => isOwnMap(id) && a?.kind === 'levels' && !levelsFault(a.rows));

function mapName(design, id) {
  if (!id) return 'none';
  const builtIn = MORPH_MAPS.find((m) => m.id === id);
  if (builtIn) return builtIn.name;
  return design.assets?.[id]?.name || (isOwnMap(id) ? 'My map' : 'Image');
}

// A control's visible label (the first label-ish element in it).
function setLabel(root, text) {
  const label = root.querySelector('.nf-label, .sl-label, label');
  if (label && label.textContent !== text) label.textContent = text;
}

const fmtMm = (v) => `${Math.round((Number(v) || 0) * 10) / 10} mm`;

export default {
  id: 'morph',

  summary(design) {
    const m = design.form?.morph;
    if (m?.map === FACETS_MAP) return `Facets · ${m.repeats} around, ${m.facets?.rows ?? FACETS_DEFAULTS.rows} rows`;
    return m?.map ? `${mapName(design, m.map)} · ${fmtMm(m.strengthMm)}` : 'none';
  },

  mount(el, ctx) {
    const { store } = ctx;
    const morphOf = (d) => (d.form?.morph?.map ? d.form.morph : null);

    // ---- Map swatches: None, the built-in maps, maps of your own, the image in use, + Image ----
    const grid = h('div', { class: 'swatch-grid', role: 'group', 'aria-label': 'Morph map' });
    const note = h('p', { class: 'field-info', role: 'status' });
    const tiles = [];
    const addTile = (id, name, before = null) => {
      const tile = swatchTile(id, name, () => pick(id, tile.btn.title));
      grid.insertBefore(tile.btn, before);
      tiles.push(tile);
      return tile;
    };
    addTile(null, 'None');
    for (const m of MORPH_MAPS) drawMap(addTile(m.id, m.name).canvas, m.id);
    // The design's own image map, shown while it is in use.
    const imageTile = addTile('img:', 'Image');
    imageTile.btn.hidden = true;
    // The maps of your own in the design (D116), before the image: added,
    // renamed, redrawn and taken away as the design's assets change.
    const ownTiles = new Map();
    const showOwnMaps = (d) => {
      const maps = ownMaps(d);
      for (const [id, tile] of ownTiles) {
        if (maps.some(([mapId]) => mapId === id)) continue;
        tile.btn.remove();
        tiles.splice(tiles.indexOf(tile), 1);
        ownTiles.delete(id);
      }
      for (const [id, asset] of maps) {
        const name = asset.name || 'My map';
        let tile = ownTiles.get(id);
        if (!tile) {
          tile = addTile(id, name, imageTile.btn);
          ownTiles.set(id, tile);
        }
        tile.btn.title = name;
        tile.btn.querySelector('.swatch-name').textContent = name;
        const drawn = asset.rows.join('/');
        if (tile.drawn !== drawn) {
          tile.drawn = drawn;
          drawLevels(tile.canvas, asset.rows);
        }
      }
    };
    let imageDrawn = '';
    const fileInput = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true });
    // + Image: the image icon where a map would be.
    const addBtn = actionTile('image', 'Image', 'Use your own image as the morph map', () => { note.textContent = ''; fileInput.click(); });
    grid.append(addBtn, fileInput);

    const pick = (id, name) => {
      if (id === 'img:') return;   // the image tile is already the map in use
      store.apply(`Morph: ${id ? name : 'none'}`, (d) => {
        if (!id) { d.form.morph = null; return; }
        const was = morphOf(d);
        if (id === FACETS_MAP && was?.map === FACETS_MAP) return;   // picking Facets again changes nothing
        d.form.morph = newMorph(id, was);
      });
    };

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (!file) return;
      const problem = fileProblem(file);
      if (problem) { note.textContent = problem; return; }
      addBtn.disabled = true;
      note.textContent = 'Reading the image…';
      try {
        const { id, asset } = await importImage(ctx, file);
        store.apply(`Morph: ${asset.name}`, (d) => {
          d.assets = { ...(d.assets || {}), [id]: asset };
          d.form.morph = { ...MORPH_DEFAULTS, ...(morphOf(d) || {}), map: id };
        });
        note.textContent = '';
      } catch (err) {
        note.textContent = err?.message || "That image couldn't be read.";
      } finally {
        addBtn.disabled = false;
      }
    });

    // ---- Settings ----
    const settings = h('div', { class: 'slot-settings' });
    const field = (key, label, make, opts) => make({
      label,
      ...opts,
      onInput: (v) => store.change(label, (d) => { if (morphOf(d)) d.form.morph[key] = v; }),
      onCommit: () => store.commit(),
    });
    const softness = field('softnessMm', 'Softness', slider, { unit: 'mm', min: 0, max: 100, step: 0.5, fieldMax: LIMITS.morphSoftnessMm.max, decimals: 1, value: MORPH_DEFAULTS.softnessMm, info: 'How soft the map is: a blur in mm' });
    const strength = field('strengthMm', 'Strength', slider, { unit: 'mm', min: 0, max: 60, step: 0.5, fieldMax: LIMITS.morphStrengthMm.max, decimals: 1, value: MORPH_DEFAULTS.strengthMm, info: 'The largest push, in or out' });
    const repeats = field('repeats', 'Repeats around', numberField, { unit: '×', ...LIMITS.morphRepeats, step: 1, decimals: 0, value: MORPH_DEFAULTS.repeats, info: 'Whole repeats, so it meets itself' });
    const blend = field('blend', 'Blend', slider, { ...LIMITS.morphBlend, decimals: 2, value: MORPH_DEFAULTS.blend, info: 'How much of the morph to use' });
    // Facets (D69): the layout's own settings.
    const facetEdit = (label, fn) => (v) => store.change(label, (d) => { if (d.form.morph?.facets) fn(d.form.morph.facets, v); });
    const rows = numberField({
      label: 'Rows', unit: '', ...LIMITS.facetRows, step: 1, decimals: 0, value: FACETS_DEFAULTS.rows,
      info: 'Rows of facets, bottom to rim',
      onInput: facetEdit('Facet rows', (f, v) => { f.rows = Math.round(v); }), onCommit: () => store.commit(),
    });
    const stagger = toggle({
      label: 'Stagger rows', value: FACETS_DEFAULTS.stagger,
      onChange: (v) => store.apply(v ? 'Facets staggered' : 'Facets in line', (d) => { if (d.form.morph?.facets) d.form.morph.facets.stagger = v; }),
    });
    const irregularity = slider({
      label: 'Irregularity', unit: '%', min: 0, max: 100, step: 1, snap: 10, decimals: 0, value: 50,
      info: 'How far each facet moves from a neat grid',
      onInput: facetEdit('Facet irregularity', (f, v) => { f.irregularity = Math.min(1, Math.max(0, v / 100)); }), onCommit: () => store.commit(),
    });
    const shuffle = h('button', { type: 'button', class: 'btn btn-secondary', text: 'Shuffle' });
    shuffle.addEventListener('click', () => store.apply('Facets shuffled', (d) => {
      const f = d.form.morph?.facets;
      if (f) f.seed = (f.seed + 1) % 1000;
    }));
    const shuffleRow = h('div', { class: 'nf' }, [h('span', { class: 'nf-label', text: 'Layout' }), shuffle]);
    const rim = slider({
      label: 'Round rim', unit: 'mm', min: 0, max: 100, step: 0.5, fieldMax: LIMITS.facetRimMm.max, snap: 5, decimals: 1, value: FACETS_DEFAULTS.rimMm,
      info: 'A band below the rim that fades back to round',
      onInput: facetEdit('Round rim', (f, v) => { f.rimMm = v; }), onCommit: () => store.commit(),
    });
    const facetBox = h('div', { class: 'slot-settings' }, [rows.el, stagger.el, irregularity.el, shuffleRow, rim.el]);
    settings.append(softness.el, strength.el, repeats.el, facetBox, blend.el);

    el.append(grid, note, settings);

    const update = (state) => {
      const d = state.design;
      const m = morphOf(d);
      const current = m?.map ?? null;
      const isImage = typeof current === 'string' && current.startsWith('img:');
      showOwnMaps(d);
      for (const t of tiles) {
        const on = t === imageTile ? isImage : t.id === current;
        t.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      imageTile.btn.hidden = !isImage;
      if (isImage) {
        const asset = d.assets?.[current];
        const hash = asset?.hash || current.slice(4);
        imageTile.btn.title = asset?.name || 'Image';
        imageTile.btn.querySelector('.swatch-name').textContent = asset?.name || 'Image';
        if (imageDrawn !== hash) {
          imageDrawn = hash;
          loadImage(hash).then((raster) => { if (raster && imageDrawn === hash) drawRaster(imageTile.canvas, raster); });
        }
      }
      settings.hidden = !m;
      if (m) {
        const facets = m.map === FACETS_MAP;
        const own = isOwnMap(m.map);
        softness.set(m.softnessMm ?? MORPH_DEFAULTS.softnessMm);
        strength.set(m.strengthMm ?? MORPH_DEFAULTS.strengthMm);
        repeats.set(m.repeats ?? MORPH_DEFAULTS.repeats);
        blend.set(m.blend ?? MORPH_DEFAULTS.blend);
        strength.el.hidden = facets;
        // A map of your own goes once round (D116): nothing to repeat.
        repeats.el.hidden = own;
        facetBox.hidden = !facets;
        setLabel(softness.el, facets ? 'Edges' : 'Softness');
        softness.setInfo(facets ? 'Rounds the edges between facets, in mm' : 'How soft the map is: a blur in mm');
        setLabel(repeats.el, facets ? 'Facets around' : 'Repeats around');
        repeats.setLimits?.({ min: facets ? FACETS_MIN_AROUND : 1 });
        repeats.setInfo?.(facets ? 'Facets in each row; fewer cut deeper' : 'Whole repeats, so it meets itself');
        blend.setInfo(facets ? '1 is flat facets; less is between round and faceted' : 'How much of the morph to use');
        if (facets) {
          const f = { ...FACETS_DEFAULTS, ...(m.facets || {}) };
          rows.set(f.rows);
          stagger.set(f.stagger);
          irregularity.set(Math.round(f.irregularity * 100));
          rim.set(f.rimMm);
        }
      }
    };
    update(store.state);

    return { update };
  },
};
