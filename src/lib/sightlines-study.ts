/** Gathers everything the sightline math needs for one target, then runs it. Used inside the worker. */
import { VectorTile, type VectorTileLayer } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { PMTiles } from "pmtiles";
import { bridgeTowerLinks } from "./bridge-links";
import { NYC_BUILDINGS_PMTILES_URL } from "./nyc-buildings-tiles";
import { GROUND_ZOOM, placeName, publicGround, type BasemapTile, type Ground } from "./public-ground";
import {
  bestPlaces, cellAt, cellCenter, fillPolygon, highestPoint, LOOKS, makeGrid, nearestGround, NOT_PUBLIC, pickUprights, raiseRoofs, scoreGrid, toLngLat, toMeters, traceSightlines,
  type Best, type Grid, type LngLat, type Look, type Shape, type Sight,
} from "./sightlines";
import { mapFeatureId } from "./tower-shapes";
import { checkSight, listWalls, type Walls } from "./true-outlines";

const ZOOM = 13;
export const OPENFREEMAP_TILES = "https://tiles.openfreemap.org/planet";

/** A catalog building, or a bridge with its deck outlines and any towers the building tiles lack. */
export type Target = LngLat & {
  id: string;
  /** Recorded roof height in meters, when there is one. */
  roof?: number;
  decks?: Shape[];
  towers?: Shape[];
};
export type Study = Sight & Pick<Ground, "parkAt" | "parks" | "streets"> & {
  grid: Grid;
  ground: Uint8Array;
  /** The target's highest point, in meters. */
  height: number;
  /** Where that highest point is. */
  peak: LngLat;
  walls: Walls;
  /** Already checked against the true outlines, for each kind of view. */
  best: Record<Look, Best>;
  /** Buildings that could get in the way. */
  buildings: number;
  /** Time spent on the math, without downloads. */
  milliseconds: number;
};
export type Stage = { stage: "buildings" | "streets" } | { stage: "tracing"; done: number };
/** Not a failure: the catalog has this building, but the tiles have no shape for it. */
export class NoShape extends Error {}
/** The tiles' shape is far too short for the recorded height, so it's an old, half-built or neighboring building. */
export class WrongShape extends Error {}

/** A shape that's too tall isn't refused: there it's usually the recorded height that's wrong. Both are in meters. */
export function shapeFits(shape: number, roof: number) { return shape >= roof * 0.6 || roof - shape <= 15; }

type Found = Shape & { id: string | null; bid: string };
let archive = new PMTiles(NYC_BUILDINGS_PMTILES_URL);
const buildingTiles = new Map<string, Promise<Found[]>>();
const basemapTiles = new Map<string, Promise<BasemapTile>>();
let basemapUrl: Promise<string> | null = null;

function tileOf({ lng, lat }: LngLat, zoom: number) {
  const size = 2 ** zoom;
  return { x: (lng + 180) / 360 * size, y: (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * size };
}

/** Every tile that touches a circle around the point. */
function tilesWithin(center: LngLat, radius: number, zoom: number) {
  const { x, y } = tileOf(center, zoom);
  const reach = radius / (40_075_017 * Math.cos(center.lat * Math.PI / 180) / 2 ** zoom);
  const tiles: { x: number; y: number }[] = [];
  for (let column = Math.floor(x - reach); column <= x + reach; column++) for (let row = Math.floor(y - reach); row <= y + reach; row++) {
    const dx = Math.max(column - x, 0, x - column - 1), dy = Math.max(row - y, 0, y - row - 1);
    if (Math.hypot(dx, dy) <= reach) tiles.push({ x: column, y: row });
  }
  return tiles;
}

/** Keeps the last few tiles, and forgets a failed one so it can be tried again. */
function remember<T>(cache: Map<string, Promise<T>>, key: string, limit: number, load: () => Promise<T>) {
  let promise = cache.get(key);
  if (!promise) {
    promise = load();
    promise.catch(() => cache.delete(key));
    cache.set(key, promise);
    if (cache.size > limit) cache.delete(cache.keys().next().value!);
  }
  return promise;
}

function readBuildings(layer: VectorTileLayer | undefined, x: number, y: number) {
  const found: Found[] = [], size = 2 ** ZOOM;
  for (let index = 0; index < (layer?.length ?? 0); index++) {
    const feature = layer!.feature(index);
    const height = Number(feature.properties.h);
    if (feature.type !== 3 || !(height > 2.5)) continue;
    found.push({
      height, base: Math.max(0, Number(feature.properties.mh) || 0), id: mapFeatureId(feature.properties), bid: String(feature.properties.bid),
      rings: feature.loadGeometry().map((ring) => ring.map((point): [number, number] => [
        (x + point.x / layer!.extent) / size * 360 - 180,
        Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + point.y / layer!.extent) / size))) * 180 / Math.PI,
      ])),
    });
  }
  return found;
}

async function buildingsNear(center: LngLat, radius: number) {
  const tiles = await Promise.all(tilesWithin(center, radius, ZOOM).map(({ x, y }) => remember(buildingTiles, `${x}/${y}`, 14, async () => {
    const tile = await archive.getZxy(ZOOM, x, y);
    return tile ? readBuildings(new VectorTile(new PbfReader(new Uint8Array(tile.data))).layers.buildings, x, y) : [];
  }))).catch((error) => {
    // The reader keeps a failed first request, so a retry needs a new one.
    archive = new PMTiles(NYC_BUILDINGS_PMTILES_URL);
    throw error;
  });
  return tiles.flat();
}

async function basemapNear(center: LngLat, radius: number) {
  basemapUrl ??= fetch(OPENFREEMAP_TILES).then(async (response) => {
    if (!response.ok) throw new Error("Basemap unavailable");
    return (await response.json()).tiles[0] as string;
  }).catch((error) => { basemapUrl = null; throw error; });
  const url = await basemapUrl;
  return Promise.all(tilesWithin(center, radius, GROUND_ZOOM).map(({ x, y }) => remember(basemapTiles, `${x}/${y}`, 30, async () => {
    const response = await fetch(url.replace("{z}", String(GROUND_ZOOM)).replace("{x}", String(x)).replace("{y}", String(y)));
    if (!response.ok) throw new Error("Basemap unavailable");
    return { x, y, tile: new VectorTile(new PbfReader(new Uint8Array(await response.arrayBuffer()))) };
  })));
}

function middle(shapes: { rings: [number, number][][] }[]) {
  const points = shapes.flatMap((shape) => shape.rings.flat());
  const lngs = points.map((point) => point[0]), lats = points.map((point) => point[1]);
  const west = Math.min(...lngs), east = Math.max(...lngs), south = Math.min(...lats), north = Math.max(...lats);
  const center = { lng: (west + east) / 2, lat: (south + north) / 2 };
  return { center, halfWidth: Math.hypot((east - west) * 111_320 * Math.cos(center.lat * Math.PI / 180), (north - south) * 111_320) / 2 };
}

export async function study(target: Target, report: (stage: Stage) => void): Promise<Study> {
  report({ stage: "buildings" });
  const isOwn = target.decks
    ? (shape: Found) => bridgeTowerLinks[shape.bid] !== undefined && `bridge:${bridgeTowerLinks[shape.bid]}` === target.id
    : (shape: Found) => shape.id === target.id;
  const span = target.decks ? middle(target.decks) : null;
  const start = (await buildingsNear(span?.center ?? target, (span?.halfWidth ?? 0) + 150)).filter(isOwn);
  if (!start.length && !target.decks) throw new NoShape();
  const { center, halfWidth } = span ?? middle(start);
  const height = Math.max(...start.map((shape) => shape.height), ...[...target.decks ?? [], ...target.towers ?? []].map((shape) => shape.height));
  if (target.roof && !shapeFits(height, target.roof)) throw new WrongShape();
  const grid = makeGrid(center, height, target.decks ? halfWidth : 0);

  const basemap = basemapNear(center, grid.radius);
  // Awaited below; this keeps an early failure from being reported as unhandled.
  basemap.catch(() => {});
  const shapes = await buildingsNear(center, grid.radius);
  report({ stage: "streets" });
  const tiles = await basemap;

  const began = performance.now();
  const roofs = new Float32Array(grid.size * grid.size), own = new Float32Array(roofs.length);
  const mine: Shape[] = [...shapes.filter(isOwn), ...target.towers ?? []];
  raiseRoofs(grid, own, mine, true);
  raiseRoofs(grid, roofs, shapes);
  for (let index = 0; index < own.length; index++) if (own[index] > roofs[index]) roofs[index] = own[index];
  const ground = publicGround(grid, roofs, tiles);

  let deck: Parameters<typeof pickUprights>[2];
  if (target.decks) {
    const cells = new Map<number, { base: number; top: number }>();
    for (const { rings, base, height: top } of target.decks) fillPolygon(grid, rings.map((ring) => ring.map(([lng, lat]) => toMeters(grid, lng, lat))), (index) => cells.set(index, { base, top }));
    deck = cells;
  }
  const uprights = pickUprights(grid, own, deck, target.decks ? 0 : Math.min(...mine.map((shape) => shape.base)));
  const tip = highestPoint(grid, own, uprights[0]);
  const sight = traceSightlines(grid, roofs, own, ground.cells, uprights, (done) => report({ stage: "tracing", done }));
  const walls = listWalls(grid, target.decks ?? [], mine, shapes.filter((shape) => !isOwn(shape)));
  const best = Object.fromEntries(LOOKS.map(({ key }) => [key, bestPlaces(grid, scoreGrid(sight, key), ground.cells, key, (x, y) => checkSight(walls, x, y))])) as Study["best"];
  return {
    ...sight, walls, best, grid, ground: ground.cells, parkAt: ground.parkAt, parks: ground.parks, streets: ground.streets,
    height, peak: toLngLat(grid, tip.x, tip.y), buildings: new Set(shapes.map((shape) => shape.bid)).size, milliseconds: performance.now() - began,
  };
}

export type StandingSpot = LngLat & {
  name: string;
  /** Meters of clear street or path in each direction, every 5 degrees from north. */
  open: number[];
};

/** Somewhere a person can stand at a point, or within `reach` meters of it, and its name. Null on water or inside a closed island. */
export async function standAt(at: LngLat, reach: number): Promise<StandingSpot | null> {
  const radius = reach + 120, cell = 2;
  const grid: Grid = { center: at, radius, cell, size: Math.ceil(radius * 2 / cell) };
  const [shapes, tiles] = await Promise.all([buildingsNear(at, radius), basemapNear(at, radius)]);
  const roofs = new Float32Array(grid.size * grid.size);
  raiseRoofs(grid, roofs, shapes);
  const ground = publicGround(grid, roofs, tiles, true);
  const index = nearestGround(grid, ground.cells.map((cell) => cell ? 0 : NOT_PUBLIC), 0, 0, reach);
  if (index < 0) return null;
  const { x, y } = cellCenter(grid, index);
  // Close enough to where they were dropped: leave them exactly there.
  const place = Math.hypot(x, y) < cell * 1.5 ? at : toLngLat(grid, x, y);
  const open = Array.from({ length: 72 }, (_, turn) => {
    const angle = turn * 5 * Math.PI / 180;
    let clear = 0;
    for (let far = cell; far < 120; far += cell) {
      const next = cellAt(grid, x + Math.sin(angle) * far, y - Math.cos(angle) * far);
      if (next < 0 || !ground.cells[next]) break;
      clear = far;
    }
    return clear;
  });
  // Names come from streets nearby, so a small grid is enough.
  return { ...place, name: placeName(grid, ground, index), open };
}
