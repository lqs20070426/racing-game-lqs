// Ember Circuit: the track itself. A closed loop of control points run through a
// Catmull-Rom spline, sampled into a dense centreline with arc lengths, so the
// cars, the camera and the renderer all ask the same questions: where is the
// racing line at distance s, how far is a car from it, and where is the start.
//
// The shape is the point of the game: a long bottom straight into a tight
// hairpin, a fast right-hand sweeper, a flat-out top straight, an S-curve
// complex, and a second hairpin feeding a chicane back onto the straight.
import { TRACK_HALF, WORLD } from './config.js';

// Control points, clockwise, starting on the start/finish straight.
export const CONTROL_POINTS = [
  { x: 500, y: 1520 },
  { x: 1050, y: 1560 },
  { x: 1470, y: 1500 },
  { x: 1820, y: 1230 },
  { x: 1720, y: 900 },
  { x: 1900, y: 760 },
  { x: 2050, y: 520 },
  { x: 2350, y: 380 },
  { x: 2250, y: 180 },
  { x: 1750, y: 200 },
  { x: 1350, y: 300 },
  { x: 1050, y: 220 },
  { x: 750, y: 380 },
  { x: 520, y: 640 },
  { x: 430, y: 920 },
  { x: 660, y: 1060 },
  { x: 470, y: 1280 },
];

const SAMPLES_PER_SEGMENT = 48;

/** One Catmull-Rom point between p1 and p2, guided by p0 and p3. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/** Sample the closed spline into a dense centreline. */
function sampleCentreline() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let k = 0; k < SAMPLES_PER_SEGMENT; k += 1) {
      out.push(catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT));
    }
  }
  return out;
}

export const CENTRELINE = sampleCentreline();
export const POINT_COUNT = CENTRELINE.length;

// Cumulative arc length at each centreline point; LENGTH is the lap length.
export const ARC = new Float64Array(POINT_COUNT + 1);
export const LENGTH = (() => {
  let total = 0;
  for (let i = 0; i < POINT_COUNT; i += 1) {
    const a = CENTRELINE[i];
    const b = CENTRELINE[(i + 1) % POINT_COUNT];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    ARC[i + 1] = total;
  }
  return total;
})();

/** Wrap a distance into [0, LENGTH). */
export function wrapDistance(s) {
  let v = s % LENGTH;
  if (v < 0) v += LENGTH;
  return v;
}

/** Centreline point at arc distance s (interpolated). */
export function pointAt(s) {
  const d = wrapDistance(s);
  // Binary search the arc table for the segment holding d.
  let lo = 0;
  let hi = POINT_COUNT;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ARC[mid + 1] < d) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.min(lo, POINT_COUNT - 1);
  const a = CENTRELINE[i];
  const b = CENTRELINE[(i + 1) % POINT_COUNT];
  const seg = Math.max(ARC[i + 1] - ARC[i], 1e-6);
  const t = (d - ARC[i]) / seg;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, index: i };
}

/** Heading of the centreline at arc distance s, in radians. */
export function tangentAt(s) {
  const a = pointAt(s - 6);
  const b = pointAt(s + 6);
  return Math.atan2(b.y - a.y, b.x - a.x);
}

/** How sharply the track turns ahead: the heading change over the next span. */
export function turnAhead(s, span) {
  const a = tangentAt(s + 20);
  const b = tangentAt(s + span);
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff);
}

/**
 * Nearest centreline point to (x, y). `hint` is the index found last frame, so
 * the search only walks a window around it; a full sweep is the fallback when
 * the car has teleported (a reset) or the hint went stale.
 */
export function nearest(x, y, hint) {
  const WINDOW = 90;
  let bestIndex = hint | 0;
  let bestDist = Infinity;
  const scan = (from, to) => {
    for (let k = from; k <= to; k += 1) {
      const i = ((k % POINT_COUNT) + POINT_COUNT) % POINT_COUNT;
      const p = CENTRELINE[i];
      const dx = p.x - x;
      const dy = p.y - y;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        bestIndex = i;
      }
    }
  };
  if (Number.isFinite(hint)) scan(hint - WINDOW, hint + WINDOW);
  // Stale hint (a reset, or a car spun far off): sweep the whole loop.
  if (bestDist > (TRACK_HALF + 260) * (TRACK_HALF + 260)) {
    bestDist = Infinity;
    scan(0, POINT_COUNT - 1);
  }
  return { index: bestIndex, distance: Math.sqrt(bestDist), s: ARC[bestIndex] };
}

/** True when the car's centre has left the asphalt (plus a small margin). */
export function isOffTrack(x, y, hint) {
  return nearest(x, y, hint).distance > TRACK_HALF - 8;
}

/**
 * Grid slots for four cars: two rows just behind the start/finish line, so the
 * race begins with the whole field in one frame. Order is [pole, 2nd, 3rd, 4th];
 * the player starts 3rd.
 */
export function gridSlots() {
  const slots = [];
  const rows = [
    { s: LENGTH - 46, lateral: -38 },
    { s: LENGTH - 46, lateral: 38 },
    { s: LENGTH - 108, lateral: -38 },
    { s: LENGTH - 108, lateral: 38 },
  ];
  for (const row of rows) {
    const p = pointAt(row.s);
    const heading = tangentAt(row.s);
    const nx = -Math.sin(heading);
    const ny = Math.cos(heading);
    slots.push({ x: p.x + nx * row.lateral, y: p.y + ny * row.lateral, angle: heading });
  }
  return slots;
}

/** The start/finish line itself, for the renderer: centre, heading, width. */
export function startLine() {
  const p = pointAt(0);
  return { x: p.x, y: p.y, angle: tangentAt(0) };
}

/** World-space trees and runoff patches, kept clear of the asphalt. */
export function decorations(random) {
  const trees = [];
  const sand = [
    { x: 1900, y: 1330, rx: 190, ry: 120 },
    { x: 430, y: 780, rx: 150, ry: 110 },
    { x: 2430, y: 260, rx: 170, ry: 100 },
  ];
  let guard = 0;
  while (trees.length < 90 && guard < 3000) {
    guard += 1;
    const x = random.range(60, WORLD.width - 60);
    const y = random.range(60, WORLD.height - 60);
    if (nearest(x, y, 0).distance < TRACK_HALF + 70) continue;
    let inSand = false;
    for (const patch of sand) {
      const dx = (x - patch.x) / patch.rx;
      const dy = (y - patch.y) / patch.ry;
      if (dx * dx + dy * dy < 1) inSand = true;
    }
    if (inSand) continue;
    // Keep the trees out of the grandstands and off the painted corner
    // names, so the stands and signs read clean.
    let blocked = false;
    for (const stand of grandstands()) {
      if (x > stand.x - 24 && x < stand.x + stand.w + 24 && y > stand.y - 24 && y < stand.y + stand.h + 24) blocked = true;
    }
    for (const sign of cornerSigns()) {
      if (Math.abs(x - sign.x) < 150 && Math.abs(y - sign.y) < 40) blocked = true;
    }
    if (blocked) continue;
    trees.push({ x, y, r: random.range(14, 26), shade: random.range(0, 1) });
  }
  return { trees, sand, stands: grandstands(), tyres: tyreStacks(), signs: cornerSigns() };
}

/**
 * Grandstands along the main straight, on the outside of the track where the
 * crowd can see the start line: long low blocks, clear of the asphalt by a
 * wide margin so no stand ever touches the road.
 */
function grandstands() {
  return [
    { x: 640, y: 1710, w: 420, h: 64, rows: 3 },
    { x: 1120, y: 1720, w: 380, h: 64, rows: 3 },
    { x: 1560, y: 1670, w: 300, h: 56, rows: 2 },
  ];
}

/**
 * Tyre stacks guarding the outside of the two hairpins and the S-curve exit:
 * each stack is a point on the grass just past the kerb, where a car that
 * brakes too late would run wide.
 */
function tyreStacks() {
  // Arc distances at the two hairpins and the S-curve exit, found from the
  // control points: the bottom-left hairpin, the top-right hairpin and the
  // fast right-hander that feeds the back straight.
  const spots = [
    { s: LENGTH * 0.03, side: 1 },
    { s: LENGTH * 0.30, side: -1 },
    { s: LENGTH * 0.52, side: 1 },
    { s: LENGTH * 0.74, side: -1 },
  ];
  const stacks = [];
  for (const spot of spots) {
    const p = pointAt(spot.s);
    const heading = tangentAt(spot.s);
    const nx = -Math.sin(heading) * spot.side;
    const ny = Math.cos(heading) * spot.side;
    for (let k = -1; k <= 1; k += 1) {
      stacks.push({
        x: p.x + nx * (TRACK_HALF + 42) + Math.cos(heading) * k * 30,
        y: p.y + ny * (TRACK_HALF + 42) + Math.sin(heading) * k * 30,
        r: 13,
      });
    }
  }
  return stacks;
}

/**
 * Painted corner names on the grass, so the track has places with names, not
 * just bends: the hairpin, the S-curves and the straight the race starts on.
 */
function cornerSigns() {
  return [
    { x: 700, y: 1330, text: 'EMBER HAIRPIN' },
    { x: 1180, y: 560, text: 'THE S-CURVES' },
    { x: 1080, y: 1830, text: 'EMBER STRAIGHT' },
  ];
}
