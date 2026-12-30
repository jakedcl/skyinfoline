/**
 * Works out how much of one building can be seen from every place around it.
 *
 * The city becomes a grid of roof heights. Rays run outward from points up the target's walls, and each
 * ray keeps the upper hull of the roofs it has crossed. The steepest roof seen from any spot on the ray is
 * then the last point on that hull, so one pass answers every spot at once instead of tracing each one.
 */
import { clamp } from "./skyline-view";

export const EYE = 1.7;
export const NOT_PUBLIC = 255;
const DEG = 180 / Math.PI;
const METERS = 111_320;
const TAU = Math.PI * 2;
const COLUMNS = 34;
/** Meters to step aside when testing whether a view holds up. */
const STEP = 4;
/** Two spots closer than this, in meters, are the same spot. */
const APART = 20;

export type LngLat = { lng: number; lat: number };
/** A square of cells centered on the target. Column 0, row 0 is the northwest corner. */
export type Grid = { center: LngLat; radius: number; cell: number; size: number };
export type Shape = { rings: [number, number][][]; height: number; base: number };

export function makeGrid(center: LngLat, height: number, halfWidth = 0): Grid {
  const radius = clamp(height * 7, 350, 2600) + halfWidth;
  const cell = clamp(radius / 550, 1.5, 5);
  return { center, radius, cell, size: Math.ceil(radius * 2 / cell) };
}

export function toMeters(grid: Grid, lng: number, lat: number) {
  return { x: (lng - grid.center.lng) * METERS * Math.cos(grid.center.lat / DEG), y: (grid.center.lat - lat) * METERS };
}
export function toLngLat(grid: Grid, x: number, y: number): LngLat {
  return { lng: grid.center.lng + x / (METERS * Math.cos(grid.center.lat / DEG)), lat: grid.center.lat - y / METERS };
}
export function cellAt(grid: Grid, x: number, y: number) {
  const column = Math.floor((x + grid.radius) / grid.cell), row = Math.floor((y + grid.radius) / grid.cell);
  return column < 0 || row < 0 || column >= grid.size || row >= grid.size ? -1 : row * grid.size + column;
}
export function cellCenter(grid: Grid, index: number) {
  return { x: (index % grid.size + 0.5) * grid.cell - grid.radius, y: (Math.floor(index / grid.size) + 0.5) * grid.cell - grid.radius };
}

/** Calls `paint` for each cell whose center falls inside the polygon. Points are in meters from the center. */
export function fillPolygon(grid: Grid, rings: { x: number; y: number }[][], paint: (index: number) => void) {
  let top = Infinity, bottom = -Infinity;
  for (const ring of rings) for (const { y } of ring) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
  const first = Math.max(0, Math.floor((top + grid.radius) / grid.cell)), last = Math.min(grid.size - 1, Math.ceil((bottom + grid.radius) / grid.cell));
  const cuts: number[] = [];
  for (let row = first; row <= last; row++) {
    const y = (row + 0.5) * grid.cell - grid.radius;
    cuts.length = 0;
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i], b = ring[j];
        if (a.y > y !== b.y > y) cuts.push(a.x + (y - a.y) / (b.y - a.y) * (b.x - a.x));
      }
    }
    cuts.sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i += 2) {
      const from = Math.max(0, Math.ceil((cuts[i - 1] + grid.radius) / grid.cell - 0.5));
      const to = Math.min(grid.size - 1, Math.floor((cuts[i] + grid.radius) / grid.cell - 0.5));
      for (let column = from; column <= to; column++) paint(row * grid.size + column);
    }
  }
}

/** Raises the grid to each shape's roof. `always` marks at least one cell, so a thin spire isn't lost. */
export function raiseRoofs(grid: Grid, roofs: Float32Array, shapes: Shape[], always = false) {
  for (const { rings, height } of shapes) {
    const outline = rings.map((ring) => ring.map(([lng, lat]) => toMeters(grid, lng, lat)));
    let painted = false;
    fillPolygon(grid, outline, (index) => { painted = true; if (roofs[index] < height) roofs[index] = height; });
    if (painted || !always || !outline[0]?.length) continue;
    const ring = outline[0];
    const index = cellAt(grid, ring.reduce((sum, p) => sum + p.x, 0) / ring.length, ring.reduce((sum, p) => sum + p.y, 0) / ring.length);
    if (index >= 0 && roofs[index] < height) roofs[index] = height;
  }
}

export type Upright = { x: number; y: number; top: number; base: number };

/**
 * Points spread along the target's outer walls and setbacks, starting from its highest point. `foot` is above
 * ground for the few buildings where only an upper part is linked to the record.
 */
export function pickUprights(grid: Grid, own: Float32Array, deck?: Map<number, { base: number; top: number }>, foot = 0, count = COLUMNS): Upright[] {
  const edges: (Upright & { gap: number })[] = [];
  let tallest = -1;
  for (let index = 0; index < own.length; index++) {
    const top = own[index];
    if (!top) continue;
    if (own[index - 1] >= top && own[index + 1] >= top && own[index - grid.size] >= top && own[index + grid.size] >= top) continue;
    if (tallest < 0 || top > edges[tallest].top) tallest = edges.length;
    edges.push({ ...cellCenter(grid, index), top, base: Math.min(foot, top - 1), gap: Infinity });
  }
  for (const [index, { base, top }] of deck ?? []) {
    if (own[index]) continue;
    if (tallest < 0 || top > edges[tallest].top) tallest = edges.length;
    edges.push({ ...cellCenter(grid, index), top, base, gap: Infinity });
  }
  const picked: Upright[] = [];
  for (let next = tallest; next >= 0 && picked.length < count;) {
    const { x, y, top, base } = edges[next];
    picked.push({ x, y, top, base });
    let widest = 0;
    next = -1;
    edges.forEach((edge, index) => {
      // Height counts toward the spread, so towers above a wide base get their share.
      edge.gap = Math.min(edge.gap, Math.hypot(edge.x - x, edge.y - y, (edge.top - top) / 3));
      if (edge.gap > widest) { widest = edge.gap; next = index; }
    });
  }
  return picked;
}

/** The middle of the target's highest roof, near one point on its edge. A bridge has two towers of one height. */
export function highestPoint(grid: Grid, own: Float32Array, edge: Upright) {
  let x = 0, y = 0, count = 0;
  for (let index = 0; index < own.length; index++) {
    if (own[index] < edge.top) continue;
    const at = cellCenter(grid, index);
    if (Math.hypot(at.x - edge.x, at.y - edge.y) < 60) { x += at.x; y += at.y; count++; }
  }
  return count ? { x: x / count, y: y / count } : { x: edge.x, y: edge.y };
}

export type Sight = {
  /** Percent of the target in view, or NOT_PUBLIC. */
  seen: Uint8Array;
  /** Angle up to its highest part, in half degrees. */
  rise: Uint8Array;
  /** Sightlines checked. */
  lines: number;
};

/**
 * For each cell in `ground`, the share of the target in view, compared with the same view if nothing else
 * were built. A tower's own base hiding its far side doesn't count against a spot.
 */
export function traceSightlines(grid: Grid, roofs: Float32Array, own: Float32Array, ground: Uint8Array, uprights: Upright[], progress?: (done: number) => void): Sight {
  const { size, cell, radius } = grid;
  const got = new Float32Array(size * size), could = new Float32Array(size * size), slope = new Float32Array(size * size);
  const steps = Math.ceil(radius * 2 / cell) + 2;
  // Two hulls: every roof on the ray, and only the target's own.
  const allAt = new Float32Array(steps), allUp = new Float32Array(steps), ownAt = new Float32Array(steps), ownUp = new Float32Array(steps);
  let lines = 0;

  uprights.forEach(({ x: startX, y: startY, top, base }, order) => {
    const length = top - base;
    // A thin bridge deck still matters as much as a small tower part.
    const weight = Math.max(1, 12 / length);
    // Enough rays that they still touch at the far side of the grid. Too few would skip places unevenly.
    const rays = Math.ceil(TAU * (radius + Math.hypot(startX, startY)) * 1.1 / cell);
    for (let ray = 0; ray < rays; ray++) {
      const angle = (ray + 0.5) / rays * TAU;
      const dx = Math.cos(angle) * cell, dy = Math.sin(angle) * cell;
      let x = (startX + radius) / cell, y = (startY + radius) / cell;
      const stepX = dx / cell, stepY = dy / cell;
      let all = 0, mine = 0;
      for (let step = 1; step < steps; step++) {
        x += stepX; y += stepY;
        if (x < 0 || y < 0 || x >= size || y >= size) break;
        const index = (y | 0) * size + (x | 0);
        const distance = step * cell;
        const roof = roofs[index];
        if (roof > EYE) {
          const up = roof - EYE;
          // Drop roofs that sit below the line from an older roof to this one.
          while (all > 1 && (allUp[all - 1] - allUp[all - 2]) * (distance - allAt[all - 1]) <= (up - allUp[all - 1]) * (allAt[all - 1] - allAt[all - 2])) all--;
          allAt[all] = distance; allUp[all++] = up;
          const ownRoof = own[index] - EYE;
          if (ownRoof > 0) {
            while (mine > 1 && (ownUp[mine - 1] - ownUp[mine - 2]) * (distance - ownAt[mine - 1]) <= (ownRoof - ownUp[mine - 1]) * (ownAt[mine - 1] - ownAt[mine - 2])) mine--;
            ownAt[mine] = distance; ownUp[mine++] = ownRoof;
          }
          continue;
        }
        if (!ground[index]) continue;
        lines++;
        while (all > 1 && allUp[all - 1] * (distance - allAt[all - 2]) <= allUp[all - 2] * (distance - allAt[all - 1])) all--;
        while (mine > 1 && ownUp[mine - 1] * (distance - ownAt[mine - 2]) <= ownUp[mine - 2] * (distance - ownAt[mine - 1])) mine--;
        const free = mine ? Math.max(base, EYE + ownUp[mine - 1] / (distance - ownAt[mine - 1]) * distance) : base;
        if (free >= top) continue;
        could[index] += (top - free) * weight;
        const hidden = all ? Math.max(base, EYE + allUp[all - 1] / (distance - allAt[all - 1]) * distance) : base;
        if (hidden < top) got[index] += (top - hidden) * weight;
        const rise = (top - EYE) / distance;
        if (rise > slope[index]) slope[index] = rise;
      }
    }
    progress?.((order + 1) / uprights.length);
  });

  const seen = new Uint8Array(size * size).fill(NOT_PUBLIC), rise = new Uint8Array(size * size);
  for (let index = 0; index < seen.length; index++) {
    if (!ground[index] || !could[index]) continue;
    seen[index] = Math.round(Math.min(1, got[index] / could[index]) * 100);
    rise[index] = Math.round(Math.atan(slope[index]) * DEG * 2);
  }
  return { seen, rise, lines };
}

export const LOOKS = [
  { key: "whole", name: "Whole building", hint: "Far enough back to take it all in" },
  { key: "close", name: "Up close", hint: "Near the foot, looking up" },
  { key: "far", name: "From afar", hint: "Standing out over the city" },
] as const;
export type Look = (typeof LOOKS)[number]["key"];

/**
 * How well a distance suits each kind of view, from 0 to 1. The 27 and 45 degree marks are Hermann Maertens's:
 * at 27 a building reads as a whole, and past 45 only its details do.
 */
export function framing(look: Look, degrees: number) {
  const slope = Math.tan(Math.min(degrees, 88) / DEG);
  if (look === "whole") return Math.exp(-((Math.log(slope / Math.tan(27 / DEG)) / 0.8) ** 2) / 2);
  if (look === "close") return clamp((degrees - 25) / 25, 0, 1) * clamp((80 - degrees) / 15, 0, 1);
  return clamp((24 - degrees) / 12, 0, 1);
}

/** Every angle's framing, looked up once per cell. */
function framingTable(look: Look) { return Float32Array.from({ length: 256 }, (_, half) => half ? framing(look, half / 2) : 0); }

export function scoreGrid(sight: Pick<Sight, "seen" | "rise">, look: Look) {
  const table = framingTable(look);
  const scores = new Float32Array(sight.seen.length);
  for (let index = 0; index < scores.length; index++) {
    if (sight.seen[index] !== NOT_PUBLIC) scores[index] = sight.seen[index] / 100 * table[sight.rise[index]];
  }
  return scores;
}

/** `ground` is 1 on a roadway and 2 where you can stand: sidewalks, plazas, paths and parks. */
export const STANDING = 2;
export type Sighting = {
  /** Percent of the target in view, compared with the same view if nothing else were built. */
  seen: number;
  /** Degrees up to the highest part in view, or to its top if none is. */
  rise: number;
};
export type Place = Sighting & { x: number; y: number; index: number; score: number };
export const ROSE_SLICES = 36;
/** The best place to stand in each compass direction, starting at north, or null where nothing is in view. */
export type Best = { spots: Place[]; slices: (Place | null)[] };

/** The most promising places on the grid: the best one at each distance in each direction. */
function contenders(grid: Grid, scores: Float32Array, ground: Uint8Array) {
  const { size } = grid, block = Math.max(4, Math.round(20 / grid.cell));
  const found = Array.from({ length: ROSE_SLICES }, () => new Map<number, { index: number; score: number }>());
  for (let top = 1; top < size - 1; top += block) for (let left = 1; left < size - 1; left += block) {
    let best = 0, at = -1;
    for (let row = top; row < Math.min(top + block, size - 1); row++) for (let column = left; column < Math.min(left + block, size - 1); column++) {
      const index = row * size + column;
      if (ground[index] !== STANDING || scores[index] <= best) continue;
      // Average with the neighbors, so one lucky gap between two buildings doesn't win.
      let sum = 0, open = 0;
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
        const other = index + y * size + x;
        if (ground[other]) { sum += scores[other]; open++; }
      }
      const score = open < 3 ? 0 : sum / open;
      if (score > best) { best = score; at = index; }
    }
    if (at < 0) continue;
    const { x, y } = cellCenter(grid, at);
    const slice = found[Math.round((Math.atan2(x, -y) * DEG + 360) / (360 / ROSE_SLICES)) % ROSE_SLICES];
    const ring = Math.round(Math.log(Math.hypot(x, y)) / Math.log(1.4));
    if (best > (slice.get(ring)?.score ?? 0)) slice.set(ring, { index: at, score: best });
  }
  return found.map((rings) => [...rings.values()].sort((a, b) => b.score - a.score).slice(0, 3));
}

/**
 * The best places to stand. The grid only suggests them: `check` measures each one properly, and a spot has to
 * hold up a few steps to every side too, since nobody stands on an exact point.
 */
export function bestPlaces(grid: Grid, scores: Float32Array, ground: Uint8Array, look: Look, check: (x: number, y: number) => Sighting, count = 5): Best {
  const measure = (x: number, y: number) => { const sighting = check(x, y); return { ...sighting, score: sighting.seen / 100 * framing(look, sighting.rise) }; };
  const checked = contenders(grid, scores, ground).map((slice) => slice.map(({ index }): Place => {
    const at = cellCenter(grid, index);
    return { ...at, index, ...measure(at.x, at.y) };
  }).sort((a, b) => b.score - a.score));
  const slices = checked.map(([best]) => best?.score > 0 ? best : null);

  const queue = checked.flat().map((place) => ({ place, steady: false, score: place.score }));
  const spots: Place[] = [];
  while (spots.length < count) {
    queue.sort((a, b) => b.score - a.score);
    const next = queue.shift();
    if (!next || next.score < 0.15) break;
    const { x, y } = next.place, distance = Math.hypot(x, y);
    const repeat = spots.some((spot) => {
      if (Math.hypot(spot.x - x, spot.y - y) < APART) return true;
      const other = Math.hypot(spot.x, spot.y);
      const turn = Math.acos(clamp((spot.x * x + spot.y * y) / (other * distance), -1, 1)) * DEG;
      return turn < 32 && Math.max(other, distance) / Math.min(other, distance) < 1.9;
    });
    if (repeat) continue;
    if (next.steady) { spots.push(next.place); continue; }
    const around = [[STEP, 0], [-STEP, 0], [0, STEP], [0, -STEP]].flatMap(([dx, dy]) => ground[cellAt(grid, x + dx, y + dy)] ? [measure(x + dx, y + dy).score] : []);
    queue.push({ ...next, steady: true, score: around.reduce((sum, score) => sum + score, next.score) / (around.length + 1) });
  }
  return { spots, slices };
}

/** The nearest public place to a point, or -1 when there is none within `reach` meters. */
export function nearestGround(grid: Grid, seen: Uint8Array, x: number, y: number, reach = 60) {
  const span = Math.ceil(reach / grid.cell);
  let best = -1, closest = reach;
  for (let row = -span; row <= span; row++) for (let column = -span; column <= span; column++) {
    const index = cellAt(grid, x + column * grid.cell, y + row * grid.cell);
    if (index < 0 || seen[index] === NOT_PUBLIC) continue;
    const at = cellCenter(grid, index), away = Math.hypot(at.x - x, at.y - y);
    if (away < closest) { closest = away; best = index; }
  }
  return best;
}
