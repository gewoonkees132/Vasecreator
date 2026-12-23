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
import { datan2 } from './math.js';

// Layer kinds as numbers, to stay free of an import cycle with toolpath.js.
const NONE = 0;
const OUTER = 1;
const INNER = 2;

/** Heights in whole mm, as people read them off a ruler. */
const mm = (z) => `${Math.round(z)}`;

/**
 * Groups flagged layers into height ranges. Ranges closer than `gap` layers
 * merge, so one leaning band reads as one place.
 * @param {Uint8Array} flagged per layer, 1 when the layer has a flagged bead
 * @param {Float64Array} tops each layer's top in mm, (i + 1)·h (the toolpath's
 *   layerTops, not layerZ: under the rim the path ends above the layer's top, D113)
 * @returns {{ from: number, to: number }[]} heights in mm
 */
export function heightRanges(flagged, tops, gap = 2) {
  const ranges = [];
  let start = -1;
  let last = -1;
  for (let i = 0; i < flagged.length; i++) {
    if (!flagged[i]) continue;
    if (start >= 0 && i - last <= gap) {
      last = i;
      continue;
    }
    if (start >= 0) ranges.push({ from: tops[start], to: tops[last] });
    start = i;
    last = i;
  }
  if (start >= 0) ranges.push({ from: tops[start], to: tops[last] });
  return ranges;
}

/**
 * "between 96 and 110 mm", "at 40–60 mm", "at 142 mm", up to three places
 * listed ("at 6–14 and 96–110 mm"), or "in 5 places, from 10 to 110 mm".
 * @param {{ from: number, to: number }[]} ranges
 * @param {'between' | 'dash'} style how a single range reads
 */
export function describeHeights(ranges, style = 'between') {
  if (ranges.length === 0) return '';
  if (ranges.length > 3) return `in ${ranges.length} places, from ${mm(ranges[0].from)} to ${mm(ranges.at(-1).to)} mm`;
  if (ranges.length > 1) {
    // A few places read best listed, so each band can be found on the pot.
    const parts = ranges.map(({ from, to }) => (mm(from) === mm(to) ? `${mm(from)}` : `${mm(from)}–${mm(to)}`));
    return `at ${parts.slice(0, -1).join(', ')} and ${parts.at(-1)} mm`;
  }
  const { from, to } = ranges[0];
  if (mm(from) === mm(to)) return `at ${mm(from)} mm`;
  return style === 'dash' ? `at ${mm(from)}–${mm(to)} mm` : `between ${mm(from)} and ${mm(to)} mm`;
}

/**
 * Where the hold-back keeps the Pattern less deep than it is set (D114), as
 * the panel and an AI read it: "Less deep at 120–160 mm", or '' where the
 * Pattern keeps its depth all the way.
 * @param {{ h: number, layerCount: number, pattern: object | null }} m the wall model (createWallModel)
 */
export function lessDeepText(m) {
  const lp = m.pattern;
  if (!lp) return '';
  const held = new Uint8Array(m.layerCount);
  let any = false;
  for (let i = lp.first; i <= lp.last; i++) {
    if (lp.held(i) < 1) {
      held[i] = 1;
      any = true;
    }
  }
  if (!any) return '';
  const tops = Float64Array.from(held, (_, i) => (i + 1) * m.h);
  return `Less deep ${describeHeights(heightRanges(held, tops), 'dash')}`;
}

function flaggedLayers(tp, bit, alsoLayers = null) {
  const flagged = new Uint8Array(tp.layerZ.length);
  let any = false;
  for (let p = 0; p < tp.pointCount; p++) {
    if (tp.issues[p] & bit) {
      flagged[tp.layerOf[p]] = 1;
      any = true;
    }
  }
  // More layers to name, never a finding of their own.
  if (alsoLayers) for (let k = 0; k < flagged.length; k++) flagged[k] |= alsoLayers[k];
  return any ? flagged : null;
}

/**
 * Whether the wall itself curves tighter than a circle of radius `limit` at
 * path point p, where the circle through p and its neighbours does (#59). That
 * one also shrinks when a layer gets more points and the wall stays the same:
 * - At a corner it is as small as the points are near. So the path is read out
 *   to a quarter bead from p either way, however close its points are, and
 *   until there the limit shrinks with the distance, as the circle does. A
 *   ripple finer than the quarter bead still shows on the way out.
 * - On the seam's ramp the path climbs a layer over a few points, and where the
 *   wall leans that takes it in or out. So a point that is not at p's height is
 *   moved there, as far as the wall without its Pattern moves between the two.
 */
function curvesTight(tp, p, limit) {
  const { path, kinds, model: m } = tp;
  const x = path[3 * p], y = path[3 * p + 1], z = path[3 * p + 2];
  // Whether the circle through p and the places a and b, in plan from p, has a radius under r.
  const under = ([ax, ay], [bx, by], r) => {
    const cx = bx - ax, cy = by - ay, cross = ax * by - ay * bx;
    return (ax * ax + ay * ay) * (bx * bx + by * by) * (cx * cx + cy * cy) < 4 * r * r * cross * cross;
  };
  const from = (q) => [path[3 * q] - x, path[3 * q + 1] - y];
  if (!under(from(p - 1), from(p + 1), limit)) return false;
  // Where the wall without its Pattern stands at p's place on the outline, at a height.
  let u = null;
  const wall = (height) => {
    u ??= m.plan.uAtAngle(datan2(y, x) - m.twistPerMm * z);
    const c = m.centrePoint(u, height);
    return [(c.x * c.bare) / c.radius, (c.y * c.bare) / c.radius];
  };
  const level = (q) => {
    const at = from(q);
    if (path[3 * q + 2] === z) return at;
    const here = wall(z), there = wall(path[3 * q + 2]);
    return [at[0] + here[0] - there[0], at[1] + here[1] - there[1]];
  };
  const reach = m.w / 4;
  const length = ([dx, dy]) => Math.sqrt(dx * dx + dy * dy);
  let a = [0, 0], b = [0, 0], far = 0;
  for (let j = 1; far < reach && kinds[p - j] === kinds[p] && kinds[p + j] === kinds[p]; j++) {
    const nextA = level(p - j), nextB = level(p + j);
    const next = (length(nextA) + length(nextB)) / 2;
    // The last step stops at the quarter bead; neighbours further off than that are read where they are.
    const share = j > 1 && next > reach ? (reach - far) / (next - far) : 1;
    a = a.map((v, k) => v + share * (nextA[k] - v));
    b = b.map((v, k) => v + share * (nextB[k] - v));
    far = Math.min(next, reach);
    if (under(a, b, (limit * far) / reach)) return true;
  }
  return false;
}

// Bead-scale curvature (V6): the circle through each wall point and its two
// neighbours must have a radius of at least rules.curveRatio of a bead width
// (half a bead by default), and where it has not, the wall there must
// (curvesTight). At a node of the Pattern the neighbours are the
// nodes either side: the wall runs straight from node to node by design
// (D37), and the points the engine adds in between would otherwise turn every
// node into a corner, by an amount that depends only on how many points there
// are.
function markCurvature(tp, limit) {
  const { path, kinds, layerOf, issues, pointCount, nodes } = tp;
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
    } else if (!curvesTight(tp, p, limit)) continue;
    if (kinds[a] !== k || kinds[b] !== k) continue;
    if (layerOf[a] !== layerOf[p] || layerOf[b] !== layerOf[p]) continue;
    const ax = path[3 * a] - path[3 * p];
    const ay = path[3 * a + 1] - path[3 * p + 1];
    const bx = path[3 * b] - path[3 * p];
    const by = path[3 * b + 1] - path[3 * p + 1];
    const cross = Math.abs(ax * by - ay * bx);
    if (cross < 1e-12) continue;
    const cx = bx - ax;
    const cy = by - ay;
    const radius = Math.sqrt((ax * ax + ay * ay) * (bx * bx + by * by) * (cx * cx + cy * cy)) / (2 * cross);
    if (radius < limit) issues[p] |= ISSUE.finePattern;
  }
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
// Returns the layers that step and that shift, or null for none.
function markSeams(tp, h, w) {
  const { path, kinds, issues, layerOf, layerStarts, seamLine, seams, pointCount, model: m } = tp;
  const L = tp.layerZ.length;
  const nb = L - seamLine.length / 3;
  const stepped = new Uint8Array(L);
  const shifted = new Uint8Array(L);
  let steps = false;
  let shifts = false;
  // Base layers climb with a step by design: they are not wall layers.
  for (let p = Math.max(nb < L ? layerStarts[nb] : pointCount, 1); p < pointCount; p++) {
    if (kinds[p] === NONE && path[3 * p + 2] - path[3 * p - 1] > h / 2 + 1e-9) {
      stepped[layerOf[p]] = 1;
      steps = true;
    }
  }
  const lp = m.pattern;
  // Where layer i's seam lies along the drawing's columns when it and layer j are both in the range.
  const along = (i, j) => seams[i] - (lp && lp.inRange(i) && lp.inRange(j) ? lp.turn(i) : 0);
  for (let i = nb + 1; i < L; i++) {
    let d = along(i, i - 1) - along(i - 1, i);
    d -= Math.round(d);
    const round = Math.max(m.profile.at(i * h), m.profile.at((i + 1) * h)) * m.plan.unitPerimeter;
    if (Math.abs(d) * round > w + 1e-9) {
      shifted[i] = 1;
      shifts = true;
    }
  }
  if (!steps && !shifts) return null;
  for (let i = nb; i < L; i++) {
    if (!stepped[i] && !shifted[i]) continue;
    const sx = seamLine[3 * (i - nb)], sy = seamLine[3 * (i - nb) + 1];
    for (let p = layerStarts[i]; p < layerStarts[i + 1]; p++) {
      if (kinds[p] === NONE) continue;
      const dx = path[3 * p] - sx, dy = path[3 * p + 1] - sy;
      if (dx * dx + dy * dy < 4 * w * w) issues[p] |= ISSUE.seam;
    }
  }
  return { stepped: steps ? stepped : null, shifted: shifts ? shifted : null };
}

/** Half extents the part needs on the bed, centreline plus half a bead. */
function footprintExtent(tp, w) {
  let ex = 0;
  let ey = 0;
  let top = 0;
  for (let p = 0; p < tp.pointCount; p++) {
    ex = Math.max(ex, Math.abs(tp.path[3 * p]));
    ey = Math.max(ey, Math.abs(tp.path[3 * p + 1]));
    top = Math.max(top, tp.path[3 * p + 2]);
  }
  return { ex: ex + w / 2, ey: ey + w / 2, top };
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
  const { curveRatio } = design.rules;
  markCurvature(tp, curveRatio * w);
  const offBed = markBed(tp, printer, w);
  const warnings = [];

  const overhang = flaggedLayers(tp, ISSUE.overhang);
  if (overhang) {
    warnings.push({
      id: 'overhang', severity: 'warning', bit: ISSUE.overhang,
      message: `Leans past ${Math.round(leanLimitDeg(design))}° ${describeHeights(heightRanges(overhang, tp.layerTops))}`,
    });
  }

  // Bead support (D43, D115): a run of the Pattern's beads, or of the layer
  // on top of it, lies more than rules.supportRatio of a bead width from the
  // bead below for more than BRIDGE_BEADS bead widths (markBridges in
  // core/toolpath.js). The owner set the length, 3 bead lengths (D115,
  // 2026-12-03), and made it a warning, on #31: a span that long may sag.
  // With two walls the preview has no bead of its own on the print's inner
  // loop and connectors, so markBridges names the layers a flagged run
  // covers there (unlaidSupport), and the preview gives the print's heights.
  const support = flaggedLayers(tp, ISSUE.support, tp.unlaidSupport);
  if (support) {
    warnings.push({
      id: 'support', severity: 'warning', bit: ISSUE.support,
      message: `Pattern bridges ${describeHeights(heightRanges(support, tp.layerTops))}`,
    });
  }

  const fine = flaggedLayers(tp, ISSUE.finePattern);
  if (fine) {
    warnings.push({
      id: 'finePattern', severity: 'warning', bit: ISSUE.finePattern,
      message: `Pattern finer than the bead can print ${describeHeights(heightRanges(fine, tp.layerTops), 'dash')}`,
    });
  }

  const narrow = flaggedLayers(tp, ISSUE.narrow);
  if (narrow) {
    warnings.push({
      id: 'narrow', severity: 'warning', bit: ISSUE.narrow,
      message: `Too narrow for the bead ${describeHeights(heightRanges(narrow, tp.layerTops))}`,
    });
  }

  const seam = markSeams(tp, h, w);
  if (seam) {
    const { stepped, shifted } = seam;
    const step = stepped ? `steps up ${describeHeights(heightRanges(stepped, tp.layerTops))}` : '';
    const shift = shifted ? `shifts sideways ${describeHeights(heightRanges(shifted, tp.layerTops))}` : '';
    warnings.push({ id: 'seam', severity: 'warning', bit: ISSUE.seam, message: `Seam ${[step, shift].filter(Boolean).join(' and ')}` });
  }

  if (offBed) warnings.push({ id: 'bed', severity: 'error', bit: ISSUE.bed, message: "Doesn't fit the printer bed" });

  const ratio = h / w;
  if (ratio < 0.3 - 1e-9 || ratio > 0.65 + 1e-9) {
    warnings.push({ id: 'layerRatio', severity: 'warning', bit: 0, message: 'Layer height is unusual for this bead' });
  }

  if (tp.simplified) {
    warnings.push({ id: 'simplified', severity: 'warning', bit: 0, message: 'Too big for full detail, so the path has fewer points' });
  }

  if (tp.model.missing.length) {
    warnings.push({ id: 'missingPattern', severity: 'warning', bit: 0, message: "A pattern in this design isn't available, so it prints plain" });
  }
  if (tp.model.missingImages?.length) {
    warnings.push({ id: 'missingImage', severity: 'warning', bit: 0, message: 'An image pattern is missing on this device' });
  }
  return warnings;
}

function list(values) {
  const parts = values.map(mm);
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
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
  const halfW = machine.bedWidthMm / 2;
  const halfD = machine.bedDepthMm / 2;
  let { ex, ey, top } = footprintExtent(tp, w);
  for (const loop of skirt) {
    for (let j = 0; j < loop.length; j += 3) {
      ex = Math.max(ex, Math.abs(loop[j]) + w / 2);
      ey = Math.max(ey, Math.abs(loop[j + 1]) + w / 2);
    }
  }
  const parkInside = Math.abs(prime.parkX) <= halfW && Math.abs(prime.parkY) <= halfD;
  // The end lift (and the refill park, which rises the same lift above the
  // print) must stay inside the machine too.
  const tallEnough = top + printer.end.liftMm <= machine.maxHeightMm && prime.parkZ + prime.liftMm <= machine.maxHeightMm;
  if (ex <= halfW && ey <= halfD && parkInside && tallEnough) {
    checks.push({ id: 'bed', severity: 'ok', bit: 0, message: 'Fits the bed' });
  } else if (ex <= halfW && ey <= halfD && parkInside) {
    checks.push({
      id: 'bed', severity: 'error', bit: ISSUE.bed,
      message: `Too tall for the printer: the nozzle has to reach ${mm(Math.max(top + printer.end.liftMm, prime.parkZ + prime.liftMm))} mm`,
    });
  } else {
    checks.push({ id: 'bed', severity: 'error', bit: ISSUE.bed, message: "Doesn't fit the printer bed" });
  }

  // The prime (at the start and at every refill) leaves a blob of clay under
  // the park point. Over the pot or the skirt, the beads would be printed into
  // it. Clear means outside the box or the circle around everything printed.
  let reach = 0;
  const reachOf = (x, y) => { reach = Math.max(reach, x * x + y * y); };
  for (let p = 0; p < tp.pointCount; p++) reachOf(tp.path[3 * p], tp.path[3 * p + 1]);
  for (const loop of skirt) for (let j = 0; j < loop.length; j += 3) reachOf(loop[j], loop[j + 1]);
  const radius = Math.sqrt(reach) + w / 2;
  const { parkX: px, parkY: py } = prime;
  if (Math.abs(px) <= ex && Math.abs(py) <= ey && px * px + py * py <= radius * radius) {
    checks.push({ id: 'park', severity: 'error', bit: 0, message: 'The prime point is over the pot or the skirt; move it to the side' });
  }

  const hole = design.base.hole.diameter;
  if (hole > 0 && hole < 2 * w) {
    checks.push({ id: 'hole', severity: 'warning', bit: 0, message: 'The hole is narrower than two beads and may close up' });
  }

  if (refills.length) {
    const word = refills.length === 1 ? 'refill pause' : 'refill pauses';
    checks.push({ id: 'refill', severity: 'info', bit: 0, message: `${refills.length} ${word}, at ${list(refills.map((r) => r.zMm))} mm` });
  }

  if (tp.walls === 2 && design.finish.innerWall === 'smooth' && tp.maxGapMm > 0.05) {
    checks.push({
      id: 'wallGap', severity: 'info', bit: 0,
      message: `Walls fuse in the grooves; gaps up to ${tp.maxGapMm.toFixed(1)} mm behind raised parts`,
    });
  }

  for (const warning of designWarnings) {
    if (warning.id === 'bed') continue; // the print-time bed check above replaces it
    // Printing without the image would print a different pot, so it blocks export.
    if (warning.id === 'missingImage') checks.push({ ...warning, severity: 'error' });
    else checks.push({ ...warning });
  }
  return { checks, canExport: !checks.some((c) => c.severity === 'error') };
}
