/**
 * The zoomed-out home map: a toy city. Each patch of ground is held by its tallest or best-known building,
 * drawn far too big from its real outline. Zooming in makes room for its neighbors, until the real city takes over.
 */
import type { Feature, FeatureCollection, Polygon } from "geojson";
import type { ExpressionSpecification } from "maplibre-gl";
import type { AtlasPoint } from "./atlas";
import { TIME_END } from "./play-time";

/** Center longitude and latitude, then each part as [top, base, x, y, x, y, …] in meters from the center. */
export type ToyShape = [number, number, ...number[][]];
/** Keyed by `toyKey`. Written by scripts/toy-shapes.mts. */
export type ToyShapes = Record<string, ToyShape>;
export const TOY_SHAPES_URL = "/toy-shapes.json";
/** Enough of a catalog id to tell buildings apart, at a fifth of the size. */
export const toyKey = (id: string) => id.slice(4, 12);

/** The real 3D tiles start here. */
export const REAL_ZOOM = 13;
/** Each step of zoom has its own set of toys. */
export const TOY_STEP = 0.5;
export const TOY_ZOOMS = Array.from({ length: 8 }, (_, step) => 9 + step * TOY_STEP);

/** Screen distance between neighboring toys, halfway through a step. */
const ROOM_PX = 34;
/** Being well known counts like extra height when buildings compete for a patch: this many meters per point of fame. */
const FAME_METERS = 40;
/** Head start for a building that stood in the step before, so landmarks rarely vanish while zooming in. */
const STAYING = 150;
const FEET = 0.3048;
const NEVER = 99_999;

/** How many times taller than life buildings stand at each zoom, and the meters added so houses show too. */
const STRETCH = [[9, 18], [10, 13], [11, 8.4], [12, 4.6], [13, 2.1], [14, 1.35], [15, 1]];
const LIFT = [[9, 900], [10, 500], [11, 240], [12, 90], [13, 0]];

function at(stops: number[][], zoom: number) {
  const next = stops.findIndex(([stop]) => stop > zoom);
  if (next === 0) return stops[0][1];
  if (next < 0) return stops[stops.length - 1][1];
  const [[z0, a], [z1, b]] = [stops[next - 1], stops[next]];
  return a + (b - a) * (zoom - z0) / (z1 - z0);
}

/** Height a roof is drawn at, in meters. */
export const drawnHeight = (meters: number, zoom: number) => at(LIFT, zoom) + meters * at(STRETCH, zoom);

/** `drawnHeight` for a paint property. Nothing is drawn where `shown` is false but the `flat` slab. */
export function stretched(meters: ExpressionSpecification, shown: ExpressionSpecification, flat: number, lifted: ExpressionSpecification | boolean = false): ExpressionSpecification {
  const stops = STRETCH.flatMap(([zoom, times]) => {
    const tall: ExpressionSpecification = ["*", meters, times];
    const height = lifted === false ? tall : ["+", tall, lifted === true ? at(LIFT, zoom) : ["case", lifted, at(LIFT, zoom), 0]];
    return [zoom, ["case", shown, height, flat]];
  });
  return ["interpolate", ["linear"], ["zoom"], ...stops] as unknown as ExpressionSpecification;
}

export type Toy = { point: AtlasPoint; step: number; now: boolean; from: number; until: number };

export function toyHeight(point: AtlasPoint, shapes: ToyShapes) {
  const shape = shapes[toyKey(point.id)];
  return Math.max(point.roofFt * FEET, ...(shape ? shape.slice(2) as number[][] : []).map(([top]) => top));
}

/**
 * Who stands at each zoom step. In past years a patch goes to whatever led it then, so a tower
 * replaces the smaller one before it as the years play.
 */
export function chooseToys(points: AtlasPoint[], shapes: ToyShapes, yearOf: (point: AtlasPoint) => number | null): Toy[] {
  const ranked = points.map((point) => ({
    point, year: yearOf(point) ?? NEVER, x: point.lng * 84_300, y: point.lat * 111_000, now: false,
    // Projects, and buildings that may be gone, only get ground nobody else wants.
    rank: toyHeight(point, shapes) + point.fame * FAME_METERS - (point.statusGroup === "standing" ? 0 : 1e6),
  }));
  type Ranked = (typeof ranked)[number];
  const claim = ({ rank, now }: Ranked) => rank + (now ? STAYING : 0);
  const toys: Toy[] = [];

  TOY_ZOOMS.forEach((zoom, step) => {
    const room = toyRoom(zoom);
    const grid = new Map<number, { x: number; y: number; now: boolean; from: number }[]>();
    const cell = (column: number, row: number) => column * 100_000 + row;
    ranked.sort((a, b) => claim(b) - claim(a) || (a.point.id < b.point.id ? -1 : 1));
    for (const building of ranked) {
      const { point, year, x, y } = building;
      const column = Math.floor(x / room), row = Math.floor(y / room);
      let now = true, until = NEVER;
      search: for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const other of grid.get(cell(column + dx, row + dy)) ?? []) {
          if (Math.hypot(other.x - x, other.y - y) >= room) continue;
          if (other.now) now = false;
          until = Math.min(until, other.from);
          if (!now && year >= until) break search;
        }
      }
      building.now = now;
      if (!now && year >= until) continue;
      toys.push({ point, step, now, from: year, until });
      const key = cell(column, row), spot = { x, y, now, from: year }, held = grid.get(key);
      if (held) held.push(spot); else grid.set(key, [spot]);
    }
  });
  return toys;
}

/** Meters each toy keeps to itself at one zoom step. */
const toyRoom = (zoom: number) => ROOM_PX * 59_340 / 2 ** (zoom + TOY_STEP / 2);

const SQUARE = [-10, -10, 10, -10, 10, 10, -10, 10];

export function toyCollection(toys: Toy[], shapes: ToyShapes, noYear: number): FeatureCollection<Polygon> {
  const features: Feature<Polygon>[] = [];
  for (const { point, step, now, from, until } of toys) {
    const flat = point.statusGroup !== "standing";
    const height = flat ? 0 : toyHeight(point, shapes);
    const [lng, lat, ...real] = shapes[toyKey(point.id)] ?? [point.lng, point.lat, [height, 0, ...SQUARE]];
    const parts = flat ? [[0, 0, ...SQUARE]] : real as number[][];
    let reach = 1;
    for (const part of parts) for (let i = 2; i < part.length; i++) reach = Math.max(reach, Math.abs(part[i]));
    // Towers fill their patch, and houses leave some of it empty.
    const width = toyRoom(TOY_ZOOMS[step]) * Math.min(0.88, 0.42 + 0.46 * Math.sqrt(height / 220));
    const scale = width / 2 / reach, east = scale / (111_320 * Math.cos(lat * Math.PI / 180)), north = scale / 111_320;
    for (const [top, base, ...ring] of parts) {
      const corners: [number, number][] = [];
      for (let i = 0; i < ring.length; i += 2) corners.push([lng + ring[i] * east, lat + ring[i + 1] * north]);
      corners.push(corners[0]);
      features.push({
        type: "Feature",
        geometry: { type: "Polygon", coordinates: [corners] },
        properties: { id: point.id, step, now, from, until, y: from === NEVER ? noYear : from, h: top, mh: base },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

export function toyFilter(step: number, year: ExpressionSpecification): ExpressionSpecification {
  return ["all", ["==", ["get", "step"], step], ["case",
    [">=", year, TIME_END], ["get", "now"],
    ["all", ["<=", ["get", "from"], year], ["<", year, ["get", "until"]]],
  ]] as unknown as ExpressionSpecification;
}

/** Which set of toys belongs to a zoom, or null where the real city stands. */
export const toyStep = (zoom: number) => zoom >= REAL_ZOOM ? null : Math.max(0, Math.floor((zoom - TOY_ZOOMS[0]) / TOY_STEP));

/** Ids drawn as toys right now, or null where the real city stands. */
export function standingToys(toys: Toy[], zoom: number, year: number): Set<string> | null {
  const step = toyStep(zoom);
  if (step === null) return null;
  return new Set(toys.filter((toy) => toy.step === step && (year >= TIME_END ? toy.now : toy.from <= year && year < toy.until)).map((toy) => toy.point.id));
}
