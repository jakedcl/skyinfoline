/**
 * Checks what one place can see of the target against the real building outlines, with no grid.
 *
 * The grid in `sightlines.ts` is fast enough to judge a whole neighborhood, but it rounds every wall to a cell.
 * Any single place the page names or puts a number on is checked here instead.
 */
import { EYE, toMeters, type Grid, type Shape, type Sighting } from "./sightlines";

export type Walls = {
  /** `x1, y1, x2, y2, top, base` for each wall, in meters from the grid's center. The target's own come first. */
  sides: Float32Array;
  own: number;
  decks: number;
  /** `x, y, reach, first wall, last wall` for each other building, so most can be skipped at a glance. */
  blocks: Float32Array;
};
const PARTS = 6, BLOCK = 5;
/** Slivers the target is cut into, side to side, as seen from the place being checked. */
const SLIVERS = 160;
const DEG = 180 / Math.PI;

/** `decks` are the parts of the target you can see under, such as a bridge's roadway. */
export function listWalls(grid: Grid, decks: Shape[], own: Shape[], others: Shape[]): Walls {
  const count = (shapes: Shape[]) => shapes.reduce((sum, { rings }) => sum + rings.reduce((corners, ring) => corners + ring.length, 0), 0);
  const deckCount = count(decks), ownCount = deckCount + count(own);
  const sides = new Float32Array((ownCount + count(others)) * PARTS);
  const blocks = new Float32Array(others.length * BLOCK);
  let at = 0;
  [...decks, ...own, ...others].forEach(({ rings, height, base }, order) => {
    const first = at / PARTS;
    let west = Infinity, east = -Infinity, north = Infinity, south = -Infinity;
    for (const ring of rings) {
      let last = toMeters(grid, ...ring[ring.length - 1]);
      for (const [lng, lat] of ring) {
        const next = toMeters(grid, lng, lat);
        sides[at++] = last.x; sides[at++] = last.y; sides[at++] = next.x; sides[at++] = next.y; sides[at++] = height; sides[at++] = base;
        west = Math.min(west, next.x); east = Math.max(east, next.x); north = Math.min(north, next.y); south = Math.max(south, next.y);
        last = next;
      }
    }
    if (order >= decks.length + own.length) blocks.set(
      [(west + east) / 2, (north + south) / 2, Math.hypot(east - west, south - north) / 2, first, at / PARTS], (order - decks.length - own.length) * BLOCK);
  });
  return { sides, own: ownCount, decks: deckCount, blocks };
}

export function checkSight({ sides, own, decks, blocks }: Walls, x: number, y: number): Sighting {
  // Face the middle of the target, then measure every direction from there.
  let aimX = 0, aimY = 0;
  for (let at = 0; at < own * PARTS; at += PARTS) {
    const dx = sides[at] - x, dy = sides[at + 1] - y, length = Math.hypot(dx, dy) || 1;
    aimX += dx / length; aimY += dy / length;
  }
  const aim = Math.hypot(aimX, aimY) || 1, forwardX = aimX / aim, forwardY = aimY / aim;
  const turn = (dx: number, dy: number) => Math.atan2(forwardX * dy - forwardY * dx, forwardX * dx + forwardY * dy);
  let left = Infinity, right = -Infinity, farthest = 0;
  for (let at = 0; at < own * PARTS; at += PARTS) {
    const dx = sides[at] - x, dy = sides[at + 1] - y, angle = turn(dx, dy);
    left = Math.min(left, angle); right = Math.max(right, angle); farthest = Math.max(farthest, dx * dx + dy * dy);
  }
  const width = (right - left) / SLIVERS;
  if (!(width > 0)) return { seen: 0, rise: 0 };
  const sines = Float64Array.from({ length: SLIVERS }, (_, sliver) => Math.sin(left + (sliver + 0.5) * width));
  const cosines = Float64Array.from({ length: SLIVERS }, (_, sliver) => Math.cos(left + (sliver + 0.5) * width));
  const wide = Math.max(-left, right) > 1.4, reach = Math.sqrt(farthest);

  /** Calls `hit` with the distance to a wall in every sliver it crosses. */
  const cross = (at: number, hit: (sliver: number, distance: number) => void) => {
    const ax = sides[at] - x, ay = sides[at + 1] - y, bx = sides[at + 2] - x, by = sides[at + 3] - y;
    const aheadA = forwardX * ax + forwardY * ay, asideA = forwardX * ay - forwardY * ax;
    const aheadB = forwardX * bx + forwardY * by, asideB = forwardX * by - forwardY * bx;
    const from = Math.atan2(asideA, aheadA);
    let span = Math.atan2(asideB, aheadB) - from;
    if (span > Math.PI) span -= 2 * Math.PI; else if (span < -Math.PI) span += 2 * Math.PI;
    const start = span < 0 ? from + span : from, normal = aheadA * asideB - asideA * aheadB;
    // A wall behind the viewer can wrap past the half turn, so try it both ways round.
    for (let lap = -1; lap <= 1; lap++) {
      const low = Math.max(0, Math.ceil((start + lap * 2 * Math.PI - left) / width - 0.5));
      const high = Math.min(SLIVERS - 1, Math.floor((start + Math.abs(span) + lap * 2 * Math.PI - left) / width - 0.5));
      for (let sliver = low; sliver <= high; sliver++) {
        const distance = normal / (cosines[sliver] * (asideB - asideA) - sines[sliver] * (aheadB - aheadA));
        if (distance > 0.01) hit(sliver, distance);
      }
    }
  };

  type Part = { distance: number; top: number; base: number; deck: boolean; blocked: number };
  const parts = Array.from({ length: SLIVERS }, (): Part[] => []);
  for (let wall = 0; wall < own; wall++) {
    const at = wall * PARTS;
    cross(at, (sliver, distance) => {
      parts[sliver].push({ distance, top: (sides[at + 4] - EYE) / distance, base: Math.max(0, (sides[at + 5] - EYE) / distance), deck: wall < decks, blocked: 0 });
    });
  }
  for (const sliver of parts) sliver.sort((a, b) => a.distance - b.distance);
  const ends = parts.map((sliver) => sliver.at(-1)?.distance ?? 0);
  /** Whether a building stands in front of any part of the target. Rounded outward, so it never drops one that does. */
  const inFront = (ahead: number, aside: number, size: number) => {
    const distance = Math.hypot(ahead, aside);
    if (distance <= size + 1) return true;
    const middle = Math.atan2(aside, ahead), half = Math.asin(size / distance);
    for (let lap = -1; lap <= 1; lap++) {
      const from = middle + lap * 2 * Math.PI - left;
      const high = Math.min(SLIVERS - 1, Math.ceil((from + half) / width));
      for (let sliver = Math.max(0, Math.floor((from - half) / width) - 1); sliver <= high; sliver++) if (ends[sliver] > distance - size - 1) return true;
    }
    return false;
  };
  // Each roof counts against the parts of the target that stand behind it.
  const leftX = Math.sin(left), leftY = Math.cos(left), rightX = Math.sin(right), rightY = Math.cos(right);
  for (let block = 0; block < blocks.length; block += BLOCK) {
    const dx = blocks[block] - x, dy = blocks[block + 1] - y, size = blocks[block + 2];
    const ahead = forwardX * dx + forwardY * dy, aside = forwardX * dy - forwardY * dx;
    if (ahead > reach + size || Math.abs(aside) > reach + size) continue;
    // Off to one side of everything the target covers, or behind the viewer.
    if (!wide && (ahead < -size || aside * leftY - ahead * leftX < -size || aside * rightY - ahead * rightX > size)) continue;
    if (!inFront(ahead, aside, size)) continue;
    for (let wall = blocks[block + 3]; wall < blocks[block + 4]; wall++) {
      const up = sides[wall * PARTS + 4] - EYE;
      if (up <= 0) break;
      cross(wall * PARTS, (sliver, distance) => {
        const part = parts[sliver].find((part) => part.distance > distance);
        if (part) part.blocked = Math.max(part.blocked, up / distance);
      });
    }
  }

  let got = 0, could = 0, highest = 0, top = 0;
  for (const sliver of parts) {
    let all = 0, mine = 0;
    for (const part of sliver) {
      all = Math.max(all, part.blocked);
      const free = part.top - Math.max(mine, part.base), clear = part.top - Math.max(all, part.base);
      if (free > 0) could += free;
      if (clear > 0) { got += clear; highest = Math.max(highest, part.top); }
      top = Math.max(top, part.top);
      if (part.deck) continue;
      all = Math.max(all, part.top); mine = Math.max(mine, part.top);
    }
  }
  return { seen: could ? Math.round(Math.min(1, got / could) * 100) : 0, rise: Math.atan(highest || top) * DEG };
}
