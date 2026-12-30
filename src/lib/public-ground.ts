/** Where people can stand, and what those places are called, from the OpenFreeMap basemap tiles. */
import type { VectorTile, VectorTileFeature } from "@mapbox/vector-tile";
import { cityLimits } from "./city-limits";
import { cellAt, cellCenter, fillPolygon, STANDING, toMeters, type Grid } from "./sightlines";
import { compassName } from "./skyline-view";

type Point = { x: number; y: number };
export type Street = { name: string; path: boolean; line: Point[] };
export type Ground = {
  /** 0 not public, 1 roadway, 2 somewhere to stand. */
  cells: Uint8Array;
  /** Index into `parks` plus one, or 0. */
  parkAt: Uint16Array;
  parks: (string | null)[];
  streets: Street[];
};
export type BasemapTile = { x: number; y: number; tile: VectorTile };
export const GROUND_ZOOM = 14;
const SIZE = 2 ** GROUND_ZOOM;

/** Half the roadway, and the center of the street to the building line, in meters. Typical, not surveyed. */
const STREETS: Record<string, [road: number, edge: number]> = {
  primary: [8, 15], secondary: [8, 15], tertiary: [6, 12], minor: [4.5, 9.5],
};
const PATHS = new Set(["footway", "pedestrian", "path", "cycleway", "steps"]);
/** Parks on the map that the public can't walk into. */
const LOCKED_PARKS = new Set(["Gramercy Park"]);
/** Islands closed to the public: Rikers, North and South Brother, and Hart. A circle around each, in meters. */
const LOCKED_ISLANDS = [
  { lng: -73.8825, lat: 40.7915, reach: 800 }, { lng: -73.8985, lat: 40.7985, reach: 450 }, { lng: -73.77, lat: 40.852, reach: 800 },
];
/** Names of roads and walks that run over or under a place, not through it. */
const ELEVATED = /tunnel|bridge$|bridge (promenade|bicycle path)/i;

function lines(feature: VectorTileFeature, grid: Grid, tile: BasemapTile): Point[][] {
  return feature.loadGeometry().map((part) => part.map((point) => {
    const lng = (tile.x + point.x / feature.extent) / SIZE * 360 - 180;
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (tile.y + point.y / feature.extent) / SIZE))) * 180 / Math.PI;
    return toMeters(grid, lng, lat);
  }));
}

function distanceToSegment(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

function brush(grid: Grid, line: Point[], width: number, paint: (index: number, distance: number) => void) {
  for (let i = 1; i < line.length; i++) {
    const from = line[i - 1], to = line[i];
    // Short pieces, so a long diagonal street doesn't search the whole box around it.
    const pieces = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (width * 3)));
    for (let piece = 0; piece < pieces; piece++) {
      const at = (t: number) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
      const a = at(piece / pieces), b = at((piece + 1) / pieces);
      if (Math.max(Math.abs(a.x), Math.abs(a.y)) > grid.radius + width * 4) continue;
      for (let y = Math.min(a.y, b.y) - width; y <= Math.max(a.y, b.y) + width + grid.cell; y += grid.cell) {
        for (let x = Math.min(a.x, b.x) - width; x <= Math.max(a.x, b.x) + width + grid.cell; x += grid.cell) {
          const index = cellAt(grid, x, y);
          if (index < 0) continue;
          const distance = distanceToSegment(cellCenter(grid, index), a, b);
          if (distance <= width) paint(index, distance);
        }
      }
    }
  }
}

function features(tiles: BasemapTile[], name: string, visit: (feature: VectorTileFeature, tile: BasemapTile) => void) {
  for (const tile of tiles) {
    const layer = tile.tile.layers[name];
    for (let index = 0; index < (layer?.length ?? 0); index++) visit(layer.feature(index), tile);
  }
}

/** `anywhere` also allows places past the city line, where there are streets but no buildings to check. */
export function publicGround(grid: Grid, roofs: Float32Array, tiles: BasemapTile[], anywhere = false): Ground {
  const cells = new Uint8Array(grid.size * grid.size), parkAt = new Uint16Array(cells.length);
  const roadway = new Uint8Array(cells.length);
  const parks: (string | null)[] = [], streets: Street[] = [];
  const stand = (index: number) => { cells[index] = STANDING; };

  features(tiles, "landcover", (feature, tile) => {
    if (feature.properties.subclass !== "park" && feature.properties.subclass !== "recreation_ground") return;
    parks.push(null);
    fillPolygon(grid, lines(feature, grid, tile), (index) => { cells[index] = STANDING; parkAt[index] = parks.length; });
  });
  features(tiles, "water", (feature, tile) => {
    if (feature.type === 3) fillPolygon(grid, lines(feature, grid, tile), (index) => { cells[index] = 0; });
  });
  features(tiles, "transportation", (feature, tile) => {
    const { class: kind, subclass, access, brunnel, ramp } = feature.properties;
    // Eye level on a bridge or in a tunnel isn't street level.
    if (access === "no" || brunnel || ramp) return;
    if (kind === "path" && PATHS.has(String(subclass))) {
      const shape = lines(feature, grid, tile);
      if (feature.type === 3) fillPolygon(grid, shape, stand);
      else for (const line of shape) brush(grid, line, Math.max(3, grid.cell * 0.75), stand);
    } else if (feature.type === 2 && STREETS[String(kind)]) {
      const [road, edge] = STREETS[String(kind)];
      for (const line of lines(feature, grid, tile)) brush(grid, line, edge, (index, distance) => {
        if (distance < road) roadway[index] = 1;
        cells[index] = STANDING;
      });
    }
  });

  // Buildings outside New York City aren't in our tiles, so every view from there would look clear.
  const inCity = new Uint8Array(cells.length);
  if (anywhere) inCity.fill(1);
  else fillPolygon(grid, [cityLimits.map(([lng, lat]) => toMeters(grid, lng, lat))], (index) => { inCity[index] = 1; });
  const islands = LOCKED_ISLANDS.map(({ lng, lat, reach }) => ({ ...toMeters(grid, lng, lat), reach }));
  for (let index = 0; index < cells.length; index++) {
    if (!cells[index]) continue;
    const { x, y } = cellCenter(grid, index);
    if (roofs[index] || !inCity[index] || Math.hypot(x, y) > grid.radius || islands.some((island) => Math.hypot(x - island.x, y - island.y) < island.reach)) cells[index] = 0;
    else if (roadway[index]) cells[index] = 1;
  }

  features(tiles, "poi", (feature, tile) => {
    const { class: kind, subclass, name } = feature.properties;
    if (kind !== "park" || subclass !== "park" || typeof name !== "string") return;
    const { x, y } = lines(feature, grid, tile)[0][0];
    const park = parkAt[Math.max(0, cellAt(grid, x, y))];
    if (park) parks[park - 1] ??= name;
  });
  const locked = new Set(parks.flatMap((name, index) => name && LOCKED_PARKS.has(name) ? [index + 1] : []));
  if (locked.size) for (let index = 0; index < cells.length; index++) if (locked.has(parkAt[index])) cells[index] = 0;
  features(tiles, "transportation_name", (feature, tile) => {
    const { class: kind, name } = feature.properties;
    if (typeof name !== "string" || ELEVATED.test(name) || (kind !== "path" && kind !== "trunk" && !STREETS[String(kind)])) return;
    for (const line of lines(feature, grid, tile)) streets.push({ name, path: kind === "path", line });
  });
  return { cells, parkAt, parks, streets };
}

/** "Bryant Park", "5th Avenue at West 34th Street" or "Center Boulevard, near 48th Avenue". */
export function placeName(grid: Grid, ground: Pick<Ground, "parkAt" | "parks" | "streets">, index: number) {
  const here = cellCenter(grid, index);
  const nearest = new Map<string, { name: string; away: number; angle: number }>();
  for (const { name, path, line } of ground.streets) for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    // Prefer the street to a path beside it.
    const away = distanceToSegment(here, a, b) + (path ? 12 : 0);
    // The map sometimes has one street twice, as "Broadway" and "broadway".
    const key = name.toLowerCase();
    if (away < (nearest.get(key)?.away ?? 220)) nearest.set(key, { name, away, angle: Math.atan2(b.y - a.y, b.x - a.x) });
  }
  const sorted = [...nearest.values()].sort((a, b) => a.away - b.away);
  const first = sorted[0];
  // A cross street says where along the block this is. The next street over doesn't.
  const cross = sorted.find((street) => Math.abs(Math.sin(street.angle - first.angle)) > 0.5);
  const park = ground.parkAt[index] ? ground.parks[ground.parkAt[index] - 1] : null;
  if (park) return first ? `${park}, near ${first.name}` : park;
  if (!first) return "Unnamed public place";
  if (first.away > 45) return `Near ${first.name}`;
  if (!cross) return first.name;
  return cross.away < 32 ? `${first.name} at ${cross.name}` : `${first.name}, near ${cross.name}`;
}

/** Names for a list of places. Two with the same name also say which side of the building they're on. */
export function placeNames(grid: Grid, ground: Pick<Ground, "parkAt" | "parks" | "streets">, indexes: number[]) {
  const names = indexes.map((index) => placeName(grid, ground, index));
  return names.map((name, order) => {
    if (names.indexOf(name) === names.lastIndexOf(name)) return name;
    const { x, y } = cellCenter(grid, indexes[order]);
    return `${name} (${compassName(Math.atan2(x, -y) * 180 / Math.PI)} side)`;
  });
}
