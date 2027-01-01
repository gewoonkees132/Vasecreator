// The floor inside the base ring (design §9.4, docs/design/v2-base-infill.md):
// one path per base layer that covers the floor once and leaves no way
// through for water. Base layers come in pairs (D76): the first of a pair
// runs from the seam inward, the second comes back out and ends at the seam,
// so every pair starts and stops at the same point. Two infills (D77), the
// two layouts clay practice backs, share the same sealing rules:
//
//   Overlap   the infill starts with a closed lap beside the ring, on average
//             a quarter bead into it, so the floor is welded to the wall.
//   Stagger   that lap sits half a spacing further in on every other layer,
//             and the tracks inside it with it, so a bead lies over each
//             groove of the layer below. Lines turn 90° per layer instead.
//   Closed    the path ends with a closed lap round the hole, or round the
//   middle    middle of the floor, so neither is the loose end of a bead.
//
// Everything here is in the footprint's own frame (before the twist) and is
// built going inward from the seam; the toolpath runs it backward on the
// layers that print from the middle out.

import { TAU, clamp, datan2, dcos, dsin, frac } from './math.js';

/** The infills of base.pattern. */
export const BASE_PATTERNS = Object.freeze(['spiral', 'lines']);

/** Base layers come in pairs: in on one, back out on the next (D76). */
export const BASE_PAIR = 2;

/** A base layer count as whole pairs, rounding an odd count up (a floor is never made thinner). */
export const basePairs = (layers) => BASE_PAIR * Math.ceil(Math.max(layers, 0) / BASE_PAIR);

/** The base layers that print: whole pairs, and no more than the pot has layers. */
export const wholePairs = (layers, layerCount) => BASE_PAIR * Math.floor(Math.min(layers, layerCount) / BASE_PAIR);

/** How far the lap beside the ring overlaps it, as a share of a bead, averaged over two layers. */
export const RING_OVERLAP = 0.25;

/** How far the ends of the lines run into the bead beside the ring, past its inner edge, as a share of a bead. */
export const TIP_OVERLAP = 0.25;

const hypot = (x, y) => Math.sqrt(x * x + y * y);

/**
 * The infill of one base layer.
 * @param {object} o
 * @param {'spiral' | 'lines'} o.pattern
 * @param {number} o.layer the base layer's index (the stagger and the lines' direction go by it)
 * @param {number} o.uS the seam's outline position
 * @param {number} o.w bead width
 * @param {number} o.step spacing between tracks
 * @param {number} o.pointStep spacing of points along a curve
 * @param {(u: number, delta: number, out: Float64Array) => void} o.curve the ring's centreline moved in by delta
 * @param {(delta: number) => number} o.perimeter its length
 * @param {number} o.centre the delta at which the outline closes on its middle
 * @param {number} o.holeMm drainage hole diameter, 0 for none (a round hole, whatever the footprint)
 * @param {(delta: number) => number[]} o.corners outline positions of that curve's corners, which the path must not cut
 * @param {number} [o.endU] outline position the path should end at (where the layer below ended)
 * @param {number[]} [o.endXY] the same as a point, for the lines
 * @returns {{ xy: number[], endU: number }} x, y pairs from beside the ring at
 *   the seam inward (empty when the ring alone fills the floor), and the
 *   outline position of the last point
 */
export function baseInfill(o) {
  const { w, step } = o;
  // The lap beside the ring: nearer on even layers, half a spacing further
  // in on odd ones, never past a bead width (the ring and it would part).
  const far = Math.min((1 - RING_OVERLAP) * w + step / 4, w);
  const near = Math.max(far - step / 2, w / 4);
  const first = o.layer % 2 === 1 ? far : near;
  // The innermost lap: its bead's edge on the hole, or a loop that just
  // closes over the middle.
  const holeR = o.holeMm > 0 ? o.holeMm / 2 + w / 2 : 0;
  const inner = o.centre - (holeR || step / 2);
  const out = [];
  const t = { ...o, first, inner, out, xy: new Float64Array(2), holeR };

  if (inner <= w / 4) return { xy: out, endU: o.uS };
  let endU;
  if (inner <= first) {
    // Room for one lap only.
    const laps = closing(o.uS, o.endU);
    trace(t, 0, laps, () => inner);
    endU = o.uS + laps;
  } else if (o.pattern === 'lines' && inner - far >= 1.5 * step) {
    // Room for lines on both layers of the pair, or on neither: a pair is
    // one infill, so its second layer starts where its first one ended.
    endU = lines(t);
  } else {
    endU = spiral(t);
  }
  return { xy: dedupe(out), endU };
}

// Laps of the closing loop from outline position `from`: one, plus whatever
// brings the path to `endU`, so a layer printed outward starts right over
// the end of the layer below.
function closing(from, endU) {
  if (!Number.isFinite(endU)) return 1;
  const extra = frac(endU - from);
  return extra < 1e-6 || extra > 1 - 1e-6 ? 1 : 1 + extra;
}

// Points along the curve from lap p0 to p1 (laps counted from the seam),
// `deltaAt(p)` in from the ring: both ends, and points a pointStep apart.
function trace(t, p0, p1, deltaAt) {
  const { curve, perimeter, uS, pointStep, w, out, xy } = t;
  let p = p0;
  for (;;) {
    const delta = deltaAt(p);
    curve(uS + p, delta, xy);
    out.push(xy[0], xy[1]);
    if (p >= p1) break;
    // At least eight points a lap, however small the loop.
    let next = p + Math.min(pointStep / Math.max(perimeter(delta), w), 1 / 8);
    for (const c of t.corners(delta)) {
      const at = p + frac(c - uS - p);
      if (at > p + 1e-9 && at < next) next = at;
    }
    p = next > p1 - 1e-9 ? p1 : next;
  }
}

function dedupe(out) {
  const kept = [];
  for (let i = 0; i < out.length; i += 2) {
    const n = kept.length;
    if (n && Math.abs(kept[n - 2] - out[i]) < 1e-9 && Math.abs(kept[n - 1] - out[i + 1]) < 1e-9) continue;
    kept.push(out[i], out[i + 1]);
  }
  return kept;
}

// Spiral: a closed lap beside the ring, a spiral peeling off it one spacing
// a lap, and a closed lap where it arrives. Each closed lap is overlapped by
// the lap of spiral next to it, never left with a gap.
function spiral(t) {
  const { first, inner, step, uS } = t;
  const arrive = 1 + (inner - first) / step;
  const laps = closing(uS + arrive, t.endU);
  trace(t, 0, 1, () => first);
  trace(t, 1, arrive, (p) => first + step * (p - 1));
  trace(t, arrive, arrive + laps, () => inner);
  return aroundHole(t, uS + arrive + laps);
}

const angleOf = ([x, y]) => datan2(y, x);
// How far on angle b lies from angle a, as a share of a turn.
const onFrom = (a, b) => frac((b - a) / TAU);
// The place a share f of the way from point a to point b.
const between = ([ax, ay], [bx, by], f) => [ax + f * (bx - ax), ay + f * (by - ay)];

// A round hole in a floor that isn't round: the laps stop where they first
// touch the hole, on the floor's narrow side, and the floor beside the hole
// on its long sides is still open. The hole gets a closed lap of its own,
// and the laps that would run through it are printed as arcs from the hole
// round and back to it, joined along the hole's lap. Returns the outline
// position the path ends at (not a number when it ends on the hole's lap).
function aroundHole(t, endU) {
  const { holeR: R, inner, centre, step, out, pointStep } = t;
  if (!(R > 0)) return endU;
  // On a round floor the last lap is the hole's lap already.
  if (polygon(t, inner).every(([x, y]) => Math.abs(hypot(x, y) - R) < 1e-6 * R)) return endU;
  const deltas = [];
  const last = centre - step / 2;
  for (let d = inner + step; d < last - 1e-9; d += step) deltas.push(d);
  const n = deltas.length;
  if (n && last - deltas[n - 1] < step / 2) deltas[n - 1] = ((n > 1 ? deltas[n - 2] : inner) + last) / 2;
  deltas.push(last);

  // The arcs: the parts of each lap outside the hole's lap, grouped by the
  // side of the hole they are on, outermost first.
  const lobes = [];
  for (const delta of deltas) {
    const lap = polygon(t, delta);
    const next = (i) => (i + 1) % lap.length;
    const outside = lap.map(([x, y]) => hypot(x, y) > R);
    // Where the edge from point i to the next one, one of them outside, crosses the hole's lap.
    const cross = (i) => {
      const from = hypot(...lap[i]);
      const [x, y] = between(lap[i], lap[next(i)], (R - from) / (hypot(...lap[next(i)]) - from));
      const l = hypot(x, y) || 1;
      return [(x * R) / l, (y * R) / l];
    };
    const start = lap.findIndex((_, i) => !outside[i] && outside[next(i)]);
    if (start < 0) continue;
    let arc;
    for (let q = 0; q < lap.length; q++) {
      const i = (start + q) % lap.length;
      if (outside[next(i)]) {
        if (!outside[i]) arc = [cross(i)];
        arc.push(lap[next(i)]);
      } else if (outside[i]) {
        arc.push(cross(i));
        let length = 0;
        for (let v = 1; v < arc.length; v++) length += hypot(arc[v][0] - arc[v - 1][0], arc[v][1] - arc[v - 1][1]);
        if (length <= 0.3 * t.w) continue;
        const a0 = angleOf(arc[0]);
        const a1 = angleOf(arc.at(-1));
        const mid = a0 + onFrom(a0, a1) * (TAU / 2);
        const home = lobes.find((lobe) => onFrom(lobe.a0, mid) <= onFrom(lobe.a0, lobe.a1));
        if (home) home.arcs.push(arc); else lobes.push({ a0, a1, arcs: [arc] });
      }
    }
  }

  // Onto the hole's lap, once round it, then lobe by lobe going round.
  let at = angleOf(out.slice(-2));
  const ring = (a) => out.push(R * dcos(a), R * dsin(a));
  // Along the hole's lap from the angle the path is at, `turn` on.
  const round = (turn, least) => {
    const steps = Math.max(least, Math.ceil((Math.abs(turn) * R) / pointStep));
    for (let v = 1; v <= steps; v++) ring(at + (turn * v) / steps);
  };
  // To angle b, the shorter way.
  const along = (b) => {
    const turn = onFrom(at, b) * TAU;
    round(turn > TAU / 2 ? turn - TAU : turn, 1);
    at = b;
  };
  ring(at);
  round(TAU, 8);
  lobes.sort((p, q) => onFrom(at, p.a0) - onFrom(at, q.a0));
  const gap = (a) => Math.min(onFrom(at, a), 1 - onFrom(at, a));
  for (const arc of lobes.flatMap((lobe) => lobe.arcs)) {
    // From its nearer end to the other.
    if (gap(angleOf(arc[0])) > gap(angleOf(arc.at(-1)))) arc.reverse();
    along(angleOf(arc[0]));
    for (const p of arc.slice(1)) out.push(...p);
    at = angleOf(arc.at(-1));
  }
  if (t.endXY) along(angleOf(t.endXY));
  return NaN;
}

// A closed curve as points, the first at the seam: evenly spaced ones, and its sharp corners.
function polygon(t, delta) {
  const even = Math.min(Math.max(Math.ceil(t.perimeter(delta) / t.pointStep), 24), 2880);
  const us = Array.from({ length: even }, (_, i) => i / even);
  // Corners are points of their own, so the curve isn't cut short there.
  for (const c of t.corners(delta)) {
    const at = frac(c - t.uS);
    if (us.every((u) => Math.abs(u - at) > 1e-9)) us.push(at);
  }
  us.sort((a, b) => a - b);
  return us.map((u) => {
    t.curve(t.uS + u, delta, t.xy);
    return [t.xy[0], t.xy[1]];
  });
}

// The hole's own lap: a circle, whatever the footprint.
function circle(t) {
  const M = Math.min(Math.max(Math.ceil((TAU * t.holeR) / t.pointStep), 12), 2880);
  return Array.from({ length: M }, (_, i) => [t.holeR * dcos((TAU * i) / M), t.holeR * dsin((TAU * i) / M)]);
}

// Along a polygon from position a to position b (point index plus a
// fraction), the shorter way round: the points passed, without the ends.
function walk(out, poly, a, b) {
  const M = poly.length;
  const mod = (v) => ((v % M) + M) % M;
  const ahead = mod(b - a);
  if (ahead <= M / 2) for (let v = Math.floor(a) + 1; v < a + ahead - 1e-9; v++) out.push(...poly[mod(v)]);
  else for (let v = Math.ceil(a) - 1; v > a - (M - ahead) + 1e-9; v--) out.push(...poly[mod(v)]);
}

// Lines: a closed lap beside the ring, then straight lines to and fro inside
// it, turned 90° on every layer so each layer crosses the grooves of the one
// below. The lines end a little inside that lap, lapping onto its bead
// (TIP_OVERLAP), and turn along it: where a line meets the lap at a shallow
// angle, less overlap leaves a sliver open between two line ends. A
// hole gets a closed lap of its own the first time a line reaches it; the
// lines stop at it, fill one side of it going up and the other coming back.
function lines(t) {
  const { first, step, out, layer } = t;
  trace(t, 0, 1, () => first);
  const outer = polygon(t, first + (0.5 - TIP_OVERLAP) * t.w);
  const hole = t.holeR > 0 ? circle(t) : null;

  // The sweep starts on the seam's side on even layers and a quarter turn on
  // from it on odd ones: d is the way it advances, e the way the lines run.
  // With the second wall two beads or more inside the first, a Morph can bring
  // the seam onto the axis: the curve's first point off it then shows the side.
  const side = outer.find((p) => hypot(...p) > 0) ?? [1, 0];
  const [sx, sy] = side.map((v) => v / hypot(...side));
  const [dx, dy] = layer % 2 === 0 ? [-sx, -sy] : [sy, -sx];
  const [ex, ey] = [-dy, dx];
  // The curves the lines meet, and how far along the sweep their points lie.
  const curves = (hole ? [outer, hole] : [outer]).map((poly) => ({ poly, sweep: poly.map(([x, y]) => x * dx + y * dy) }));
  const lo = Math.min(...curves[0].sweep);
  const hi = Math.max(...curves[0].sweep);
  // The lines fit the floor exactly; every other layer that runs the same
  // way has one line more, so its lines don't lie on the ones two below.
  const count = Math.max(1, Math.ceil((hi - lo) / step - 1e-9)) + ((layer >> 1) % 2);
  const pitch = (hi - lo) / count;

  // Where each line crosses the curves, in order along the line: an even number
  // of places, none when the outer curve has no width across the lines.
  const rows = Array.from({ length: count }, (_, i) => {
    const s = lo + pitch * (i + 0.5);
    const hits = [];
    for (const { poly, sweep } of curves) {
      for (let j = 0; j < poly.length; j++) {
        const k = (j || poly.length) - 1;
        const sa = sweep[k] - s;
        const sb = sweep[j] - s;
        if ((sa <= 0) === (sb <= 0)) continue;
        const f = sa / (sa - sb);
        let [x, y] = between(poly[k], poly[j], f);
        if (poly === hole) {
          // On the hole's lap itself, not on the chord between two of its points.
          const onto = t.holeR / hypot(x, y);
          x *= onto;
          y *= onto;
        }
        hits.push({ t: x * ex + y * ey, poly, pos: k + f, x, y });
      }
    }
    return hits.sort((p, q) => p.t - q.t);
  });

  let holeDone = false;
  let cur;
  const straight = (hit) => {
    out.push(hit.x, hit.y);
    cur = hit;
  };
  // To a point on a curve: along the curve when the path is on the same one
  // (a turn, or the way round the hole), straight otherwise.
  const go = (hit) => {
    if (hit.poly === cur.poly) {
      if (hit.poly === hole && !holeDone) {
        for (let k = 1; k <= hole.length; k++) out.push(...hole[(Math.floor(cur.pos) + k) % hole.length]);
        out.push(cur.x, cur.y);
        holeDone = true;
      }
      walk(out, hit.poly, cur.pos, hit.pos);
    }
    straight(hit);
  };
  // A line from one end to the other: straight inside the floor, and
  // along the curve where it leaves it (a hole, or a dent in the outline).
  const through = (hits, reverse) => {
    const way = reverse ? [...hits].reverse() : hits;
    way.forEach((hit, j) => (j % 2 === 1 ? straight : go)(hit));
  };

  // The lines round the hole, `from` to `to`, when they all cross it plainly:
  // in, hole, hole, out. Always an odd number: of an even number the first
  // goes straight through, as any other line. -1: no lines to go round.
  const onHole = rows.map((hits) => hits.some((hit) => hit.poly === hole));
  const plainly = (hits) => hits.length === 4 && hits.every((hit, j) => (hit.poly === hole) === (j === 1 || j === 2));
  const at = onHole.indexOf(true);
  const to = onHole.lastIndexOf(true);
  const from = at >= 0 && rows.slice(at, to + 1).every(plainly) ? at + ((to - at) % 2) : -1;

  // From the seam, starting at the end of the first line nearer it.
  straight({ poly: outer, pos: 0, x: outer[0][0], y: outer[0][1] });
  const toSeam = ({ pos }) => Math.min(pos, outer.length - pos);
  let reverse = rows[0].length > 0 && toSeam(rows[0].at(-1)) < toSeam(rows[0][0]);
  for (let i = 0; i < rows.length; i++) {
    if (i !== from) {
      through(rows[i], reverse);
    } else {
      // Up the side of the hole the path is on, over the hole, and down the
      // other side: half a line at a time, to the hole and back out. The path
      // ends on the outside, at the bottom of the hole, and walks up the
      // outline to the next line.
      const half = (j, high) => (high ? rows[j].slice(2) : rows[j].slice(0, 2));
      const back = (j) => ((j - from) % 2 === 0) === reverse;
      for (let j = from; j <= to; j++) through(half(j, reverse), back(j));
      for (let j = to; j >= from; j--) through(half(j, !reverse), back(j));
      i = to;
    }
    reverse = !reverse;
  }

  // End over the end of the layer below.
  if (t.endXY && cur.poly === outer) {
    // The nearest spot of the curve, between its points too: the step up
    // to this layer is then no more than the stagger between the two.
    const [px, py] = t.endXY;
    let best = null;
    let bestD = Infinity;
    for (let j = 0; j < outer.length; j++) {
      const a = outer[j];
      const b = outer[(j + 1) % outer.length];
      const [bx, by] = [b[0] - a[0], b[1] - a[1]];
      const l2 = bx * bx + by * by;
      const f = l2 > 0 ? clamp(((px - a[0]) * bx + (py - a[1]) * by) / l2, 0, 1) : 0;
      const [x, y] = between(a, b, f);
      const d = hypot(x - px, y - py);
      if (d < bestD) { bestD = d; best = { poly: outer, pos: j + f, x, y }; }
    }
    go(best);
  }
  return cur.poly === outer ? t.uS + cur.pos / outer.length : t.uS;
}
