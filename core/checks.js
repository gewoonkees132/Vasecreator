// Printability checks (design §11, research §7).
//
// Design-level checks run on every preview and colour the beads they flag;
// they never block designing. Print-time checks run in Prepare print, where
// errors (off the bed, G-code sanity) block the export and everything else is
// advice. Messages are plain and give heights in mm, never layer numbers.
//
// A finding has a severity: 'error' blocks the export, 'warning' is
// something to fix, and 'info' is a note, something to know. The Pattern's
// bead support is a warning (D115; a note before, #11): clay bridges a short
// span, so only a run of beads that hangs free for more than three bead
// widths along the path (over the seam too) is flagged.

/** Issue bits per point (ARCHITECTURE.md). */
export const ISSUE = Object.freeze({ overhang: 1, finePattern: 2, narrow: 4, bed: 8, support: 16, seam: 32 });

import { leanLimitDeg } from './design.js';

// Layer kinds as numbers, to stay free of an import cycle with toolpath.js.
const NONE = 0;
const OUTER = 1;
const INNER = 2;

// A check's finding. Its bit is the issue of the same name, 0 when it flags no beads.
const finding = (id, severity, message) => ({ id, severity, bit: ISSUE[id] ?? 0, message });

/** Heights in whole mm, as people read them off a ruler. */
const mm = (z) => `${Math.round(z)}`;

/** "6", or "6, 30 and 50". */
const list = (parts) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]);

/**
 * Groups flagged layers into height ranges. Ranges no more than two layers
 * apart merge, so one leaning band reads as one place.
 * @param {Uint8Array} flagged per layer, 1 when the layer has a flagged bead
 * @param {Float64Array} tops each layer's top in mm, (i + 1)·h (the toolpath's
 *   layerTops, not layerZ: under the rim the path ends above the layer's top, D113)
 * @returns {{ from: number, to: number }[]} heights in mm
 */
export function heightRanges(flagged, tops) {
  const ranges = [];
  let last = -Infinity;
  for (let i = 0; i < flagged.length; i++) {
    if (!flagged[i]) continue;
    if (i - last <= 2) ranges.at(-1).to = tops[i];
    else ranges.push({ from: tops[i], to: tops[i] });
    last = i;
  }
  return ranges;
}

/**
 * "between 96 and 110 mm", "at 40–60 mm", "at 142 mm", up to three places
 * listed ("at 6–14 and 96–110 mm"), "in 5 places, from 10 to 110 mm", or ''
 * for none.
 * @param {{ from: number, to: number }[]} ranges
 * @param {'between' | 'dash'} style how a single range reads
 */
export function describeHeights(ranges, style = 'between') {
  if (ranges.length === 0) return '';
  const [{ from, to }] = ranges;
  if (ranges.length > 3) return `in ${ranges.length} places, from ${mm(from)} to ${mm(ranges.at(-1).to)} mm`;
  if (ranges.length === 1 && style === 'between' && mm(from) !== mm(to)) return `between ${mm(from)} and ${mm(to)} mm`;
  // A few places read best listed, so each band can be found on the pot.
  return `at ${list(ranges.map((r) => (mm(r.from) === mm(r.to) ? mm(r.from) : `${mm(r.from)}–${mm(r.to)}`)))} mm`;
}

/**
 * Where the hold-back keeps the Pattern less deep than it is set (D114), as
 * heights: "at 120–160 mm" (the phone's Depth dial, W11), or '' where the
 * Pattern keeps its depth all the way.
 * @param {{ h: number, layerCount: number, pattern: object | null }} m the wall model (createWallModel)
 */
export function lessDeepAt(m) {
  const lp = m.pattern;
  if (!lp) return '';
  const held = new Uint8Array(m.layerCount);
  for (let i = lp.first; i <= lp.last; i++) if (lp.held(i) < 1) held[i] = 1;
  const tops = Float64Array.from(held, (_, i) => (i + 1) * m.h);
  return describeHeights(heightRanges(held, tops), 'dash');
}

/** The same as the panel and an AI read it (W4): "Less deep at 120–160 mm, where the wall is too slim for this depth", or ''. */
export const lessDeepText = (at) => (at ? `Less deep ${at}, where the wall is too slim for this depth` : '');

// The layers with a bead that has this issue bit, 1 for each.
function flaggedLayers(tp, bit) {
  const flagged = new Uint8Array(tp.layerZ.length);
  for (let p = 0; p < tp.pointCount; p++) if (tp.issues[p] & bit) flagged[tp.layerOf[p]] = 1;
  return flagged;
}

// Bead-scale curvature (V6): the circle through each wall point and its two
// neighbours must have a radius of at least rules.curveRatio of a bead width
// (half a bead by default). At a node of the Pattern the neighbours are the
// nodes either side: the wall runs straight from node to node by design
// (D37), and the points the engine adds in between would otherwise turn every
// node into a corner, by an amount that depends only on how many points there
// are. Each place it flags is read again without the Pattern's push (W15,
// W16): where that is wide enough the Pattern makes it too fine, else the
// wall's own curve does (a Morph or a sharp corner), as on a layer with more
// points than the most a layer has (capped). Returns the layers of each.
function markCurvature(tp, limit) {
  const { path, kinds, layerOf, issues, pointCount, nodes, patternMm } = tp;
  const pattern = new Uint8Array(tp.layerZ.length);
  const curve = Uint8Array.from(tp.cappedLayers);
  // Point q's x or y (k = 0, 1) without the Pattern, which pushes it along its radius.
  const bare = (q, k) => path[3 * q + k] * (1 - patternMm[q] / Math.sqrt(path[3 * q] * path[3 * q] + path[3 * q + 1] * path[3 * q + 1]));
  // The next node from p in direction d on the same layer and wall, or −1.
  const nodeFrom = (p, d) => {
    for (let q = p + d; q >= 0 && q < pointCount; q += d) {
      if (kinds[q] !== kinds[p] || layerOf[q] !== layerOf[p]) return -1;
      if (nodes[q]) return q;
    }
    return -1;
  };
  for (let p = 1; p < pointCount - 1; p++) {
    const k = kinds[p];
    if (k !== OUTER && k !== INNER) continue;
    let a = p - 1;
    let b = p + 1;
    if (nodes?.[p]) {
      a = nodeFrom(p, -1);
      b = nodeFrom(p, 1);
      if (a < 0 || b < 0) continue;
    }
    if (kinds[a] !== k || kinds[b] !== k) continue;
    if (layerOf[a] !== layerOf[p] || layerOf[b] !== layerOf[p]) continue;
    if (circleRadius(path[3 * a] - path[3 * p], path[3 * a + 1] - path[3 * p + 1], path[3 * b] - path[3 * p], path[3 * b + 1] - path[3 * p + 1]) >= limit) continue;
    issues[p] |= ISSUE.finePattern;
    const byPattern = patternMm && (patternMm[a] || patternMm[p] || patternMm[b])
      && circleRadius(bare(a, 0) - bare(p, 0), bare(a, 1) - bare(p, 1), bare(b, 0) - bare(p, 0), bare(b, 1) - bare(p, 1)) >= limit;
    (byPattern ? pattern : curve)[layerOf[p]] = 1;
  }
  return { pattern, curve };
}

// The radius of the circle through a point and two more at (ax, ay) and (bx, by) from it; Infinity on a line.
function circleRadius(ax, ay, bx, by) {
  const cross = Math.abs(ax * by - ay * bx);
  if (cross < 1e-12) return Infinity;
  const cx = bx - ax;
  const cy = by - ay;
  return Math.sqrt((ax * ax + ay * ay) * (bx * bx + by * by) * (cx * cx + cy * cy)) / (2 * cross);
}

// The seam (D121): where each wall layer starts. A move without clay there
// that climbs more than half a layer is a step, which a person sees as a
// fault; with Planar (D129) no pot has one, and with Spiral ends (D113) only
// a pot too short for the climb to reach its level rim, at the top layer's
// seam. A seam that moves along the wall by
// more than a bead width from the seam of the layer below leaves the layer's
// start beside the layer below's instead of on it. The move is read where
// the layer below's beads lie under the layer's own: along the outline,
// which turns with a twist, and in a slanted Pattern's range along the
// drawing's columns, which turn with the slant (u less the slant's turn,
// #19). A seam that follows the twist, or a slanted Pattern's seam on its
// column, so stays in place; a fixed seam on a strongly twisted pot moves
// back along the wall by the twist each layer. It is measured as the seam's
// walk is (seamPositions in core/toolpath.js): its share of a lap times the
// plain outline round the wider of the two layers, so a walk of a bead width
// a layer (D65) is at most a bead width. The beads within two bead widths
// of such a seam are flagged.
// Returns the layers that step and that shift.
function markSeams(tp, h, w) {
  const { path, kinds, issues, layerOf, layerStarts, seamLine, seams, pointCount, model: m } = tp;
  const L = tp.layerZ.length;
  const nb = L - seamLine.length / 3;
  const stepped = new Uint8Array(L);
  const shifted = new Uint8Array(L);
  // Base layers climb with a step by design: they are not wall layers.
  for (let p = Math.max(nb < L ? layerStarts[nb] : pointCount, 1); p < pointCount; p++) {
    if (kinds[p] === NONE && path[3 * p + 2] - path[3 * p - 1] > h / 2 + 1e-9) stepped[layerOf[p]] = 1;
  }
  const lp = m.pattern;
  // Where layer i's seam lies along the drawing's columns when it and layer j are both in the range.
  const along = (i, j) => seams[i] - (lp && lp.inRange(i) && lp.inRange(j) ? lp.turn(i) : 0);
  for (let i = nb + 1; i < L; i++) {
    let d = along(i, i - 1) - along(i - 1, i);
    d -= Math.round(d);
    const round = Math.max(m.profile.at(i * h), m.profile.at((i + 1) * h)) * m.plan.unitPerimeter;
    if (Math.abs(d) * round > w + 1e-9) shifted[i] = 1;
  }
  for (let i = nb; i < L; i++) {
    if (!stepped[i] && !shifted[i]) continue;
    const sx = seamLine[3 * (i - nb)], sy = seamLine[3 * (i - nb) + 1];
    for (let p = layerStarts[i]; p < layerStarts[i + 1]; p++) {
      if (kinds[p] === NONE) continue;
      const dx = path[3 * p] - sx, dy = path[3 * p + 1] - sy;
      if (dx * dx + dy * dy < 4 * w * w) issues[p] |= ISSUE.seam;
    }
  }
  return { stepped, shifted };
}

function markBed(tp, printer, w) {
  const halfW = printer.machine.bedWidthMm / 2;
  const halfD = printer.machine.bedDepthMm / 2;
  const maxZ = printer.machine.maxHeightMm;
  let any = false;
  for (let p = 0; p < tp.pointCount; p++) {
    const x = Math.abs(tp.path[3 * p]) + w / 2;
    const y = Math.abs(tp.path[3 * p + 1]) + w / 2;
    if (x > halfW || y > halfD || tp.path[3 * p + 2] > maxZ) {
      tp.issues[p] |= ISSUE.bed;
      any = true;
    }
  }
  return any;
}

/**
 * The design-level checks (design §11). Adds curvature and bed bits to
 * tp.issues (overhang, narrow and the points-per-layer cap are set while the
 * toolpath is built) and returns one warning per failing check.
 * @param {object} tp the toolpath from buildToolpath()
 * @param {object} design normalised
 * @param {object} printer normalised
 * @returns {{ id: string, severity: string, bit: number, message: string }[]}
 */
export function designChecks(tp, design, printer) {
  const { beadWidthMm: w, layerHeightMm: h } = design.layers;
  const warnings = [];
  const warn = (id, message) => warnings.push(finding(id, 'warning', message));
  // Where these layers are, or '' for none.
  const at = (layers, style) => describeHeights(heightRanges(layers, tp.layerTops), style);

  const leaning = at(flaggedLayers(tp, ISSUE.overhang));
  if (leaning) warn('overhang', `Leans past ${Math.round(leanLimitDeg(design))}° ${leaning}`);

  // Bead support (D43, D115): a run of the Pattern's beads, or of the layer
  // on top of it, lies more than rules.supportRatio of a bead width from the
  // bead below for more than BRIDGE_BEADS bead widths (markBridges in
  // core/toolpath.js). The owner set the length, 3 bead lengths (D115,
  // 2026-12-03), and made it a warning, on #31: a span that long may sag.
  // With two walls the preview has no bead of its own on the print's inner
  // loop and connectors, so markBridges names the layers a flagged run
  // covers there (unlaidSupport), and the preview gives the print's heights:
  // more layers to name, never a finding of their own.
  const bridging = flaggedLayers(tp, ISSUE.support);
  if (bridging.includes(1)) warn('support', `Pattern bridges too far ${at(bridging.map((flag, i) => flag | tp.unlaidSupport[i]))}`);

  const { pattern, curve } = markCurvature(tp, design.rules.curveRatio * w);
  const tooFine = at(pattern, 'dash');
  const tooTight = at(curve, 'dash');
  if (tooFine || tooTight) {
    const both = [tooFine && `Pattern too fine for the bead ${tooFine}`, tooTight && `Curves too tight for the bead ${tooTight}`];
    warn('finePattern', both.filter(Boolean).join(' · '));
  }

  const narrow = at(flaggedLayers(tp, ISSUE.narrow));
  if (narrow) warn('narrow', `Too narrow for the bead ${narrow}`);

  const { stepped, shifted } = markSeams(tp, h, w);
  const steps = at(stepped);
  const shifts = at(shifted);
  if (steps || shifts) {
    const both = [steps && `steps up ${steps}`, shifts && `shifts sideways ${shifts}`];
    warn('seam', `Seam ${both.filter(Boolean).join(' and ')}`);
  }

  if (markBed(tp, printer, w)) warnings.push(finding('bed', 'error', "Doesn't fit the printer bed"));

  const ratio = h / w;
  if (ratio < 0.3 - 1e-9 || ratio > 0.65 + 1e-9) warn('layerRatio', 'Layer height is unusual for this bead');
  if (tp.simplified) warn('simplified', 'Too big for full detail, so the path has fewer points');
  if (tp.model.missingDrawing) warn('missingPattern', "The Pattern's drawing is missing, so the wall prints plain");
  if (tp.model.missingImage) warn('missingImage', "The Morph's picture isn't on this device");
  return warnings;
}

/**
 * Print-time checks for Prepare print (design §10 step 3).
 * @param {object} tp the toolpath with the final walls
 * @param {object} design normalised
 * @param {object} printer normalised
 * @param {{ skirt: Float64Array[], refills: { zMm: number }[], designWarnings: object[] }} extra
 * @returns {{ checks: object[], canExport: boolean }}
 */
export function printChecks(tp, design, printer, { skirt, refills, designWarnings }) {
  const w = design.layers.beadWidthMm;
  const checks = [];
  const { machine, prime } = printer;
  // Everything printed, the skirt too: half its box on the bed and the circle round it, both to the
  // outside of the beads, and its top, which is the pot's: the skirt is one layer high.
  let ex = 0;
  let ey = 0;
  let reach = 0;
  let top = 0;
  for (const points of [tp.path.subarray(0, 3 * tp.pointCount), ...skirt]) {
    for (let j = 0; j < points.length; j += 3) {
      const x = points[j];
      const y = points[j + 1];
      ex = Math.max(ex, Math.abs(x));
      ey = Math.max(ey, Math.abs(y));
      reach = Math.max(reach, x * x + y * y);
      top = Math.max(top, points[j + 2]);
    }
  }
  ex += w / 2;
  ey += w / 2;
  const radius = Math.sqrt(reach) + w / 2;
  const { parkX: px, parkY: py } = prime;
  const onBed = Math.max(ex, Math.abs(px)) <= machine.bedWidthMm / 2 && Math.max(ey, Math.abs(py)) <= machine.bedDepthMm / 2;
  // The end lift (and the refill park, which rises the same lift above the
  // print) must stay inside the machine too.
  const highest = Math.max(top + printer.end.liftMm, prime.parkZ + prime.liftMm);
  if (!onBed) {
    checks.push(finding('bed', 'error', "Doesn't fit the printer bed"));
  } else if (highest > machine.maxHeightMm) {
    checks.push(finding('bed', 'error', `Too tall for the printer: the nozzle has to reach ${mm(highest)} mm`));
  } else {
    checks.push({ id: 'bed', severity: 'ok', bit: 0, message: 'Fits the bed' });
  }

  // The prime (at the start and at every refill) leaves a blob of clay under
  // the park point. Over the pot or the skirt, the beads would be printed into
  // it. Clear means outside the box or the circle around everything printed.
  if (Math.abs(px) <= ex && Math.abs(py) <= ey && px * px + py * py <= radius * radius) {
    checks.push(finding('park', 'error', 'The prime point is over the pot or the skirt; move it to the side'));
  }

  const hole = design.base.hole.diameter;
  if (hole > 0 && hole < 2 * w) checks.push(finding('hole', 'warning', 'The hole is narrower than two beads and may close up'));

  if (refills.length) {
    const word = refills.length === 1 ? 'refill pause' : 'refill pauses';
    checks.push(finding('refill', 'info', `${refills.length} ${word}, at ${list(refills.map((r) => mm(r.zMm)))} mm`));
  }

  if (tp.walls === 2 && design.finish.innerWall === 'smooth' && tp.maxGapMm > 0.05) {
    checks.push(finding('wallGap', 'info', `Walls fuse in the grooves; gaps up to ${tp.maxGapMm.toFixed(1)} mm behind raised parts`));
  }

  for (const warning of designWarnings) {
    if (warning.id === 'bed') continue; // the print-time bed check above replaces it
    // Printing without the image would print a different pot, so it blocks export.
    if (warning.id === 'missingImage') checks.push({ ...warning, severity: 'error' });
    else checks.push({ ...warning });
  }
  return { checks, canExport: !checks.some((c) => c.severity === 'error') };
}
