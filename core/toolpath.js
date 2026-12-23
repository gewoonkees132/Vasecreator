// The toolpath: layer grid, seam and ramp, wall evaluation, base infill and
// walls (research §5.1, §5.4 stages 2–6 and 5b; design §9.3, §9.4, §10).
//
// The path is one continuous line of beads. Layer i has its top at
// z_i = (i + 1)·h. A wall layer starts at its seam, at the height where the
// layer below ended, and on the wall's body climbs one layer height over the
// seam ramp (a number of points, D67), then runs flat back to the seam, where
// the next layer starts. Every bead therefore sits one layer height above the
// bead below it, with no travel between layers (D10). With the seam style
// Planar, the standard (layers.seam.style, D129, issue #43), every wall layer
// is on the body: the first wall layer above a flat one too, its bead as
// high as the gap over the flat layer, from nothing to a full layer over its
// ramp, and the top layer, which climbs to the rim; the path stops
// TOP_STOP_BEADS bead widths before the top layer's seam, on its inner loop
// with two walls. With Spiral ends the ends grow and thin
// the bead instead (D113, issue #18): the first wall layer above a flat one
// (the bed's first layer, or a base) climbs the whole lap, so its bead grows
// from nothing to a full layer with less clay where it is lower; the top
// layer is level and its bead thins out to nothing over the layer under it,
// which climbs the whole lap up to the rim. Between those and the ramp the
// climb changes over CLIMB_LAYERS layers, so the gap to the bead below stays
// between one and 1 + 1/CLIMB_LAYERS layer heights, with no step up at the
// seam; the layers under the rim climb that much more than a layer each, to
// take up the level top layer's, and so end above their own top (layerZ).
// A pot too short for both (the top layer fewer than CLIMB_LAYERS + 1 layers
// above the growing bead's, F) keeps a no-clay step at the top layer's seam
// of what the climb could not reach, 1 − (top − F − 1)/CLIMB_LAYERS layers,
// and its top bead follows the gap under the rim. One whose only wall layer
// above the flat one is the top layer (two layers on the bed, or one above a
// base) lays it level with a full bead and steps up a whole layer at its
// seam, which the seam check warns about (D121). Every point carries the
// height of the bead ending there (heights), which the G-code's flow and the
// preview follow. Base layers are flat (rings included) and climb with a
// short no-clay step at the seam. A seam that moves along the wall by up to
// a bead width changes the gap over the ramp by at most that width / ramp
// length.
//
// The wall point is P = B(z, u) + D(z, u)·d̂: B the footprint outline scaled
// by the profile radius and turned by the twist, d̂ its radial direction in
// XY, and D the displacement in mm: the Pattern (design.pattern,
// core/layer-pattern.js), with u riding on the outline, so it follows the
// twist.
//
// The Pattern is per layer and per node (D37, D39): inside its range every
// layer has the same N nodes at u = j / N and, crisp, no other points (D58):
// the outline and the Morph are followed at the nodes.
// With Soften on, the same k points sit in every gap (D59), so a layer has
// N·(k + 1) points and every (k + 1)-th is a node. The seam sits on one
// column of the drawing there, the same on every layer (D65, D66), and the
// ramp runs over whole cells: the climb is shared out evenly
// over those points, and so is the change from the row below to the layer's
// own, so the path never steps sideways at the seam (D60). It is
// exempt from the overhang rule: that one looks at the pot before the
// Pattern (#10). Where a run of the Pattern's beads lies more than
// rules.supportRatio of a bead width from the bead below for more than
// BRIDGE_BEADS bead widths along the path, it bridges, and that is a
// warning (D43, D115; a note before, #11): markBridges reads it on the path.
// Where the wall is too slim for the depth, so that a bead would come under
// two bead widths from the middle, the Pattern holds back by itself, one
// share of its depth a layer, read on the path as it is laid (holdBack, D114).
//
// Phase 2: the geometry morph M(z, u) (core/morph.js) is added to the profile
// radius before the footprint, D and the minimum-radius clamp, so the walls,
// the base, the checks and the size all see the morphed form. A morph map may
// be an image ('img:…', sampled from the Raster passed in `images`).

import { PI, TAU, datan2, dcos, dsin, radians } from './math.js';
import { createLayerPattern } from './layer-pattern.js';
import { createProfile } from './profile.js';
import { createPlan } from './plan.js';
import { ISSUE, curvesTight } from './checks.js';
import { leanLimitMm } from './design.js';
import { createMorph } from './morph.js';
import { baseInfill, wholePairs } from './base-infill.js';

/** What the move ending at a point is (ARCHITECTURE.md, PreviewResult.kinds). */
export const KIND = Object.freeze({ none: 0, outer: 1, inner: 2, base: 3, connector: 4 });

export const MIN_POINTS_PER_LAYER = 64;
export const MAX_POINTS_PER_LAYER = 1600;
/**
 * Points one toolpath may have, so a huge pot at fine settings (1 m tall at
 * 0.2 mm layers, or a 1 m base at a 0.5 mm bead, which would be hundreds of
 * millions of points) can't hang the worker or run it out of memory. Three
 * quarters go to the walls and a quarter to the base. Over budget, points
 * are spaced further apart and the toolpath says `simplified`. The preview
 * gets less: it is drawn as well.
 */
export const MAX_TOOLPATH_POINTS = 4_000_000;
export const MAX_PREVIEW_POINTS = 2_000_000;
/**
 * Wall layers over which the climb changes between the seam ramp and a climb
 * the whole lap long, over the growing bead and under the level top (D113;
 * Spiral ends only, D129).
 * The gap to the bead below stays near 1 + 1/CLIMB_LAYERS layer heights,
 * 1.17 h, inside the 1.25 h D68 allowed. Six, not five (1.2 h): where a
 * Pattern's first row walks back a bead width to its column (D65) on one of
 * these laps, the next lap's ramp lies a little ahead of the one under it,
 * and with five a Rib 2×2 came to 1.26 h at the foot (1.21 h with six).
 */
export const CLIMB_LAYERS = 6;
/**
 * How far before its seam the top layer stops with Planar, in bead widths
 * along the path (D129): on its last point at least this far. The builder's
 * two (issue #43), to tune on the printer.
 */
export const TOP_STOP_BEADS = 2;
// Steps across the turn over three layers when a twisted layer looks for
// the place on the layer below under its bead (buildToolpath).
const SAME_PLACE_STEPS = 64;
// The share of a layer an outer bead rises into an inner loop's height
// before it counts as beside it (rampBeside): a bead's rounded top corner
// against the inner bead's bottom one. The tests read the outer wall beside
// an inner loop so too.
const BESIDE_SHARE = 0.05;
/**
 * The longest a run of the Pattern's beads may hang free of the bead below,
 * in bead widths, before bead support warns (D115): clay carries a short
 * span. Three bead widths (24 mm on the presets' 8 mm bead) is the owner's
 * "3 bead lengths" (D115, 2026-12-03), and the warning past it is the
 * owner's too, on #31.
 */
export const BRIDGE_BEADS = 3;

// Widest radius of the profile curve over the layer tops (and the ends).
function widestProfileRadius(profile, H, h) {
  let widest = Math.max(profile.at(0), profile.at(H));
  for (let z = h; z < H; z += h) widest = Math.max(widest, profile.at(z));
  return widest;
}

/**
 * Everything needed to evaluate wall points for one design, precomputed once.
 * @param {object} design a normalised design
 * @param {{ layerPatterns?: object[] }} library
 * @param {{ images?: Map<string, object> }} [options]
 */
export function createWallModel(design, library, { images } = {}) {
  const { form, layers, base } = design;
  const h = layers.layerHeightMm;
  const w = layers.beadWidthMm;
  const H = form.height;
  const layerCount = Math.max(1, Math.round(H / h));
  // Whole pairs only (D76): in on one layer, back out to the seam on the next.
  const baseLayers = wholePairs(base.layers, layerCount);
  const baseTop = baseLayers * h;
  const profile = createProfile(form.profile);
  const plan = createPlan(form.plan);
  const twistPerMm = radians(form.twist.degrees) / H;
  const rMin = 2 * w;
  const widestMm = form.morph ? widestProfileRadius(profile, H, h) * plan.unitPerimeter : 0;
  const morph = createMorph(design, { images, perimeterMm: widestMm });
  /** A Pattern whose drawing can't be found prints plain and is reported, so an old design still opens. */
  const missing = [];
  /** The morph's image map when this device doesn't have it. */
  const missingImages = morph?.missingImage ? [design.form.morph.map] : [];
  const pattern = createLayerPattern(design, library, {
    profile, unitPerimeter: plan.unitPerimeter, layerCount, baseLayers, maxNodes: MAX_POINTS_PER_LAYER,
    facetAt: morph?.facetAt,
  });
  if (pattern?.missing) missing.push(pattern.drawing);
  const lp = pattern?.active ? pattern : null;
  const morphOn = !!morph && morph.amplitude > 0;
  const morphAmp = morphOn ? morph.amplitude : 0;
  /** The morph's radial push in mm at height z, position u (0 without a morph). */
  const morphAt = morphOn ? morph.at : () => 0;
  // Least and most push around at height z, for the base infill and the skirt.
  function morphRange(z) {
    if (!morphOn) return { lo: 0, hi: 0 };
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k < 256; k++) {
      const v = morphAt(z, k / 256);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    return { lo, hi };
  }
  // The overhang limit (#10): a layer may move sideways until only the rest
  // share of its bead still lies on the bead below.
  const stepLimit = leanLimitMm(design);
  const supportLimit = design.rules.supportRatio * w;

  /** The wall layer a height lies on: layer i runs from i·h up to its top at (i + 1)·h. */
  const layerAt = (z) => Math.max(0, Math.ceil(z / h - 1e-6) - 1);
  /** The Pattern's displacement in mm on wall layer i at u (0 outside its range). */
  const patternAt = lp ? lp.at : () => 0;

  /**
   * The displacement D in mm at height z, position u: the Pattern of
   * `layer` (by default the layer z lies on; the toolpath passes it, as the
   * first point of a ramp sits on the layer below's top).
   */
  function displacement(z, u, layer = layerAt(z)) {
    return lp ? lp.at(layer, u) : 0;
  }

  let tz = NaN, tc = 1, ts = 0;
  const twist = { c: 1, s: 0 };
  /** cos and sin of the twist angle at height z. */
  function twistAt(z) {
    if (z !== tz) {
      tz = z;
      const a = twistPerMm * z;
      tc = dcos(a);
      ts = dsin(a);
    }
    twist.c = tc;
    twist.s = ts;
    return twist;
  }

  const unitXY = new Float64Array(2);
  const centre = { x: 0, y: 0, D: 0, P: 0, radius: 0, bare: 0, unitLength: 1, narrow: false };
  /**
   * The outer wall's centreline at outline position u and height z (on wall
   * layer `layer`, by default the one z lies on): the toolpath's wall point
   * and the CAD solid's skeleton (core/cad.js). The returned object is
   * reused; copy what you need before the next call. D is the displacement
   * (P, the Pattern), radius the distance along the
   * unit outline (|unit| = unitLength), bare that radius without the Pattern
   * (for the overhang check, D43), narrow whether the minimum radius clamped it.
   * `below` is the share of the Pattern still on the row of the layer below
   * (the start of a layer, D60).
   */
  function centrePoint(u, z, layer = layerAt(z), below = 0) {
    plan.unitPoint(u, unitXY);
    const unitLength = Math.sqrt(unitXY[0] * unitXY[0] + unitXY[1] * unitXY[1]);
    const P = lp ? lp.at(layer, u, below) : 0;
    const D = P;
    let narrow = false;
    let base = profile.at(z);
    if (morphOn) {
      base += morphAt(z, u);
      if (base < rMin) { base = rMin; narrow = true; }
    }
    let radius = base * unitLength + D;
    // A hair of slack: a circle of exactly r_min must not flag itself.
    if (radius < rMin - 1e-9) { radius = rMin; narrow = true; }
    let bare = radius;
    if (P !== 0) {
      bare = base * unitLength + D - P;
      if (bare < rMin - 1e-9) bare = rMin;
    }
    const t = twistAt(z);
    const s = radius / unitLength;
    centre.x = (unitXY[0] * t.c - unitXY[1] * t.s) * s;
    centre.y = (unitXY[0] * t.s + unitXY[1] * t.c) * s;
    centre.D = D;
    centre.P = P;
    centre.radius = radius;
    centre.bare = bare;
    centre.unitLength = unitLength;
    centre.narrow = narrow;
    return centre;
  }

  const model = {
    design, h, w, H, layerCount, baseLayers, baseTop, profile, plan, twistPerMm, rMin,
    missing, missingImages, stepLimit, supportLimit,
    patternAt, displacement, layerAt, twistAt, centrePoint,
    morph: morphOn ? morph : null, morphAmp, morphAt, morphRange,
    /** The Pattern (core/layer-pattern.js) when it prints, else null. */
    pattern: lp,
    /** Points per layer in the Pattern's range: N·(k + 1), the same on every layer there. */
    patternPoints: 0,
    /** The seam style Planar (D129), not Spiral ends (D113): every wall layer climbs over its ramp alone. */
    planar: layers.seam.style !== 'spiralEnds',
  };
  // The nodes alone when crisp; with Soften the same extra points in each gap (D58, D59).
  if (lp) {
    model.patternPoints = lp.pointsPerLayer;
    holdBack(model);
  }
  return model;
}

/**
 * Room the hold-back leaves between the deepest bead and two bead widths
 * from the axis (D114), in mm. With none, the deepest bead came 4e-15 mm
 * under rMin on the 64 pots of #26 and its edge cases, which is rounding.
 * A hundredth of a mm, finer than any print, clears it, and leaves
 * a little for points between the ones read (a layer the point budget caps
 * lower).
 */
export const HOLD_SLACK_MM = 0.01;

/**
 * The hold-back (D114): where the wall is too slim for the drawing's full
 * depth, every node of a layer keeps the same share of it, so no bead of
 * the Pattern comes nearer the axis than two bead widths (rMin) and none is
 * clamped there (`narrow`). A row is held only for its own depth at each
 * place, where its own beads, or those of the seam ramp of the layer above,
 * which starts on it, would come under rMin: held for the deepest any row
 * goes there, Herringbone's rows on the Oval flask's foot kept 2.2–4.4 mm
 * clear of it. The share is read on every outer wall point as buildToolpath
 * lays it, at its own height: a layer starts on the row below and changes to
 * its own over the seam ramp (D60), so a point there holds both rows.
 * Layers are read from the top down: a layer keeps as much as its own
 * points let it, and the row below it as much as what is left on the ramp
 * lets it, so the share is never less than one point needs. With two walls
 * (finish.walls, so the preview holds as the print does) the inner loops
 * stand behind the rows next to them
 * (innerWallDepths, D123): those rows fit at each of the loop's own points
 * too, and the rows that set a smooth loop, which also keeps within
 * stepLimit of the next layer's, are held for it first. Where the shape
 * itself is narrower than rMin the Pattern can't help, and that place
 * doesn't count; at rMin, or within the slack of it, the Pattern keeps none
 * of its depth. Computed, not stored: the design keeps its depth.
 * @param {ReturnType<typeof createWallModel>} m
 */
function holdBack(m) {
  const { pattern: lp, profile, plan, h, rMin, layerCount: L, baseLayers: nb, design } = m;
  const top = L - 1;
  const seams = seamPositions(m);
  const shares = new Float64Array(L).fill(1);
  const unit = new Float64Array(2);
  // The room for the Pattern at u, height z: how far in from the wall the
  // deepest bead may go, 0 where the wall is at rMin or within the slack of
  // it. -1 where the shape is narrow already, as centrePoint reads it: the
  // Pattern can't help there, and that place doesn't count. `less` is what
  // an inner loop needs more than the outer wall (innerLess): where only
  // that is missing there is no room, not a place that doesn't count. The
  // outer wall is not clamped there, so a Pattern that came back would jump in.
  const roomAt = (u, z, less = 0) => {
    plan.unitPoint(u, unit);
    const unitLength = Math.sqrt(unit[0] * unit[0] + unit[1] * unit[1]);
    let base = profile.at(z);
    if (m.morph) {
      base += m.morphAt(z, u);
      if (base < rMin) return -1;
    }
    const room = base * unitLength - rMin;
    if (room < -1e-9) return -1;
    return Math.max(room - less - HOLD_SLACK_MM, 0);
  };
  // How far in layer i's own row reaches at u, unheld.
  const reachAt = (i, u) => (lp.inRange(i) ? Math.max(0, -lp.at(i, u)) : 0);
  const n2 = 2 * lp.pointsPerLayer;
  const gridU = (i, g) => g / n2 + lp.turn(i);
  // Each layer's furthest reach, and a quick look at whether its heights leave room for it.
  const reach = new Float64Array(L);
  for (let i = lp.first; i <= lp.last; i++) {
    for (let g = 0; g < n2; g++) reach[i] = Math.max(reach[i], reachAt(i, gridU(i, g)));
  }
  let unitLeast = Infinity;
  for (let k = 0; k < 256; k++) {
    plan.unitPoint(k / 256, unit);
    unitLeast = Math.min(unitLeast, Math.sqrt(unit[0] * unit[0] + unit[1] * unit[1]));
  }
  const roomy = (z0, z1, wanted) => {
    let least = Infinity;
    const steps = Math.max(2, Math.ceil((8 * (z1 - z0)) / h));
    for (let k = 0; k <= steps; k++) {
      const z = z0 + ((z1 - z0) * k) / steps;
      least = Math.min(least, (profile.at(z) + (m.morph ? m.morphRange(z).lo : 0)) * unitLeast);
    }
    // Some to spare for a profile that dips between the heights looked at.
    return least - rMin - HOLD_SLACK_MM - 0.5 >= wanted;
  };

  // Two walls: the rows each inner loop stands behind fit at its height, at
  // each of the loop's own points (innerLoop: from the layer's seam, at the
  // print's points a layer). On an oval or a turned Pattern a place between
  // the Pattern's own points is slimmer.
  const walls2 = design.finish.walls === 2;
  const smooth = walls2 && design.finish.innerWall === 'smooth';
  // An inner loop lies `spacing` inside the wall and may come in to
  // max(rMin − spacing, w / 2) (innerPoint): to rMin less the spacing, as
  // the outer wall to rMin, until the walls are more than 1.5 bead widths
  // apart; past that to half a bead, so it needs this much more room than
  // the outer wall (the audit of 2026-12-04: walls 20 mm apart on a
  // cylinder of radius 30 left Knit's inner loops narrow in the print).
  const spacing = design.finish.wallSpacingMm;
  const innerLess = Math.max(rMin - spacing, m.w / 2) - (rMin - spacing);
  const cap = layerCapOf(m, 2, MAX_TOOLPATH_POINTS);
  const topInner = topHasInnerLoop(m);
  const hasLoop = (j) => j >= nb && j <= top && (j < top || topInner);
  if (walls2 && !smooth) {
    // Following the Pattern, the loop stands behind its own row and, where
    // the layer above comes down beside it (D113), that row too.
    const fit = (i, j) => {
      if (!hasLoop(j)) return;
      const z = layerTop(m, j);
      if (roomy(z, z, reach[i] + innerLess)) return;
      const { n } = pointsAround(m, j * h, (j + 1) * h, cap);
      for (let k = 0; k < n; k++) {
        const u = seams[j] + k / n;
        const room = roomAt(u, z, innerLess);
        const r = reachAt(i, u);
        if (room >= 0 && r > 0) shares[i] = Math.min(shares[i], room / r);
        // On an oval the loop can lack room beside a place the row reaches in: the layer is out all round.
        else if (room === 0 && innerLess > 0 && reach[i] > 0) shares[i] = 0;
      }
    };
    for (let i = lp.first; i <= lp.last; i++) {
      fit(i, i);
      if (i - 1 >= 0 && besideAbove(m, i - 1)) fit(i, i - 1);
    }
  }

  // Smooth, the loop stands behind the deepest point of the rows beside it
  // all round, and within stepLimit of the next layer's (innerWallDepths,
  // D123): where a loop has less room than that, the rows that set it keep
  // what it has, by turns until every loop fits.
  if (smooth) {
    let most = 0;
    for (let i = lp.first; i <= lp.last; i++) most = Math.max(most, reach[i], -rowLeast(lp, i));
    const loopRoom = new Float64Array(L).fill(Infinity);
    let any = false;
    for (let j = nb; j <= top; j++) {
      if (!hasLoop(j)) continue;
      const z = layerTop(m, j);
      if (roomy(z, z, most + innerLess)) continue;
      const { n } = pointsAround(m, j * h, (j + 1) * h, cap);
      for (let k = 0; k < n; k++) {
        const room = roomAt(seams[j] + k / n, z, innerLess);
        if (room >= 0 && room < loopRoom[j]) loopRoom[j] = room;
      }
      any = true;
    }
    const value = new Float64Array(L);
    const source = new Int32Array(L);
    const need = new Float64Array(L);
    for (let pass = 0; any && pass < 64; pass++) {
      lp.setHold(shares);
      const { depths, from } = innerWallRows(m, cap);
      // innerWallDepths' up and down passes, keeping the layer each value comes from.
      for (let i = nb; i < L; i++) [value[i], source[i]] = [depths[i], i];
      for (let i = nb + 1; i < L; i++) if (value[i - 1] + m.stepLimit < value[i]) [value[i], source[i]] = [value[i - 1] + m.stepLimit, source[i - 1]];
      for (let i = L - 2; i >= nb; i--) if (value[i + 1] + m.stepLimit < value[i]) [value[i], source[i]] = [value[i + 1] + m.stepLimit, source[i + 1]];
      // Each row once a pass, by the most any loop it sets needs.
      need.fill(1);
      for (let j = nb; j <= top; j++) {
        if (!(loopRoom[j] < Infinity) || value[j] >= -loopRoom[j] - 1e-9) continue;
        const k = source[j];
        const f = Math.max((loopRoom[j] + Math.abs(j - k) * m.stepLimit) / -depths[k], 0);
        const rows = from[k] === INNER_FROM.own ? [k] : from[k] === INNER_FROM.below ? [k - 1] : from[k] === INNER_FROM.ramp ? [k - 1, k] : from[k] === INNER_FROM.rampAbove ? [k, k + 1] : [k + 1];
        for (const r of rows) if (lp.inRange(r)) need[r] = Math.min(need[r], f);
      }
      let changed = false;
      for (let i = lp.first; i <= lp.last; i++) {
        if (need[i] < 1 && shares[i] > 0) {
          shares[i] *= need[i];
          changed = true;
        }
      }
      if (!changed) break;
    }
    // The outer wall reads the rows unheld again.
    lp.setHold(new Float64Array(L).fill(1));
  }

  // The outer wall, from the layer above the range down: each point's room,
  // and how far in the layer's own row and the row below reach there. Read
  // at the points the preview and the print lay, each as many a layer as its
  // point budget allows (layerCapOf): MAX_POINTS_PER_LAYER on any usual pot,
  // fewer on one of thousands of layers, where Soften's curve dips between
  // the points of one layout and not the other (the audit of 2026-12-04).
  const caps = [...new Set([layerCapOf(m, 1, MAX_PREVIEW_POINTS), layerCapOf(m, design.finish.walls, MAX_TOOLPATH_POINTS)])];
  const most = caps.length * (MAX_POINTS_PER_LAYER + 4);
  const pRoom = new Float64Array(most);
  const pOwn = new Float64Array(most);
  const pBelow = new Float64Array(most);
  const rampPoints = design.layers.seam.rampPoints;
  for (let i = Math.min(lp.last + 1, top); i >= Math.max(lp.first, 1); i--) {
    const z0 = layerTop(m, i - 1);
    if (roomy(z0, layerTop(m, i), Math.max(reach[i], reach[i - 1]))) continue;
    // Laid out as buildToolpath lays the layer: from where the layer below
    // ended (stepOnto, all on the row below) round to its seam.
    let ahead = seams[i] - seams[i - 1];
    ahead -= Math.round(ahead);
    const u0 = ahead < 0 ? seams[i] - ahead : seams[i];
    const u1 = seams[i] + 1;
    const span = u1 - u0;
    const off = lp.turn(i);
    let c = 0;
    const visit = (u, z, share) => {
      // A ramp's last point is on its own row, whatever the rounding says.
      const below = share < 1e-9 ? 0 : share > 1 - 1e-9 ? 1 : share;
      pRoom[c] = roomAt(u, z);
      pOwn[c] = (1 - below) * reachAt(i, u);
      pBelow[c] = below * reachAt(i - 1, u);
      c++;
    };
    for (const layerCap of caps) {
      const { n } = pointsAround(m, i * h, (i + 1) * h, layerCap);
      const onGrid = lp.inRange(i) && n <= MAX_POINTS_PER_LAYER;
      const rampCells = onGrid ? patternRampCells(m) : 0;
      const rampSteps = Math.max(1, Math.min(rampPoints, Math.floor(n / 2)));
      const gFirst = Math.floor((u0 - off) * n + 1e-7) + 1;
      const gEnd = (u1 - off) * n - 1e-7;
      const count = onGrid ? Math.max(0, Math.ceil(gEnd) - gFirst) + 1 : Math.max(1, Math.round(n * span));
      visit(u0, z0, 1);
      for (let j = 0; j <= count; j++) {
        const u = onGrid ? (j === 0 ? u0 : j === count ? u1 : (gFirst + j - 1) / n + off) : j === count ? u1 : u0 + (span * j) / count;
        let ramp = 1;
        if (j === 0) ramp = 0;
        else if (rampCells > 0) ramp = Math.min(((u - u0) * lp.nodes) / rampCells, 1);
        else ramp = Math.min(j / rampSteps, 1);
        const z = i < top || m.planar ? wallHeight(m, i, j === count ? 1 : (u - u0) / span, ramp) : (i + 1) * h;
        visit(u, z, 1 - ramp);
      }
    }
    // The layer's own share first, as if the row below took no room; then
    // the row below's, from what is left.
    let own = shares[i];
    for (let k = 0; k < c; k++) if (pRoom[k] >= 0 && pOwn[k] > 0) own = Math.min(own, pRoom[k] / pOwn[k]);
    own = Math.max(own, 0);
    if (lp.inRange(i)) shares[i] = own;
    let below = shares[i - 1];
    for (let k = 0; k < c; k++) {
      if (pRoom[k] < 0 || pBelow[k] <= 0) continue;
      below = Math.min(below, Math.max(pRoom[k] - own * pOwn[k], 0) / pBelow[k]);
    }
    if (lp.inRange(i - 1)) shares[i - 1] = below;
  }
  // The first wall layer on the bed has no layer below to start on.
  if (lp.first === 0 && !roomy(h, h, reach[0])) {
    for (let g = 0; g < n2; g++) {
      const u = gridU(0, g);
      const room = roomAt(u, h);
      const r = reachAt(0, u);
      if (room >= 0 && r > 0) shares[0] = Math.min(shares[0], room / r);
    }
  }
  lp.setHold(shares);
}

/**
 * The cap on points a wall layer the point budget allows (MAX_TOOLPATH_POINTS):
 * MAX_POINTS_PER_LAYER for any usual pot.
 * @param {ReturnType<typeof createWallModel>} m
 * @param {number} walls
 * @param {number} maxPoints
 */
function layerCapOf(m, walls, maxPoints) {
  return Math.min(MAX_POINTS_PER_LAYER,
    Math.max(MIN_POINTS_PER_LAYER, Math.floor((0.75 * maxPoints) / (Math.max(m.layerCount - m.baseLayers, 1) * walls))));
}

// Growable point buffer: Float64 positions (the canonical toolpath) plus
// per-point kind, issue bits, layer index and bead height, and with a
// Pattern a flag for the points that are its nodes.
class PathBuffer {
  constructor(capacity, layerHeight, withNodes = false) {
    this.n = 0;
    this.layerHeight = layerHeight;
    this.withNodes = withNodes;
    this.alloc(Math.max(capacity, 1024));
  }

  alloc(capacity) {
    const xyz = new Float64Array(capacity * 3);
    const kinds = new Uint8Array(capacity);
    const issues = new Uint8Array(capacity);
    const layer = new Uint16Array(capacity);
    const height = new Float64Array(capacity);
    const node = this.withNodes ? new Uint8Array(capacity) : null;
    if (this.xyz) {
      xyz.set(this.xyz.subarray(0, this.n * 3));
      kinds.set(this.kinds.subarray(0, this.n));
      issues.set(this.issues.subarray(0, this.n));
      layer.set(this.layer.subarray(0, this.n));
      height.set(this.height.subarray(0, this.n));
      if (node) node.set(this.node.subarray(0, this.n));
    }
    Object.assign(this, { xyz, kinds, issues, layer, height, node, capacity });
  }

  // `height` is the bead's (D113): a full layer unless given, none without clay.
  push(x, y, z, kind, issue, layer, node = 0, height = this.layerHeight) {
    if (this.n === this.capacity) this.alloc(this.capacity * 2);
    const i = this.n++;
    this.xyz[3 * i] = x;
    this.xyz[3 * i + 1] = y;
    this.xyz[3 * i + 2] = z;
    this.kinds[i] = kind;
    this.issues[i] = issue;
    this.layer[i] = layer;
    this.height[i] = kind === KIND.none ? 0 : height;
    if (this.node) this.node[i] = node;
  }

  // True when (x, y, z) is where the path already is: no zero-length beads.
  at(x, y, z) {
    if (this.n === 0) return false;
    const i = 3 * (this.n - 1);
    return Math.abs(this.xyz[i] - x) < 1e-9 && Math.abs(this.xyz[i + 1] - y) < 1e-9 && Math.abs(this.xyz[i + 2] - z) < 1e-9;
  }

  lastKind() {
    return this.n === 0 ? -1 : this.kinds[this.n - 1];
  }
}

/**
 * Seam position u for every layer (design §9.3).
 *   fixed: the outline point at a world angle; it does not turn with the twist.
 *   followTwist: the angle in outline coordinates, turning with the twist.
 *   hidden: the rectangle corner nearest the angle, or else the deepest Pattern
 *   groove near the seam of the layer below. Tracking the groove from layer to
 *   layer (rather than re-searching around the angle every time) keeps the
 *   seam from jumping across the wall where a groove drifts, as on a spiral;
 *   the seam moves at most one bead width per layer for the same reason.
 *   Where the wall is plain the seam holds its place.
 */
function seamPositions(m) {
  const { design, plan, h, w, layerCount, pattern: lp } = m;
  const { position, angleDeg } = design.layers.seam;
  const angle = radians(angleDeg);
  const seams = new Float64Array(layerCount);
  const follow = plan.uAtAngle(angle);
  let corner = follow;
  if (plan.footprint === 'rectangle') {
    let best = Infinity;
    for (const u of plan.cornerUs) {
      let d = Math.abs(plan.angleAt(u) - angle);
      d = Math.min(d, TAU - d);
      if (d < best) { best = d; corner = u; }
    }
  }
  // The most the seam moves between layer i and the one above it: a bead
  // width on the wider of the two, in u.
  const most = (i) => w / (Math.max(m.profile.at((i + 1) * h), m.profile.at((i + 2) * h)) * plan.unitPerimeter);
  // u moved towards `from` until it is at most `limit` away (round the pot).
  const toward = (u, from, limit) => {
    let d = u - from;
    d -= Math.round(d);
    return Math.abs(d) <= limit ? u : from + Math.sign(d) * limit;
  };
  let previous = follow;
  let column = NaN;
  for (let i = 0; i < layerCount; i++) {
    // Where the layer starts and ends (under the rim above its top, D113).
    const zStart = i === 0 ? h : layerTop(m, i - 1);
    let u = follow;
    // A fixed seam on a pot that twists counter-clockwise (the print direction)
    // moves back along the wall, so each layer starts where the one below
    // ended (buildToolpath, "Seam moved back"); taking the angle where the
    // layer ends puts those starts on the chosen angle.
    const zSeam = m.twistPerMm > 0 ? layerTop(m, i) : zStart;
    if (position === 'fixed') u = plan.uAtAngle(angle - m.twistPerMm * zSeam);
    else if (position === 'hidden') u = plan.footprint === 'rectangle' ? corner : groove(m, i, previous, w);
    if (lp?.inRange(i)) {
      // The seam column (D65, D66): every layer in the range starts on the
      // same column of the drawing, so each lap is whole tiles from seam to
      // seam and the seam is one line that turns with the columns. Hidden
      // takes the quietest column, on the tile nearest where the seam would
      // be on the range's first layer; the others take the node nearest it,
      // on any column, so the seam steps from one printed point to the next
      // as its angle turns (#17).
      if (Number.isNaN(column)) {
        if (position === 'hidden') {
          const c = lp.seamColumn(patternRampCells(m));
          const t = Math.round((u * lp.nodes - c) / lp.columns);
          column = (t * lp.columns + c) / lp.nodes;
        } else {
          column = Math.round(u * lp.nodes) / lp.nodes;
        }
        column -= Math.floor(column);
      }
      u = column + lp.seamShift(i) / lp.nodes;
      u -= Math.floor(u);
    } else if (!Number.isNaN(column)) {
      // Above the range the seam goes back to its own place a bead width a
      // layer at most (a hidden seam on a plain wall holds).
      u = toward(u, previous, most(i - 1));
    }
    seams[i] = u;
    previous = u;
  }
  // Below the range the seam walks to the seam column a bead width a layer
  // at most, so it doesn't jump where the Pattern starts.
  if (lp && !Number.isNaN(column)) {
    for (let i = lp.first - 1; i >= 0; i--) seams[i] = toward(seams[i], seams[i + 1], most(i));
  }
  return seams;
}

/**
 * Cells the seam ramp runs over in the Pattern's range (D67): the ramp's
 * points, at most half a lap, at least one. A slanted Pattern turns the seam
 * round with it (#19), so each layer's ramp starts that much further on than
 * the one below; a ramp at least four times as long as that turn keeps the
 * gap to the bead below within a quarter of a layer of one layer (D68).
 */
function patternRampCells(m) {
  const turn = Math.ceil(4 * m.pattern.turnCells - 1e-9);
  return Math.max(1, Math.min(Math.max(m.design.layers.seam.rampPoints, turn), Math.floor(m.pattern.nodes / 2)));
}

// The deepest groove of layer i near u = centre, over one tile of the Pattern.
function groove(m, i, centre, w) {
  const z = (i + 1) * m.h;
  if (!m.pattern?.inRange(i)) return centre;
  const repeats = m.pattern.repeats;
  const half = 0.5 / repeats;
  const samples = 64;
  let lo = Infinity;
  let hi = -Infinity;
  let best = centre;
  for (let k = 0; k <= samples; k++) {
    const u = centre - half + (2 * half * k) / samples;
    const d = m.displacement(z, u, i);
    if (d < lo || (d === lo && Math.abs(u - centre) < Math.abs(best - centre))) { lo = d; best = u; }
    if (d > hi) hi = d;
  }
  if (hi - lo < 1e-3) return centre;
  const maxStep = w / (m.profile.at(z) * m.plan.unitPerimeter);
  return centre + Math.min(Math.max(best - centre, -maxStep), maxStep);
}

// Points the outline and the Morph need on the layer up to zTop (lead
// decision 5): a bead spacing of w/2 and at least 8 points per bump round,
// before any clamp. A layer gets them for the most bumps the Morph has at any
// height; `bumps` gives another number, such as those at its own (#59).
function pointsNeeded(m, zTop, bumps = m.morph ? m.morph.repeats * m.morph.featuresAround : 0) {
  const perimeter = (m.profile.at(zTop) + m.morphAmp) * m.plan.unitPerimeter;
  return Math.max(Math.ceil(perimeter / (m.w / 2)), MIN_POINTS_PER_LAYER, 8 * bumps);
}

/**
 * Points around for the layer from zStart to zTop: pointsNeeded, then the
 * 64–1600 clamp, or the lower `cap` the point budget allows. In the
 * Pattern's range it is the same N·(k + 1) on every layer
 * (m.patternPoints), with fewer extra points k under a lower cap. `capped`
 * is a layer whose own height needs more than it may have.
 * @returns {{ n: number, capped: boolean, simplified: boolean }}
 */
export function pointsAround(m, zStart, zTop, cap = MAX_POINTS_PER_LAYER) {
  const capped = pointsNeeded(m, zTop, m.morph?.bumpsAt?.(zTop, zTop)) > MAX_POINTS_PER_LAYER;
  if (m.pattern?.inRange(Math.round(zTop / m.h) - 1)) {
    const N = m.pattern.nodes;
    let n = m.patternPoints;
    if (n > cap) n = N <= cap ? N * Math.floor(cap / N) : cap;
    return { n, capped, simplified: n < m.patternPoints };
  }
  const n = Math.min(pointsNeeded(m, zTop), MAX_POINTS_PER_LAYER);
  return { n: Math.min(n, cap), capped, simplified: n > cap };
}

/**
 * Where the morph is gone on a floor with a drainage hole (infillOf): for
 * each outline position u, how far in from the ring the plain curve through
 * it meets the hole's lap, a circle of radius R round the axis. Where it
 * never does before the middle (the long ends of an oval, the corners of a
 * square) it is the middle, `depth`. A round floor meets the hole's lap all
 * round at once. keepOut moves a point of a curve that still has some of the
 * morph out to the hole's lap along its ray, if it lies inside it.
 * @param {ReturnType<typeof createPlan>} plan
 * @param {number} a half extent of the plain outline
 * @param {number} b the other half extent
 * @param {number} inset where the curves start, in from the outline
 * @param {number} depth how far in the curves close on the middle
 * @param {number} R the hole's lap: half the hole and half a bead
 * @returns {{ at(u: number): number, keepOut(out: Float64Array): void }}
 */
function holeFade(plan, a, b, inset, depth, R) {
  const xy = new Float64Array(2);
  const reach = (u, delta) => {
    plan.point(u, a, b, inset + delta, xy);
    return Math.sqrt(xy[0] * xy[0] + xy[1] * xy[1]);
  };
  let at;
  if (plan.footprint !== 'rectangle' && plan.ratio === 1) {
    const all = Math.min(Math.max(a - inset - R, 0), depth);
    at = () => all;
  } else {
    // The distance in at HOLE_FADE_SAMPLES points round, in between a straight line.
    const table = new Float64Array(HOLE_FADE_SAMPLES + 1);
    for (let i = 0; i < HOLE_FADE_SAMPLES; i++) {
      const u = i / HOLE_FADE_SAMPLES;
      if (reach(u, depth) >= R) table[i] = depth;
      else if (reach(u, 0) <= R) table[i] = 0;
      else {
        let lo = 0;
        let hi = depth;
        for (let s = 0; s < 40; s++) {
          const mid = (lo + hi) / 2;
          if (reach(u, mid) > R) lo = mid; else hi = mid;
        }
        table[i] = (lo + hi) / 2;
      }
    }
    table[HOLE_FADE_SAMPLES] = table[0];
    at = (u) => {
      const x = (u - Math.floor(u)) * HOLE_FADE_SAMPLES;
      const i = Math.min(Math.floor(x), HOLE_FADE_SAMPLES - 1);
      return table[i] + (x - i) * (table[i + 1] - table[i]);
    };
  }
  return {
    at,
    keepOut(out) {
      const l = Math.sqrt(out[0] * out[0] + out[1] * out[1]);
      if (l > 0 && l < R) {
        out[0] *= R / l;
        out[1] *= R / l;
      }
    },
  };
}
const HOLE_FADE_SAMPLES = 360;

/**
 * The height of wall layer i's outer wall (D113) at share θ of its lap (0
 * at its seam, 1 back round at it) where the seam ramp is `ramp` of the way
 * up (D67). For layers between the first wall layer above a flat one and the
 * top; with Spiral ends the top layer is level at its top.
 *
 * On the wall's body it is the ramp alone: from the layer below's top one
 * layer height up, then level. With Planar (D129) every wall layer is on the
 * body, the first and the top included. With Spiral ends the growing bead's
 * layer climbs the whole lap, a layer height from the flat layer's top, and
 * each of the next CLIMB_LAYERS layers takes the lower of the ramp and that
 * climb raised by 1/CLIMB_LAYERS of a layer a layer, so the climb shortens
 * back to the ramp.
 * Under the rim, a line rising 1 + 1/CLIMB_LAYERS layer heights a lap, then
 * one layer height over the last lap, ends exactly at the rim where the top
 * layer starts; each layer takes the higher of its ramp and that line. On a
 * pot too short for both, a line rising 1 + 1/CLIMB_LAYERS layers a lap from
 * where the growing bead's layer ends, a layer over the flat one, caps the
 * rim's: so the growing bead climbs a full layer and no more, and the top
 * layer steps up the rest at its seam, 1 − (top − first − 1)/CLIMB_LAYERS of
 * a layer (the seam check warns past half a layer).
 *
 * Each of the four shapes rises between one and 1 + 1/CLIMB_LAYERS layer
 * heights from one layer to the next at the same θ, so the lowest and
 * highest of them do too: the gap to the bead below stays inside that band.
 * @param {ReturnType<typeof createWallModel>} m
 * @returns {number} z in mm
 */
export function wallHeight(m, i, theta, ramp) {
  const { h, layerCount: L } = m;
  const first = Math.max(m.baseLayers, 1);
  const top = L - 1;
  const K = CLIMB_LAYERS;
  const zTop = (i + 1) * h;
  // The seam ramp, written as it always was, so the body prints the same bytes.
  const ramped = zTop - h + h * ramp;
  if (onBody(m, i)) return ramped;
  const s = i + theta;
  const grow = i * h + h * (theta + (i - first) / K);
  const rim = (top + 1) * h - h * (top - s) - (h / K) * Math.max(0, top - 1 - s);
  const cap = (first + 1) * h + (1 + 1 / K) * h * (s - first - 1);
  return Math.max(Math.min(ramped, grow), Math.min(rim, cap));
}

/**
 * Whether wall layer i is on the wall's body, where it climbs over the seam
 * ramp alone: every wall layer with Planar (D129); with Spiral ends not one
 * of the CLIMB_LAYERS layers from the growing bead's up, nor one under the
 * rim that climbs more than a layer (wallHeight).
 * @param {ReturnType<typeof createWallModel>} m
 */
export function onBody(m, i) {
  const first = Math.max(m.baseLayers, 1);
  return m.planar || (i >= first + CLIMB_LAYERS && i < m.layerCount - CLIMB_LAYERS - 2);
}

/**
 * Where layer i's outer wall ends, back at its seam: its top, or under the
 * rim above it (wallHeight). The next layer starts there and a second wall's
 * inner loop runs level there. With Planar every layer ends at its top.
 * @param {ReturnType<typeof createWallModel>} m
 */
export function layerTop(m, i) {
  const zTop = (i + 1) * m.h;
  if (i < Math.max(m.baseLayers, 1) || i >= m.layerCount - 1) return zTop;
  const end = wallHeight(m, i, 1, 1);
  return Math.abs(end - zTop) < 1e-9 ? zTop : end;
}

/**
 * Whether the top layer gets an inner loop of its own: not when the layer
 * under it ends at the rim already (D113), where its inner loop is the top.
 * @param {ReturnType<typeof createWallModel>} m
 */
export function topHasInnerLoop(m) {
  const top = m.layerCount - 1;
  return top < 1 || layerTop(m, top - 1) < (top + 1) * m.h - 1e-9;
}

/**
 * Where a smooth inner wall stands on each layer (D27; the solid review §8,
 * fix 6; D123): the Pattern's push in mm it is moved by, one value a layer,
 * 0 on the base and without a Pattern. buildToolpath's inner loop and
 * buildSolid's inner skin (core/cad.js) both read it, so the two agree.
 *
 * A layer's inner wall stands behind the deepest point of the outer wall
 * beside it, so the walls never come closer than the wall spacing: of its
 * own row, and of the row below, which its seam ramp starts on (D60). Where
 * that changes by more than a layer may lean (leanLimitMm, D101), as where
 * a Pattern starts and ends, the inner wall moves in over the layers below
 * and back out over the layers above, by at most that much a layer. The
 * first wall layer stands on the bed or the floor and needs no ramp.
 *
 * Off the wall's body (onBody, D113), where a layer climbs more of its lap
 * than the ramp, the bead of the layer above comes down beside its inner
 * loop over most of the lap, not only over the ramp, where the row changes
 * (D60): the inner loop stands behind that row too. And there the row below
 * counts only where the layer's ramp rises beside the inner loop
 * (rampBeside): under the rim the ramp's first points lie beside the inner
 * loop below, so the highest inner loop stands a lean out from the
 * Pattern's last row, 4.66 mm in on every preset with a deep starter, and
 * further in only where a longer ramp needs it. On the body the whole row
 * below counts, as before: the ramp of the layer above, which starts on
 * this row and changes to its own, comes down beside the inner loop there
 * too, and reading only this layer's own ramp put the inner wall 3.1–3.2 mm
 * inside the outer wall on the Diamond's shallow row, under that ramp. With
 * Planar (D129) every layer is on the body, where a Pattern starts too: the
 * inner loop also stands behind the ramp of the layer above where it comes
 * down beside it (rampBeside), as a lean out from the deeper row above put
 * it 3.7 mm inside the outer wall at the foot of the Classic vase. The
 * top layer has no inner loop of its own when the layer under it ends at
 * the rim, and takes that layer's.
 * @param {ReturnType<typeof createWallModel>} m
 * @param {number} [cap] the toolpath's cap on points a layer (pointsAround),
 *   which sets how far round a ramp of rampPoints points runs; the solid
 *   reads it uncapped, as every usual pot's toolpath is
 * @returns {Float64Array} per layer, at most the deepest push of the layer
 */
export function innerWallDepths(m, cap = MAX_POINTS_PER_LAYER) {
  const { layerCount: L, baseLayers: nb, pattern: lp, stepLimit } = m;
  const { depths } = innerWallRows(m, cap);
  if (!lp) return depths;
  // Up, then down: never further out than stepLimit from the next layer.
  for (let i = nb + 1; i < L; i++) depths[i] = Math.min(depths[i], depths[i - 1] + stepLimit);
  for (let i = L - 2; i >= nb; i--) depths[i] = Math.min(depths[i], depths[i + 1] + stepLimit);
  if (L - 2 >= nb && !topHasInnerLoop(m)) depths[L - 1] = depths[L - 2];
  return depths;
}

/** Which rows set a layer's smooth inner loop (innerWallRows). */
const INNER_FROM = Object.freeze({ own: 0, below: 1, ramp: 2, above: 3, rampAbove: 4 });

/**
 * Where each layer's smooth inner loop stands for the rows beside it alone,
 * before innerWallDepths keeps it within stepLimit of the next layer's, and
 * which rows set that (INNER_FROM): its own row, the row below, the seam
 * ramp's blend of the two, or the row above. The hold-back (D114) reads
 * which, to hold those rows where the loop has no room.
 * @param {ReturnType<typeof createWallModel>} m
 * @param {number} cap
 * @returns {{ depths: Float64Array, from: Uint8Array }}
 */
function innerWallRows(m, cap) {
  const { layerCount: L, baseLayers: nb, pattern: lp } = m;
  const depths = new Float64Array(L);
  const from = new Uint8Array(L);
  if (!lp) return { depths, from };
  const seams = seamPositions(m);
  // Off the Pattern's range a row is 0, so the layer below a base's top or
  // the range's first layer counts as plain.
  let below = 0;
  for (let i = nb; i < L; i++) {
    const own = rowLeast(lp, i);
    // Every layer but layer 0 starts on the row below (outerLoop, D60): off
    // the body where its ramp rises beside the inner loop, on it all of it.
    depths[i] = own;
    if (i > 0 && below < own) {
      const ramp = onBody(m, i) ? below : rampBeside(m, i, seams, cap);
      if (ramp < own) [depths[i], from[i]] = [ramp, onBody(m, i) ? INNER_FROM.below : INNER_FROM.ramp];
    }
    if (besideAbove(m, i)) {
      const above = rowLeast(lp, i + 1);
      if (above < depths[i]) [depths[i], from[i]] = [above, INNER_FROM.above];
    } else if (m.planar && i >= Math.max(nb, 1) && i + 1 < L) {
      // With Planar the ramp of the layer above comes down beside it (D129).
      const ramp = rampBeside(m, i + 1, seams, cap, true);
      if (ramp < depths[i]) [depths[i], from[i]] = [ramp, INNER_FROM.rampAbove];
    }
    below = own;
  }
  return { depths, from };
}

/**
 * The deepest push of wall layer i's seam ramp beside its own inner loop
 * (innerWallDepths), Infinity where none is. The ramp starts on the row
 * below and changes to the layer's own over its points (outerLoop, D60), at
 * the start of the layer: the points are laid out here as buildToolpath lays
 * them. A ramp point counts where its bead rises more than BESIDE_SHARE of a
 * layer into the inner loop's height, which runs from where the layer below
 * ended up to where this one ends (D113); below that it lies beside the
 * layer below's inner loop. On the laps that catch up with the ramp it
 * climbs a layer over its points, so all but its start count. Under the rim
 * a layer climbs its whole lap, so its first points have hardly risen there:
 * with the presets' 4-point ramp none of those still on the row below has
 * (up to 0.05 h, at pushes down to 8 mm on a Rib 2×2), with 12 or 40 points
 * the later ones have. With `down`, the push of the ramp's points whose
 * bead comes down more than that beside the inner loop of the layer below
 * instead: with Planar (D129), on the body, all but its end.
 * @param {ReturnType<typeof createWallModel>} m
 * @param {Float64Array} seams seamPositions(m)
 * @param {number} cap the toolpath's cap on points a layer
 * @param {boolean} [down]
 */
function rampBeside(m, i, seams, cap, down = false) {
  const { h, layerCount: L, pattern: lp } = m;
  const top = L - 1;
  // Where the layer starts: its seam, or where the layer below ended where the seam moved back.
  let ahead = seams[i] - seams[i - 1];
  ahead -= Math.round(ahead);
  const u0 = ahead < 0 ? seams[i] - ahead : seams[i];
  const span = seams[i] + 1 - u0;
  const { n } = pointsAround(m, i * h, (i + 1) * h, cap);
  const bottom = layerTop(m, i - 1);
  let least = Infinity;
  const look = (u, theta, ramp) => {
    const z = i < top || m.planar ? wallHeight(m, i, theta, ramp) : (i + 1) * h;
    if ((down ? bottom - z + h : z - bottom) > BESIDE_SHARE * h) least = Math.min(least, lp.at(i, u, 1 - ramp));
  };
  if (lp.inRange(i) && n <= MAX_POINTS_PER_LAYER) {
    // On the Pattern's grid, turned with the slant (outerLoop's gridPoints): whole cells.
    const cells = patternRampCells(m);
    const off = lp.turn(i);
    for (let g = Math.floor((u0 - off) * n + 1e-7) + 1; g < (u0 + span - off) * n - 1e-7; g++) {
      const u = g / n + off;
      const ramp = ((u - u0) * lp.nodes) / cells;
      if (ramp >= 1) break;
      look(u, (u - u0) / span, ramp);
    }
  } else {
    const count = Math.max(1, Math.round(n * span));
    const steps = Math.max(1, Math.min(m.design.layers.seam.rampPoints, Math.floor(n / 2)));
    for (let j = 1; j < Math.min(steps, count); j++) look(u0 + (span * j) / count, j / count, j / steps);
  }
  return least;
}

/**
 * Whether the bead of the layer above comes down beside wall layer i's inner
 * loop over most of the lap (innerWallDepths), so a second wall there keeps
 * behind that layer's row too.
 * @param {ReturnType<typeof createWallModel>} m
 */
export function besideAbove(m, i) {
  return i >= Math.max(m.baseLayers, 1) && i + 1 < m.layerCount && !onBody(m, i);
}

/**
 * The least push of wall layer i's row all round, 0 off the Pattern's range.
 * Between two nodes the row is a straight line, or with Soften a cubic
 * (core/layer-pattern.js), so its least is on a node or where that cubic
 * turns. Four points on each gap give the cubic.
 */
function rowLeast(lp, i) {
  if (!lp.inRange(i)) return 0;
  const gap = 1 / lp.nodes;
  const t = lp.turn(i);
  let least = Infinity;
  const look = (u) => {
    const v = lp.at(i, u);
    if (v < least) least = v;
  };
  for (let j = 0; j < lp.nodes; j++) {
    const u = j * gap + t;
    const p0 = lp.at(i, u);
    const p1 = lp.at(i, u + gap / 3);
    const p2 = lp.at(i, u + (2 * gap) / 3);
    const p3 = lp.at(i, u + gap);
    if (p0 < least) least = p0;
    // The cubic through them, s from 0 to 3 (Newton's differences); its
    // slope a s² + b s + c is 0 where it turns.
    const d1 = p1 - p0;
    const d2 = p2 - 2 * p1 + p0;
    const d3 = p3 - 3 * p2 + 3 * p1 - p0;
    const a = d3 / 2;
    const b = d2 - d3;
    const c = d1 - d2 / 2 + d3 / 3;
    const at = (s) => { if (s > 0 && s < 3) look(u + (s * gap) / 3); };
    if (Math.abs(a) > 1e-12) {
      const disc = b * b - 4 * a * c;
      if (disc >= 0) {
        const r = Math.sqrt(disc);
        at((-b - r) / (2 * a));
        at((-b + r) / (2 * a));
      }
    } else if (Math.abs(b) > 1e-12) {
      at(-c / b);
    }
  }
  return least;
}

/**
 * Builds the full toolpath for a design.
 * @param {object} design a normalised design
 * @param {{ layerPatterns?: object[] }} library
 * @param {{ walls?: 1 | 2, maxPoints?: number, images?: Map<string, object> }} [options] walls defaults
 *   to 1 (the design view's centreline wall); maxPoints is the point budget (MAX_TOOLPATH_POINTS);
 *   images are the Rasters by hash for 'img:' morph maps
 */
export function buildToolpath(design, library, { walls = 1, maxPoints = MAX_TOOLPATH_POINTS, images } = {}) {
  const m = createWallModel(design, library, { images });
  const { h, w, layerCount: L, baseLayers: nb, profile, plan, rMin, stepLimit, supportLimit, pattern: lp } = m;
  const spacing = design.finish.wallSpacingMm;
  const innerWall = design.finish.innerWall;
  // The points of the seam's ramp on a layer of n: at most half a lap (D67).
  const rampStepsOf = (n) => Math.max(1, Math.min(design.layers.seam.rampPoints, Math.floor(n / 2)));
  const seams = seamPositions(m);

  // The point budget (MAX_TOOLPATH_POINTS): a cap on points per wall layer,
  // and a spacing along the base infill, both untouched for any usual pot.
  const layerCap = layerCapOf(m, walls, maxPoints);
  const innerDepths = walls === 2 && innerWall === 'smooth' ? innerWallDepths(m, layerCap) : null;
  let basePoints = 0;
  for (let k = 0; k < nb; k++) {
    const r = profile.at((k + 1) * h);
    basePoints += (4 * r * r * plan.ratio) / (design.base.spacingRatio * w * (w / 2));
  }
  const baseStep = (w / 2) * Math.max(1, basePoints / (0.25 * maxPoints));
  let simplified = baseStep > w / 2;

  const around = Math.min(Math.max((profile.at(design.form.height / 2) * plan.unitPerimeter) / (w / 2), MIN_POINTS_PER_LAYER), layerCap);
  const estimate = Math.ceil((L - nb) * walls * 1.1 * around + Math.min(basePoints, 0.25 * maxPoints) + nb * 2 * layerCap);
  const buf = new PathBuffer(estimate, h, !!lp);
  // Whether outline position u is a node of the Pattern on layer i, whose
  // nodes are turned round by the slant (#19).
  const isNode = (i, u) => {
    if (!lp || !lp.inRange(i)) return 0;
    const x = (u - lp.turn(i)) * lp.nodes;
    return Math.abs(x - Math.round(x)) < 1e-6 ? 1 : 0;
  };
  const layerStarts = new Uint32Array(L + 1);
  const layerZ = new Float64Array(L);
  // 1 on a layer flagged finePattern while the path is laid: it would need
  // more points than a layer may have, or its wall curves too tightly (readLoop).
  const cappedLayers = new Uint8Array(L);
  // The loops off the Pattern's layers, for readLoop, and which it has read
  // on each layer (KIND.outer, KIND.inner or both, as bits).
  const loops = [];
  const curvesRead = new Uint8Array(L);
  // 1 on a layer where the preview flags a run on beads of the print's it
  // does not lay (two walls' inner loop and connectors): see markBridges.
  const unlaidSupport = new Uint8Array(L);
  const seamLine = new Float32Array(3 * (L - nb));
  const unit = new Float64Array(2);
  let maxGapMm = 0;
  let minD = 0;
  let maxD = 0;

  // One outer wall point of layer i at outline position u and height z, into
  // wx, wy, wIssue. The overhang check compares the walls without the
  // Pattern (#10); bead support is read on the printed path once a layer
  // is laid (markBridges, D115).
  let wx = 0, wy = 0, wIssue = 0, wNode = 0;
  const morphed = !!m.morph;
  function wallPoint(u, z, checkOverhang, i, below = 0) {
    const c = m.centrePoint(u, z, i, below);
    const { D, bare, unitLength } = c;
    if (D < minD) minD = D;
    if (D > maxD) maxD = D;
    let issue = c.narrow ? ISSUE.narrow : 0;
    if (checkOverhang) {
      const zb = z - h;
      let baseBelow = profile.at(zb);
      if (morphed) baseBelow = Math.max(baseBelow + m.morphAt(zb, u), rMin);
      let below = baseBelow * unitLength;
      if (below < rMin - 1e-9) below = rMin;
      if (Math.abs(bare - below) > stepLimit + 1e-9) issue |= ISSUE.overhang;
    }
    wx = c.x;
    wy = c.y;
    wIssue = issue;
    wNode = isNode(i, u);
  }

  // Outline positions on the grid of n points per turn from u0 to u1, into
  // `grid`: u0, every grid point after it, then u1. In the Pattern's range
  // the grid holds the nodes, so they print exactly where they are drawn,
  // also when the layer starts off the grid (where the seam moved back).
  // `off` turns the grid round with the slant (#19): its points are g / n + off.
  const grid = new Float64Array(MAX_POINTS_PER_LAYER + 3);
  function gridPoints(u0, u1, n, off = 0) {
    let c = 0;
    grid[c++] = u0;
    for (let g = Math.floor((u0 - off) * n + 1e-7) + 1; g < (u1 - off) * n - 1e-7; g++) grid[c++] = g / n + off;
    grid[c++] = u1;
    return c - 1;
  }

  // The outer wall (or a base ring) of layer i from u0 round to u1, n points
  // per full turn. `climb(θ, ramp)` gives its height at share θ of the loop
  // where the seam ramp is `ramp` of the way up (wallHeight); without one
  // the loop is flat at the layer top. `bead(a, z, ramp)` gives the bead's height
  // at the place a along the loop from u0, height z (D113, D129); without one
  // every bead is a full layer. A move's clay follows the mean of the bead's
  // height at its two ends, and a move with no bead to lay carries no clay. The first
  // point is not repeated when the path is already there; otherwise the move
  // to it is `firstKind`. With `changeRow` the Pattern starts on the row of
  // the layer below and changes to this layer's own over the ramp (D60).
  // `record` keeps each point's a and z, for the layer above's bead.
  let loopStart = 0;
  function outerLoop(i, u0, u1, n, climb, kind, firstKind, checkOverhang, changeRow = false, bead = null, record = null) {
    const zTop = (i + 1) * h;
    const span = u1 - u0;
    const onGrid = !!lp && lp.inRange(i) && n <= MAX_POINTS_PER_LAYER;
    const count = onGrid ? gridPoints(u0, u1, n, lp.turn(i)) : Math.max(1, Math.round(n * span));
    // The ramp is a number of points (D67), at most half a lap: in the
    // Pattern's range whole cells, so the climb ends on a node and Soften's
    // points between them come along; elsewhere the layer's own points.
    const rampCells = onGrid ? patternRampCells(m) : 0;
    const rampSteps = rampStepsOf(n);
    const blend = changeRow && !!lp && (lp.inRange(i) || lp.inRange(i - 1));
    if (record) record.count = count + 1;
    let before = h;
    for (let j = 0; j <= count; j++) {
      const u = onGrid ? grid[j] : j === count ? u1 : u0 + (span * j) / count;
      // How far up the ramp this point is: 0 at the start, 1 from its end on.
      let ramp = 1;
      if (j === 0) ramp = 0;
      else if (rampCells > 0) ramp = Math.min(((u - u0) * lp.nodes) / rampCells, 1);
      else ramp = Math.min(j / rampSteps, 1);
      const z = climb ? climb(j === count ? 1 : (u - u0) / span, ramp) : zTop;
      wallPoint(u, z, checkOverhang, i, blend ? 1 - ramp : 0);
      const here = bead ? bead(u - u0, z, ramp) : h;
      if (record) {
        record.a[j] = u - u0;
        record.z[j] = z;
      }
      if (j === 0) {
        before = here;
        // Where the loop starts in the path: this point, or the one already there.
        loopStart = buf.at(wx, wy, z) ? buf.n - 1 : buf.n;
        if (loopStart < buf.n) continue;
        buf.push(wx, wy, z, buf.n === 0 ? KIND.none : firstKind, wIssue, i, wNode);
      } else {
        const mean = bead ? (before + here) / 2 : h;
        before = here;
        buf.push(wx, wy, z, mean > 1e-9 ? kind : KIND.none, wIssue, i, wNode, mean);
      }
    }
    if (!lp?.inRange(i)) loops.push({ i, kind: KIND.outer, start: loopStart, u0, span, n, climb, blend });
  }

  // Bead support (D115): a bead of the Pattern's layers, or of the layer on
  // top of them, that lies more than supportLimit (rules.supportRatio of a
  // bead width) from the clay under it hangs free there. It is read on the
  // printed path once every layer is laid, in plan: each bead against the
  // nearest place on the path laid under it, so a point beside the slope of
  // a zigzag below is as near it as it is, not as far as the wall below is
  // straight in towards the axis (which read Seed's rows on the Square
  // planter 440 times as free, against 9). Under it is the clay of the two
  // layers below as it was laid, where it is at the height the bead sits
  // on (its foot, within half a layer): at the seam a layer's start lies a
  // layer lower than its end, and over the first wall layer, which grows
  // from nothing, the layer above starts on the one under that. A layer's
  // clay is its outer path from its first bead; with one wall on to the next
  // layer's first point (the step onto its seam, or its first bead), with no
  // move made up to close it; with two walls (finish.walls, so the preview
  // reads as the print does) its inner loop instead, from the outer loop's
  // end round and out to the next layer's start; and on a base's top the
  // floor, at its own height, from its ring in to the innermost clay laid,
  // the drainage hole's edge where it has one. The move onto a layer counts
  // under that layer's own beads from half a lap on: the end of the lap
  // comes round over it, its start lies beside it. Clay carries a short
  // span: only a run of free beads along the path longer than BRIDGE_BEADS
  // bead widths is flagged, counted from where the path leaves the support
  // to where it is back on it (the share of the moves in and out that is
  // free, read along a straight line between their ends), on its free beads
  // and the one that ends it. A run starts on the outer wall (its loop, or
  // the step onto its seam) and goes on along the path as laid, whatever
  // the bead and the layer, until a bead meets support: over the seam into
  // the next layer, and with two walls through the connector in, the inner
  // loop and the connector out (the lead's calls, review rounds 1 and 2 of
  // #26). A point that lays no clay ends it. The preview lays one wall: with
  // two it reads the print's connectors and inner loop where the print lays
  // them, and marks a run on the beads it lays.
  const supportCap = MAX_POINTS_PER_LAYER + 8;
  const newSupport = () => ({
    xyz: new Float64Array(3 * supportCap), angle: new Float64Array(supportCap), n: 0, turn: 1, start: 0, low: Infinity, zLo: Infinity, zHi: -Infinity,
  });
  // The clay of a layer under the one read, for the two layers below it.
  const layerSupports = [0, 1].map(() => ({ k: -1, out: newSupport(), inner: newSupport() }));
  let floorOf = -1;
  const FLOOR_BINS = 720;
  const floorIn = new Float64Array(FLOOR_BINS);
  const supportPush = (s, x, y, z) => {
    s.xyz[3 * s.n] = x;
    s.xyz[3 * s.n + 1] = y;
    s.xyz[3 * s.n + 2] = z;
    s.n++;
  };
  const supportFrom = (s, from, to) => {
    for (let q = from; q < to; q++) supportPush(s, buf.xyz[3 * q], buf.xyz[3 * q + 1], buf.xyz[3 * q + 2]);
  };
  // The support by angle round the axis, unwrapped along it.
  function supportReady(s) {
    s.low = Infinity;
    s.zLo = Infinity;
    s.zHi = -Infinity;
    for (let k = 0; k < s.n; k++) {
      const x = s.xyz[3 * k], y = s.xyz[3 * k + 1], z = s.xyz[3 * k + 2];
      s.zLo = Math.min(s.zLo, z);
      s.zHi = Math.max(s.zHi, z);
      let a = datan2(y, x);
      if (k > 0) {
        const prev = s.angle[k - 1];
        while (a < prev - PI) a += TAU;
        while (a > prev + PI) a -= TAU;
      }
      s.angle[k] = a;
      s.low = Math.min(s.low, Math.sqrt(x * x + y * y));
    }
    // A loop runs one way round; read it with angles that rise.
    s.turn = s.angle[s.n - 1] >= s.angle[0] ? 1 : -1;
    s.start = s.turn * s.angle[0];
  }
  // Distance in plan from (x, y) to the move from point k of the support's
  // first n to the next (the last point alone: nothing closes it), where
  // that move reaches the height [zLo, zHi]; Infinity where it doesn't.
  function supportMove(s, n, x, y, k, zLo, zHi) {
    const a = 3 * k;
    const b = k + 1 < n ? a + 3 : a;
    const za = s.xyz[a + 2], zb = s.xyz[b + 2];
    if (Math.max(za, zb) < zLo || Math.min(za, zb) > zHi) return Infinity;
    const ax = s.xyz[a], ay = s.xyz[a + 1];
    const dx = s.xyz[b] - ax, dy = s.xyz[b + 1] - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0;
    t = Math.min(Math.max(t, 0), 1);
    const ex = ax + t * dx - x, ey = ay + t * dy - y;
    return Math.sqrt(ex * ex + ey * ey);
  }
  // The move of the support's first n that spans angle a, turned as the
  // support is and on its unwrapped scale: binary search, the first move
  // before its start and the last point past its end.
  function supportSpan(s, n, a) {
    let lo = 0;
    let hi = n - 1;
    if (a >= s.turn * s.angle[hi]) return hi;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (s.turn * s.angle[mid] <= a) lo = mid; else hi = mid;
    }
    return lo;
  }
  // The nearest the support's first n points come to (x, y) at the height
  // [zLo, zHi]. Read from the move that spans its angle on each lap of the
  // support within half a turn of it (a layer that twists, or one with the
  // move onto the next, spans more than a turn), out both ways while a move
  // could still be nearer: a point Δ round the axis from this one is at
  // least (2/π)·r·Δ away, r the nearer of the two radii. The lap from the
  // support's start comes first; one off its ends only while its nearest
  // end could still be nearer.
  function supportNear(s, x, y, zLo, zHi, n = s.n) {
    const r = Math.sqrt(x * x + y * y);
    const near = (2 / PI) * Math.min(s.low, r);
    const first = s.turn * s.angle[0];
    const last = s.turn * s.angle[n - 1];
    let a = s.turn * datan2(y, x);
    a -= TAU * Math.floor((a - first) / TAU);
    let best = Infinity;
    const lap = (b) => {
      const off = b < first ? first - b : b > last ? b - last : 0;
      if (off > PI || near * off > best) return;
      const lo = supportSpan(s, n, b);
      best = Math.min(best, supportMove(s, n, x, y, lo, zLo, zHi));
      for (let k = lo + 1; k < n; k++) {
        const ahead = s.turn * s.angle[k] - b;
        if (ahead > PI || near * ahead > best) break;
        best = Math.min(best, supportMove(s, n, x, y, k, zLo, zHi));
      }
      for (let k = lo - 1; k >= 0; k--) {
        const behind = b - s.turn * s.angle[k + 1];
        if (behind > PI || near * behind > best) break;
        best = Math.min(best, supportMove(s, n, x, y, k, zLo, zHi));
      }
    };
    lap(a);
    lap(a - TAU);
    for (let b = a + TAU; b <= last + PI; b += TAU) lap(b);
    return best;
  }
  // Base top layer k's floor: the innermost clay at each angle round the axis.
  const floorBin = (x, y) => Math.min(FLOOR_BINS - 1, Math.floor(((datan2(y, x) + PI) / TAU) * FLOOR_BINS));
  // A bead from (ax, ay) to (bx, by) on the floor: every half mm along it,
  // and in every bin it passes (near the axis half a mm turns more than a
  // bin: under 57 mm from it).
  function floorAlong(ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    let turn = datan2(by, bx) - datan2(ay, ax);
    turn -= TAU * Math.round(turn / TAU);
    const steps = Math.max(1, Math.ceil(2 * Math.sqrt(dx * dx + dy * dy)), Math.ceil(Math.abs(turn) / (TAU / FLOOR_BINS)) + 1);
    for (let t = 0; t <= steps; t++) {
      const x = ax + (dx * t) / steps, y = ay + (dy * t) / steps;
      const b = floorBin(x, y);
      floorIn[b] = Math.min(floorIn[b], Math.sqrt(x * x + y * y));
    }
  }
  // `inner(j)` puts point j of n + 1 of an inner loop the path doesn't lay
  // into ix, iy: the print's, read in the preview.
  function floorReady(k, n = 0, inner = null) {
    floorIn.fill(Infinity);
    const xyz = buf.xyz;
    for (let q = layerStarts[k] + 1; q < layerStarts[k + 1]; q++) {
      if (buf.kinds[q] !== KIND.none) floorAlong(xyz[3 * q - 3], xyz[3 * q - 2], xyz[3 * q], xyz[3 * q + 1]);
    }
    for (let j = 0; inner && j <= n; j++) {
      const [ax, ay] = [ix, iy];
      inner(j);
      if (j > 0) floorAlong(ax, ay, ix, iy);
    }
    // An angle no bead crossed takes the nearer of its neighbours'.
    const filled = Float64Array.from(floorIn);
    for (let b = 0; b < FLOOR_BINS; b++) {
      if (floorIn[b] < Infinity) continue;
      for (let d = 1; d < FLOOR_BINS / 2; d++) {
        const v = Math.min(floorIn[(b + d) % FLOOR_BINS], floorIn[(b - d + FLOOR_BINS) % FLOOR_BINS]);
        if (v < Infinity) { filled[b] = v; break; }
      }
    }
    floorIn.set(filled);
  }
  function markBridges() {
    const limit = supportLimit + 1e-9;
    const xyz = buf.xyz;
    const twoWalls = design.finish.walls === 2;
    // The preview lays one wall: it reads the print's inner loop as the print lays it.
    const printCap = layerCapOf(m, 2, MAX_TOOLPATH_POINTS);
    const virtualDepths = twoWalls && walls === 1 && innerWall === 'smooth' ? innerWallDepths(m, printCap) : null;
    const hasInner = (k) => twoWalls && k >= nb && (k < top || topInner);
    // The print's inner loop of layer k, where the preview lays none: its
    // n + 1 points (the first the connector in's end, from innerPoint at
    // seams[k] + j / n) and what innerPoint reads for them.
    const virtualInner = (k) => ({ n: pointsAround(m, k * h, (k + 1) * h, printCap).n, above: besideAbove(m, k), D: virtualDepths ? virtualDepths[k] : 0 });
    // A base's top is flat at its layer's top.
    const floorZ = nb * h;
    // Layer k's clay (see above), kept while it is one of the two layers under the one read.
    const clayOf = (k) => {
      const ls = layerSupports[k & 1];
      if (ls.k === k) return ls;
      ls.k = k;
      const { out, inner } = ls;
      out.n = 0;
      // With one wall, on to the next layer's first point: the step onto its
      // seam, or its first bead from where this layer ended.
      out.onto = !twoWalls && k + 1 < L && buf.kinds[outerTo[k]] !== KIND.none;
      supportFrom(out, outerFrom[k], out.onto ? outerTo[k] + 1 : outerTo[k]);
      supportReady(out);
      inner.n = 0;
      // The connector out onto the next layer's start is clay, but onto the
      // first wall layer the print lays it as nothing (KIND.none: there is
      // no gap under that step), so it carries nothing there.
      inner.onto = k + 1 < L && k + 1 !== first;
      if (hasInner(k)) {
        // In from the outer loop's end, round, and out to the next layer's start.
        supportFrom(inner, outerTo[k] - 1, outerTo[k]);
        if (walls === 2) supportFrom(inner, outerTo[k], innerTo[k]);
        else {
          const { n, above, D } = virtualInner(k);
          for (let j = 0; j <= n; j++) {
            innerPoint(k, seams[k] + j / n, D, layerZ[k], above);
            supportPush(inner, ix, iy, layerZ[k]);
          }
        }
        if (inner.onto) supportFrom(inner, outerFrom[k + 1], outerFrom[k + 1] + 1);
        supportReady(inner);
      }
      if (k === nb - 1 && floorOf !== k) {
        // With two walls the print lays an inner loop on the base's top too,
        // which by a drainage hole lies further in than the clay one wall lays.
        if (twoWalls && walls === 1) {
          const { n } = pointsAround(m, k * h, (k + 1) * h, printCap);
          const above = besideAbove(m, k);
          floorReady(k, n, (j) => innerPoint(k, seams[k] + j / n, 0, layerZ[k], above));
        } else floorReady(k);
        floorOf = k;
      }
      return ls;
    };
    const radiusOf = (s, q) => Math.sqrt(s.xyz[3 * q] * s.xyz[3 * q] + s.xyz[3 * q + 1] * s.xyz[3 * q + 1]);
    // The nearest a layer's clay comes to (x, y) at the height [zLo, zHi];
    // the move onto the next layer only where `onto`.
    const nearOn = (ls, x, y, zLo, zHi, onto) => {
      const { out, inner } = ls;
      let best = Infinity;
      const nOut = out.onto && !onto ? out.n - 1 : out.n;
      if (nOut > 1 && out.zHi >= zLo && out.zLo <= zHi) best = supportNear(out, x, y, zLo, zHi, nOut);
      if (ls.k === nb - 1 && nOut > 1 && floorZ >= zLo && floorZ <= zHi) {
        // Inside the ring of a base's top, at its height, the floor in to its innermost clay.
        let a = out.turn * datan2(y, x);
        a -= TAU * Math.floor((a - out.start) / TAU);
        const q = supportSpan(out, nOut, a);
        const ring = Math.max(radiusOf(out, q), radiusOf(out, q + 1 < nOut ? q + 1 : 0));
        const r = Math.sqrt(x * x + y * y);
        if (r <= ring) best = Math.min(best, Math.max(floorIn[floorBin(x, y)] - r, 0));
      }
      const nIn = inner.onto && !onto ? inner.n - 1 : inner.n;
      if (nIn > 1 && inner.zHi >= zLo && inner.zLo <= zHi) best = Math.min(best, supportNear(inner, x, y, zLo, zHi, nIn));
      return best;
    };
    // How far a bead of layer j at (x, y), sitting on `foot`, lies from the
    // clay under it. The move onto the layer lies under the end of its lap,
    // beside its start: it counts where `lapEnd`, from half a lap on.
    const offAt = (x, y, foot, j, lapEnd) => {
      const zLo = foot - h / 2;
      const zHi = foot + h / 2;
      let best = nearOn(clayOf(j - 1), x, y, zLo, zHi, lapEnd);
      if (j >= 2) best = Math.min(best, nearOn(clayOf(j - 2), x, y, zLo, zHi, true));
      // Nothing at its height: free, however near the path below is in plan.
      return best === Infinity ? 2 * limit : best;
    };
    // The run along the path: its length so far (-1: none open), its first
    // and last beads in the path, how far the last point read lay from the
    // clay under it, and where that point is.
    let run = -1;
    let runFrom = -1;
    let runTo = -1;
    let lastOff = 0;
    let lx = 0, ly = 0, lz = 0;
    // The layers of the open run's points the preview does not lay: flagged
    // with the run, so the warning names their heights as the print's does
    // (review round 3 of #26), and only where the run flags beads of its own.
    let unlaidLo = L;
    let unlaidHi = -1;
    const flag = () => {
      if (run > BRIDGE_BEADS * w + 1e-9 && runFrom >= 0) {
        for (let p = runFrom; p <= runTo; p++) buf.issues[p] |= ISSUE.support;
        for (let k = unlaidLo; k <= unlaidHi; k++) unlaidSupport[k] = 1;
      }
      run = -1;
      runFrom = -1;
      unlaidLo = L;
      unlaidHi = -1;
    };
    // A point of layer j in the open run: at its place in the path, or by its layer where it has none.
    const inRun = (at, j) => {
      if (at >= 0) {
        if (runFrom < 0) runFrom = at;
        runTo = at;
      } else {
        unlaidLo = Math.min(unlaidLo, j);
        unlaidHi = Math.max(unlaidHi, j);
      }
    };
    // The next point along the path: at (x, y, z), its bead `height` high (0:
    // it lays no clay), of layer j; `at` its place in the path, or -1 for
    // one the preview doesn't lay; `starts` whether a run may start on it,
    // `ahead` whether one may start on the point after it.
    const readPoint = (x, y, z, height, j, lapEnd, at, starts, ahead) => {
      const dx = x - lx, dy = y - ly, dz = z - lz;
      const move = Math.sqrt(dx * dx + dy * dy + dz * dz);
      lx = x;
      ly = y;
      lz = z;
      if (!(height > 0)) {
        if (run >= 0) flag();
        lastOff = 0;
        return;
      }
      // With no run open, a point no run starts on counts only as the move
      // into the next where one may start there (half the two walls' path,
      // the inner loop, need not be read).
      if (run < 0 && !starts && !ahead) return;
      const here = offAt(x, y, z - height, j, lapEnd);
      const before = lastOff;
      lastOff = here;
      if (here > limit) {
        if (run >= 0) run += move;
        else if (starts) run = before > limit ? move : (move * (here - limit)) / (here - before);
        else return;
        inRun(at, j);
      } else if (run >= 0) {
        run += (move * (before - limit)) / (before - here);
        inRun(at, j);
        flag();
      }
    };
    // Where the path is before layer i: the last point the layer below
    // laid, which with two walls is its inner loop's end.
    const placeBefore = (i) => {
      if (walls === 1 && hasInner(i - 1)) {
        const { above, D } = virtualInner(i - 1);
        innerPoint(i - 1, seams[i - 1] + 1, D, layerZ[i - 1], above);
        [lx, ly, lz] = [ix, iy, layerZ[i - 1]];
      } else {
        const q = layerStarts[i] - 1;
        [lx, ly, lz] = [xyz[3 * q], xyz[3 * q + 1], xyz[3 * q + 2]];
      }
      lastOff = 0;
    };
    // Layer i along the path, as far as `read` asks: every point, or with
    // none read only as far as a run carried into it goes. Whether it read
    // the layer to its end.
    const walkLayer = (i, read) => {
      const ls = layerStarts[i];
      const half = outerTo[i] - laidAt[i];
      if (walls === 1 && hasInner(i - 1) && outerFrom[i] !== ls) {
        // The print's connector out, onto the point the layer below ended on:
        // onto the first wall layer it lays no clay, and a run ends there.
        const q = ls - 1;
        readPoint(xyz[3 * q], xyz[3 * q + 1], layerZ[i - 1], i === first ? 0 : h, i, false, -1, true, true);
      }
      const end = layerStarts[i + 1];
      const tailOf = walls === 1 && hasInner(i);
      for (let p = ls; p < end; p++) {
        if (!read && run < 0) return false;
        const tail = p >= outerTo[i];
        // The next layer's first point may start a run; the preview's virtual inner loop may not.
        const ahead = p + 1 < end ? buf.kinds[p + 1] === KIND.outer : !tailOf;
        readPoint(xyz[3 * p], xyz[3 * p + 1], xyz[3 * p + 2], buf.height[p], i, tail || 2 * (p - laidAt[i]) >= half, p, p === ls || buf.kinds[p] === KIND.outer, ahead);
      }
      if (tailOf) {
        const { n, above, D } = virtualInner(i);
        const innerHeight = h + (layerZ[i] - (i + 1) * h) - (layerZ[i - 1] - i * h);
        // On Planar's top layer the print's inner loop stops before its seam
        // (stopShort, D129): its last point at least that far before its end.
        let last = n;
        for (let left = i === top && m.planar ? TOP_STOP_BEADS * w : 0; left > 0 && last > 0; last--) {
          innerPoint(i, seams[i] + last / n, D, layerZ[i], above);
          const [x, y] = [ix, iy];
          innerPoint(i, seams[i] + (last - 1) / n, D, layerZ[i], above);
          left -= Math.sqrt((ix - x) * (ix - x) + (iy - y) * (iy - y));
        }
        for (let j = 0; j <= last; j++) {
          if (!read && run < 0) return false;
          innerPoint(i, seams[i] + j / n, D, layerZ[i], above);
          readPoint(ix, iy, layerZ[i], j === 0 ? h : innerHeight, i, true, -1, false, j === last);
        }
      }
      return true;
    };
    let onFrom = false;
    for (let i = Math.max(nb, 1); i < L; i++) {
      const read = lp.inRange(i) || lp.inRange(i - 1);
      // A run still open at the end of the last layer goes on into this
      // one, read until it ends, wherever the Pattern is.
      if (!read && run < 0) {
        onFrom = false;
        continue;
      }
      if (!onFrom) placeBefore(i);
      onFrom = walkLayer(i, read);
    }
    if (run >= 0) flag();
  }

  // The curve check of a loop with points to spare (V6, #59). A layer gets as
  // many points as the Morph needs at its busiest height. Closer together,
  // they make any corner a smaller circle, and the seam's ramp, some points
  // long, a sharper corner where the wall leans. So such a loop is read as the
  // path would be without them, and the same wall gets the same answer at any
  // number of points a layer: with the plain outline's points, its ramp
  // included. Where the Morph needs more at the heights the lap passes, those
  // read the ramp alone, and the lap is read level with the points it needs.
  function readLoop(loop) {
    const { i, kind, n, climb } = loop;
    const zTop = (i + 1) * h;
    // Without its ramp the lap runs from here up to there: level, or climbing all the way (wallHeight).
    const [from, to] = climb ? [climb(0, 1), climb(1, 1)] : [layerZ[i], layerZ[i]];
    const plain = Math.min(pointsNeeded(m, zTop, 0), n);
    const own = Math.min(pointsNeeded(m, zTop, m.morph?.bumpsAt?.(from, to)), n);
    // With no point to spare markCurvature (core/checks.js) reads the path.
    if (n === (kind === KIND.outer ? plain : own)) return;
    curvesRead[i] |= kind;
    if (kind === KIND.outer) readCurves(loop, plain, { ramped: true, lap: own === plain });
    // An inner loop has no ramp.
    if (kind === KIND.inner || own > plain) readCurves(loop, own, { ramped: false, lap: true });
  }

  // Flags where a loop laid with `points` a turn curves tighter than
  // rules.curveRatio of a bead width in radius: the circle through three of
  // its points next to each other. It has the seam's ramp (`ramped`) or is
  // level, and is read all the way round (`lap`) or only where the ramp is in
  // the circle. A tight circle flags the points of the path nearest to its
  // middle.
  function readCurves({ i, kind, start, u0, span, n, climb, blend, layerMinD, above }, points, { ramped, lap }) {
    const count = Math.max(1, Math.round(n * span));
    const places = Math.max(1, Math.round(points * span));
    const step = count / places;
    const rampSteps = rampStepsOf(points);
    const pathRamp = rampStepsOf(n);
    // What Planar's last loop leaves out before its seam (stopShort).
    let short = start + count < buf.n ? 0 : TOP_STOP_BEADS * w;
    // The loop's start counts, as for markCurvature, when a bead of this wall
    // and layer leads to it (stepOnto); else it is where the layer below ends.
    const first = ramped && buf.kinds[start] === kind && buf.layer[start] === i ? 0 : 1;
    let laid = 0;
    let ax = 0, ay = 0, bx = 0, by = 0;
    for (let j = places; j >= first; j--) {
      const u = u0 + (span * j) / places;
      const ramp = ramped ? Math.min(j / rampSteps, 1) : 1;
      const z = climb ? climb(j / places, ramp) : layerZ[i];
      const q = start + j * step;
      let x, y;
      if (ramp === 1 && j * step >= pathRamp && q < buf.n && Number.isInteger(q) && Math.abs(buf.xyz[3 * q + 2] - z) < 1e-9) {
        // The path has a point there, past its own ramp.
        x = buf.xyz[3 * q];
        y = buf.xyz[3 * q + 1];
      } else if (kind === KIND.inner) {
        innerPoint(i, u, layerMinD, z, above);
        [x, y] = [ix, iy];
      } else {
        wallPoint(u, z, false, i, blend ? 1 - ramp : 0);
        [x, y] = [wx, wy];
      }
      if (short > 0 && j < places) short -= Math.sqrt((x - bx) * (x - bx) + (y - by) * (y - by));
      if (short <= 0) laid++;
      // Three beads, of which a thinning one (D113) may lack the last.
      const beads = laid > 2 && buf.kinds[start + Math.floor((j + 1) * step) + 1] === kind;
      if (beads && (lap || j < rampSteps) && curvesTight(ax, ay, bx, by, x, y, design.rules.curveRatio * w)) {
        cappedLayers[i] = 1;
        for (let p = Math.ceil((j + 0.5) * step); p < (j + 1.5) * step; p++) buf.issues[start + p] |= ISSUE.finePattern;
      }
      ax = bx;
      ay = by;
      bx = x;
      by = y;
    }
  }

  // Gets the path onto the outer wall at u, height z, before a loop: a bead
  // of `kind` when the path is elsewhere (a seam that moved on, or a
  // connector out from the inner wall), nothing when it is already there.
  function stepOnto(i, u, z, kind, checkOverhang) {
    wallPoint(u, z, checkOverhang, i, 1);
    if (buf.n > 0 && !buf.at(wx, wy, z)) buf.push(wx, wy, z, kind, wIssue, i, wNode);
  }

  // Ends the path on its last point at least `length` mm along it before
  // its end, keeping point `from`: Planar's top layer stops before its seam
  // (D129) on a point of its own, so a crisp Pattern's are all nodes (D58).
  // The points it leaves out are kept for the G-code's end wipe.
  let stopTail = new Float64Array(0);
  function stopShort(from, length) {
    const xyz = buf.xyz;
    let q = buf.n - 1;
    for (; q > from && length > 0; q--) {
      const dx = xyz[3 * q] - xyz[3 * q - 3], dy = xyz[3 * q + 1] - xyz[3 * q - 2], dz = xyz[3 * q + 2] - xyz[3 * q - 1];
      length -= Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    stopTail = xyz.slice(3 * q + 3, 3 * buf.n);
    buf.n = q + 1;
  }

  // The seam marker of wall layer i: where the layer starts.
  function markSeam(i, u, z, below = 0) {
    wallPoint(u, z, false, i, below);
    const k = 3 * (i - nb);
    seamLine[k] = wx;
    seamLine[k + 1] = wy;
    seamLine[k + 2] = z;
  }

  // The inner wall: flat where the layer's outer wall ends (its top, or
  // under the rim above it, D113), `spacing` inside the outer wall.
  // Smooth: moved in by `layerMinD` (innerWallDepths), behind the deepest
  // groove, so the walls never cross. Follow pattern: the outer wall moved
  // in along the radius (D27); where the layer above comes down beside it
  // (off the wall's body, D113) it keeps behind the deeper of the two rows.
  // Its bead is `height` high: the climb from the inner loop below (D113).
  function innerLoop(i, uS, n, layerMinD, firstKind, zTop, height = h) {
    const above = besideAbove(m, i);
    if (!lp?.inRange(i)) loops.push({ i, kind: KIND.inner, start: buf.n, u0: uS, span: 1, n, layerMinD, above });
    for (let j = 0; j <= n; j++) {
      const u = uS + j / n;
      innerPoint(i, u, layerMinD, zTop, above);
      const node = innerWall === 'smooth' ? 0 : isNode(i, u);
      buf.push(ix, iy, zTop, j === 0 ? firstKind : KIND.inner, iIssue, i, node, j === 0 ? h : height);
    }
  }
  // One inner wall point of layer i at outline position u, into ix, iy,
  // iIssue: the inner loop's, and the one bead support reads under the
  // layer above in the preview (markBridges).
  let ix = 0, iy = 0, iIssue = 0;
  function innerPoint(i, u, layerMinD, zTop, above) {
    plan.unitPoint(u, unit);
    const unitLength = Math.sqrt(unit[0] * unit[0] + unit[1] * unit[1]);
    let D = innerWall === 'smooth' ? layerMinD : m.displacement(zTop, u, i);
    if (above && innerWall !== 'smooth') D = Math.min(D, m.displacement(zTop, u, i + 1));
    let base = profile.at(zTop);
    if (morphed) base = Math.max(base + m.morphAt(zTop, u), rMin);
    let radius = base * unitLength + D - spacing;
    const floor = Math.max(rMin - spacing, w / 2);
    iIssue = 0;
    // A rounding under it is not too narrow, as centrePoint reads the outer wall.
    if (radius < floor - 1e-9) { radius = floor; iIssue |= ISSUE.narrow; }
    const t = m.twistAt(zTop);
    const s = radius / unitLength;
    ix = (unit[0] * t.c - unit[1] * t.s) * s;
    iy = (unit[0] * t.s + unit[1] * t.c) * s;
  }

  // The infill of base layer k (core/base-infill.js), in the footprint's own
  // frame: the curves it follows are the ring's centreline moved inward.
  function infillOf(k, inset, below) {
    const zTop = (k + 1) * h;
    const r = profile.at(zTop);
    // With a morph the curves start as the morphed outline and lose the
    // morph evenly on the way in, so they close on the middle as the plain
    // outline does. Counted from the morph's furthest push out, every curve
    // is at most one spacing from the next.
    const top = morphed ? Math.max(r + m.morphRange(zTop).hi, rMin) : r;
    const a = top;
    const b = top * plan.ratio;
    const depth = Math.min(a, b) - inset;
    const holeMm = design.base.hole.diameter;
    const fadeEnd = morphed && holeMm > 0 ? holeFade(plan, a, b, inset, depth, holeMm / 2 + w / 2) : null;
    const curve = morphed
      ? (u, delta, out) => {
        const dent = Math.max(r + m.morphAt(zTop, u - Math.floor(u)), rMin) - top;
        // Without a hole the morph is gone at the middle. With one, at the
        // hole's lap (fix 5 of the solid review, D123): each point round the
        // floor loses it by the curve that meets the hole there, else the
        // dents run into the hole. On a round or oval floor a dent never
        // moves in faster than the curves do, so the curves never turn back
        // and cross (they would on an oval, whose long ends reach the hole
        // late). At a rectangle's corners a dent moves up to √2 times as
        // fast; laps there can cross with a strong Morph (30 mm and more), as
        // they do without a hole. A dent deeper than the room to the hole
        // keeps some of the morph there, and the curves stop at the hole's lap.
        const end = fadeEnd ? Math.max(fadeEnd.at(u), -dent * Math.max(1, plan.ratio)) : depth;
        const fade = end > 0 ? Math.max(1 - delta / end, 0) : 0;
        const rr = top + dent * fade;
        plan.point(u, rr, rr * plan.ratio, inset + delta, out);
        if (fadeEnd && fade > 0) fadeEnd.keepOut(out);
      }
      : (u, delta, out) => plan.point(u, a, b, inset + delta, out);
    const { c, s } = m.twistAt(zTop);
    return baseInfill({
      pattern: design.base.pattern,
      layer: k,
      uS: seams[k],
      w,
      step: design.base.spacingRatio * w,
      pointStep: baseStep,
      curve,
      perimeter: (delta) => plan.perimeter(a, b, inset + delta),
      centre: depth,
      holeMm: design.base.hole.diameter,
      corners: (delta) => plan.cornersOf(a, b, inset + delta),
      endU: below ? below.u : NaN,
      // Where the layer below ended, turned back into this layer's frame.
      endXY: below ? [below.x * c + below.y * s, below.y * c - below.x * s] : null,
    });
  }

  // Base layers (design §9.4, research §5.4 stage 6): the ring(s) plus the
  // infill inside, alternating direction so the last base layer ends at the
  // seam on the outer ring and the wall starts in place.
  //   outward: middle → infill out → step to the ring → ring loop to the seam
  //   inward:  step up at the seam → ring loop → step in → infill in to the middle
  // Every base layer is flat at its top, rings included, so each ring sits
  // exactly one layer height on the ring below; the climb from one to the
  // next is a short step up with no bead (at the seam, or in the middle).
  // An outward infill starts right over the end of the inward one below it,
  // so that step up stays short.
  const inset = walls === 2 ? spacing : 0;
  let below = null;
  // Where each layer's outer loop (or a base's ring) runs in the path, from
  // its step onto the seam or the point already there, its first bead after
  // that step, and where its inner loop ends: bead support reads them once
  // every layer is laid (markBridges, D115).
  const outerFrom = new Uint32Array(L);
  const outerTo = new Uint32Array(L);
  const laidAt = new Uint32Array(L);
  const innerTo = new Uint32Array(L);
  for (let k = 0; k < nb; k++) {
    layerStarts[k] = buf.n;
    layerZ[k] = (k + 1) * h;
    const uS = seams[k];
    const { n } = pointsAround(m, k * h, (k + 1) * h, layerCap);
    const outward = (nb - 1 - k) % 2 === 0;
    const fill = infillOf(k, inset, outward ? below : null);
    const count = fill.xy.length / 2;
    const zTop = (k + 1) * h;
    const { c, s } = m.twistAt(zTop);
    const bead = (q, kind) => {
      const x = fill.xy[2 * q];
      const y = fill.xy[2 * q + 1];
      buf.push(x * c - y * s, x * s + y * c, zTop, kind, 0, k);
    };
    if (outward) {
      for (let q = count - 1; q >= 0; q--) bead(q, q === count - 1 ? KIND.none : KIND.base);
      if (walls === 2) innerLoop(k, uS, n, 0, count ? KIND.base : KIND.none, zTop);
      outerLoop(k, uS, uS + 1, n, null, KIND.outer, walls === 2 ? KIND.connector : count ? KIND.base : KIND.none, false);
      [outerFrom[k], outerTo[k]] = [loopStart, buf.n];
      below = null;
    } else {
      outerLoop(k, uS, uS + 1, n, null, KIND.outer, KIND.none, false);
      [outerFrom[k], outerTo[k]] = [loopStart, buf.n];
      if (walls === 2) innerLoop(k, uS, n, 0, KIND.connector, zTop);
      for (let q = 0; q < count; q++) bead(q, KIND.base);
      below = count ? { u: fill.endU, x: buf.xyz[3 * (buf.n - 1)], y: buf.xyz[3 * (buf.n - 1) + 1] } : null;
    }
  }

  // Wall layers: outer loop, then for two walls a connector in at the seam,
  // the inner loop flat where the outer wall ended and a connector back out
  // to the next layer's start.
  //   The climb (wallHeight): with Planar (D129) every layer climbs over its
  //   ramp alone, and the path stops short of the top layer's seam
  //   (TOP_STOP_BEADS). With Spiral ends (D113) the first wall layer above
  //   a flat one (the base's top, or the first layer on the bed) climbs the
  //   whole lap with its bead growing from nothing; the top layer is level
  //   with its bead thinning out over the layer under it, which climbs the
  //   whole lap to the rim; the layers between change from those to the seam
  //   ramp, so no layer steps up at its seam.
  //   Seam moved back: starting the layer behind where the one below ended
  //   would run over that layer's last beads at their own height. The layer
  //   starts where the one below ended and stops at its own seam, a little
  //   short of a full turn; the next layer covers the rest.
  const first = Math.max(nb, 1);
  const top = L - 1;
  const topInner = topHasInnerLoop(m);
  // The outer wall of the layer below, point by point (a along it from its
  // start, and z), and how much of a turn it ran: for the bead of a layer
  // that follows the gap under it. Two, swapped each layer.
  const newRecord = () => ({ a: new Float64Array(MAX_POINTS_PER_LAYER + 3), z: new Float64Array(MAX_POINTS_PER_LAYER + 3), count: 0, span: 1 });
  let under = newRecord();
  let own = newRecord();
  // How far along the outline (in u) the twist turns it per mm up, at u:
  // the twist's angle over the outline's polar angle per u there, which is
  // not even round a rectangle or an oval.
  const turnPerMm = (u) => {
    let d = plan.angleAt(u + 1e-4) - plan.angleAt(u - 1e-4);
    d -= TAU * Math.round(d / TAU);
    return (m.twistPerMm * 2e-4) / d;
  };
  // The height of that layer's outer wall at a along it from its start, held at its ends.
  const underAt = (a) => {
    const { a: as, z: zs, count } = under;
    if (a <= as[0]) return zs[0];
    if (a >= as[count - 1]) return zs[count - 1];
    let lo = 0;
    let hi = count - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (as[mid] <= a) lo = mid; else hi = mid;
    }
    return zs[lo] + ((a - as[lo]) / (as[hi] - as[lo])) * (zs[hi] - zs[lo]);
  };
  // Whether wall layer i's bead follows the gap under it (D113): off the
  // wall's body, and on the first layer of the body, whose layer below
  // climbs more than the ramp. On the body every gap is a layer (the bead
  // is a full layer, written as it always was).
  const followsGap = (i) => i > first && (!onBody(m, i) || !onBody(m, i - 1));
  for (let i = nb; i < L; i++) {
    layerStarts[i] = buf.n;
    const uS = seams[i];
    const { n, capped, simplified: thinned } = pointsAround(m, i * h, (i + 1) * h, layerCap);
    if (thinned) simplified = true;
    const start = buf.n;
    minD = Infinity;
    maxD = -Infinity;
    if (i === 0) {
      markSeam(0, uS, h);
      outerLoop(0, uS, uS + 1, n, null, KIND.outer, KIND.none, false);
      [outerFrom[0], outerTo[0]] = [loopStart, buf.n];
    } else {
      let ahead = uS - seams[i - 1];
      ahead -= Math.round(ahead);
      const u0 = ahead < 0 ? uS - ahead : uS;
      const zStart = layerZ[i - 1];
      markSeam(i, u0, zStart, 1);
      // On a flat layer the step onto a seam that moved on lays nothing: there is no gap under it.
      stepOnto(i, u0, zStart, i === first ? KIND.none : buf.lastKind() === KIND.inner ? KIND.connector : KIND.outer, true);
      const climb = i < top || m.planar ? (theta, ramp) => wallHeight(m, i, theta, ramp) : null;
      let bead = null;
      if (i === first && m.planar) {
        // Planar's first wall layer has its ramp on the flat layer: the bead
        // is as high as the gap, from nothing to a full layer (D129).
        bead = (a, z, ramp) => h * ramp;
      } else if (i === first && i < top) {
        // The growing bead: from the flat layer's top up to the wall.
        bead = (a, z) => Math.min(Math.max(z - first * h, 0), h);
      } else if (followsGap(i)) {
        // The bead as high as the gap under it: the climb over the layer
        // below's outer wall at the same place, 1 to 1 + 1/CLIMB_LAYERS
        // layers on the laps that catch up with the ramp and under the rim,
        // and thinning out to nothing on the level top layer (on a pot too
        // short for the climb, from up to two layers where the layer under
        // it fell short of the rim: no air is left under it). This layer
        // starts `lead` round from where that layer ended, and that layer is
        // `short` of a full turn where its seam moved back; a place before
        // its start lies on the layer below it, where it starts, and one
        // past its end on the step onto this seam, where it ends. A twist
        // turns the layer below by the height between them: the same place
        // is at the same angle round the axis.
        const lead = Math.max(ahead, 0);
        const short = 1 - under.span;
        bead = (a, z) => {
          const at = lead + a - short;
          let zb = underAt(at);
          if (m.twistPerMm !== 0) {
            // The place b on the layer below where b − at is the turn over
            // the height between them: where off(b) = b − at − turn·(z −
            // zb(b)) is 0. It is below 0 a turn over three layers back and
            // above it as far on. The layer below only climbs, so with the
            // twist the way the path runs there is one such place; against
            // it a steep ramp can fold back over itself, and the bead lies
            // on the highest, the last place off(b) rises through 0: found
            // by stepping back from the far end, then halving.
            const turn = turnPerMm(u0 + a);
            const reach = 3 * h * Math.abs(turn);
            const off = (b) => b - at - turn * (z - underAt(b));
            let hi = at + reach;
            let lo = hi;
            for (let k = 1; k <= SAME_PLACE_STEPS; k++) {
              lo = at + reach - (2 * reach * k) / SAME_PLACE_STEPS;
              if (off(lo) < 0) break;
              hi = lo;
            }
            for (let k = 0; k < 40; k++) {
              const b = (lo + hi) / 2;
              if (off(b) < 0) lo = b; else hi = b;
            }
            zb = underAt((lo + hi) / 2);
          }
          return Math.max(z - zb, 0);
        };
      }
      const laid = buf.n;
      outerLoop(i, u0, uS + 1, n, climb, KIND.outer, KIND.none, true, true, bead, own);
      // Planar's top layer stops before its seam (D129): the path's last
      // loop, the outer one with one wall, the inner one with two (below).
      if (i === top && m.planar && design.finish.walls === 1) stopShort(laid, TOP_STOP_BEADS * w);
      [outerFrom[i], outerTo[i], laidAt[i]] = [loopStart, buf.n, laid];
      own.span = uS + 1 - u0;
      [under, own] = [own, under];
    }
    layerZ[i] = layerTop(m, i);
    // A smooth inner wall stands where innerWallDepths puts it (D123).
    const innerD = innerDepths ? innerDepths[i] : minD;
    if (maxD - innerD > maxGapMm) maxGapMm = maxD - innerD;
    // The inner loop runs level where the outer wall ended, so its bead is
    // as high as that climbed from the layer below's end: a layer on the
    // body, which is every layer with Planar (D129), 1 + 1/CLIMB_LAYERS
    // layers under the rim with Spiral ends (D113). Written as the two ends'
    // rise over their layer tops, so a body layer's is exactly h.
    const innerHeight = i > 0 ? h + (layerZ[i] - (i + 1) * h) - (layerZ[i - 1] - i * h) : h;
    if (walls === 2 && (i < top || topInner)) innerLoop(i, uS, n, innerD, KIND.connector, layerZ[i], innerHeight);
    if (walls === 2 && i === top && i > 0 && m.planar) stopShort(outerTo[i], TOP_STOP_BEADS * w);
    innerTo[i] = buf.n;
    if (capped) {
      cappedLayers[i] = 1;
      for (let p = start; p < buf.n; p++) buf.issues[p] |= ISSUE.finePattern;
    }
  }
  layerStarts[L] = buf.n;
  // Bead support on the Pattern's layers and the layer on top of them (D115).
  if (lp) markBridges();
  loops.forEach(readLoop);

  const count = buf.n;
  return {
    model: m,
    walls,
    path: buf.xyz.slice(0, 3 * count),
    kinds: buf.kinds.slice(0, count),
    issues: buf.issues.slice(0, count),
    layerOf: buf.layer.slice(0, count),
    /** 1 where a point is a node of the Pattern (D37), or null without one. */
    nodes: buf.node ? buf.node.slice(0, count) : null,
    /** The height of the bead ending at each point in mm (D113, D129): a layer, less on the growing and thinning bead or Planar's first ramp, 0 without clay. */
    heights: buf.height.slice(0, count),
    layerStarts,
    /** Where each layer's path ends in mm (above its top under the rim with Spiral ends, D113). */
    layerZ,
    /** Each layer's own top, (i + 1)·h: the height of every message, the G-code's ;Z: and {layer_z}. */
    layerTops: Float64Array.from(layerZ, (_, i) => (i + 1) * h),
    cappedLayers,
    /** The loops readLoop has read on each layer: KIND.outer, KIND.inner or both, as bits. */
    curvesRead,
    /** 1 on a layer where the preview reads a flagged run over the print's inner loop or connectors, which it does not lay (D115). */
    unlaidSupport,
    seamLine,
    seams,
    /** x, y, z of the points Planar's top layer leaves out when it stops short of its seam (D129), in order; empty without a stop. The end wipe runs along them first. */
    stopTail,
    pointCount: count,
    maxGapMm,
    simplified,
  };
}

/**
 * Skirt loops around the first layer's footprint (research §5.4 stage 7).
 * @param {ReturnType<typeof createWallModel>} m
 * @param {{ skirt: { offsetMm: number, loops: number } }} printer
 * @returns {Float64Array[]} one x,y,z array per loop, innermost first
 */
export function buildSkirt(m, printer) {
  const loops = [];
  const { offsetMm, loops: count } = printer.skirt;
  const z = m.h;
  const r = m.profile.at(z) + (m.morph ? Math.max(m.morphRange(z).hi, 0) : 0);
  const a = r;
  const b = r * m.plan.ratio;
  const xy = new Float64Array(2);
  const t = m.twistAt(z);
  for (let k = 0; k < count; k++) {
    const delta = -(offsetMm + k * m.w);
    const n = Math.max(64, Math.ceil(m.plan.perimeter(a, b, delta) / m.w));
    const loop = new Float64Array(3 * (n + 1));
    for (let j = 0; j <= n; j++) {
      m.plan.point(j / n, a, b, delta, xy);
      loop[3 * j] = xy[0] * t.c - xy[1] * t.s;
      loop[3 * j + 1] = xy[0] * t.s + xy[1] * t.c;
      loop[3 * j + 2] = z;
    }
    loops.push(loop);
  }
  return loops;
}
