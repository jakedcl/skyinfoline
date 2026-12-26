import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { PMTiles } from "pmtiles";
import { NYC_BUILDINGS_PMTILES_URL } from "./nyc-buildings-tiles";
import { angleDifference, destination, projectTarget, type Viewpoint } from "./skyline-view";

type Ring = [number, number][];
export type MassingBuilding = { rings: Ring[]; height: number; base: number };
export type MassingTile = { x: number; y: number; buildings: MassingBuilding[] };

const ZOOM = 13;
const RADIUS = 16_000;
const archive = new PMTiles(NYC_BUILDINGS_PMTILES_URL);
const tileCache = new Map<string, Promise<MassingTile>>();

function tileXY(lng: number, lat: number) {
  const n = 2 ** ZOOM;
  return { x: Math.floor((lng + 180) / 360 * n), y: Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n) };
}

function tileCenter(x: number, y: number): Viewpoint {
  const n = 2 ** ZOOM;
  return { lng: (x + 0.5) / n * 360 - 180, lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + 0.5) / n))) * 180 / Math.PI };
}

function tileLocations(view: Viewpoint, bearing: number, fov: number) {
  const north = tileXY(...destination(view, 0, RADIUS + 4500));
  const south = tileXY(...destination(view, 180, RADIUS + 4500));
  const west = tileXY(...destination(view, 270, RADIUS + 4500));
  const east = tileXY(...destination(view, 90, RADIUS + 4500));
  const locations: { x: number; y: number; distance: number }[] = [];
  for (let x = west.x; x <= east.x; x++) for (let y = north.y; y <= south.y; y++) {
    const center = tileCenter(x, y);
    const eastMeters = (center.lng - view.lng) * 111_320 * Math.cos((center.lat + view.lat) * Math.PI / 360);
    const northMeters = (center.lat - view.lat) * 111_320;
    const distance = Math.hypot(eastMeters, northMeters);
    if (distance > RADIUS + 4500) continue;
    if (distance > 4500 && Math.abs(angleDifference(Math.atan2(eastMeters, northMeters) * 180 / Math.PI, bearing)) > fov / 2 + 22) continue;
    locations.push({ x, y, distance });
  }
  return locations.sort((a, b) => a.distance - b.distance).slice(0, 80);
}

function exteriorRings(geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon): Ring[] {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  return polygons.map(polygon => polygon[0] as Ring).filter(ring => ring?.length >= 3);
}

async function loadTile(x: number, y: number): Promise<MassingTile> {
  const data = await archive.getZxy(ZOOM, x, y);
  if (!data) return { x, y, buildings: [] };
  const layer = new VectorTile(new PbfReader(new Uint8Array(data.data))).layers.buildings;
  const buildings: MassingBuilding[] = [];
  if (layer) for (let index = 0; index < layer.length; index++) {
    const feature = layer.feature(index);
    const height = Number(feature.properties.h);
    if (!Number.isFinite(height) || height < 8) continue;
    const geometry = feature.toGeoJSON(x, y, ZOOM).geometry;
    if (geometry.type !== "Polygon" && geometry.type !== "MultiPolygon") continue;
    buildings.push({ rings: exteriorRings(geometry), height, base: Math.max(0, Number(feature.properties.mh) || 0) });
  }
  return { x, y, buildings };
}

function cachedTile(x: number, y: number) {
  const key = `${x}/${y}`;
  let promise = tileCache.get(key);
  if (!promise) {
    promise = loadTile(x, y).catch(error => { tileCache.delete(key); throw error; });
    tileCache.set(key, promise);
    if (tileCache.size > 120) tileCache.delete(tileCache.keys().next().value!);
  }
  return promise;
}

/** The closest tiles are loaded first. A failed tile does not erase the rest of the scene. */
export async function loadMassing(view: Viewpoint, bearing: number, fov: number): Promise<MassingTile[]> {
  const locations = tileLocations(view, bearing, fov);
  const tiles: MassingTile[] = [];
  for (let index = 0; index < locations.length; index += 6) {
    const batch = await Promise.allSettled(locations.slice(index, index + 6).map(({ x, y }) => cachedTile(x, y)));
    for (const result of batch) if (result.status === "fulfilled") tiles.push(result.value);
  }
  return tiles;
}

type ProjectedBuilding = { left: number; right: number; top: number; bottom: number; distance: number };

export function projectMassing(building: MassingBuilding, view: Viewpoint, bearing: number, pitch: number, fov: number, aspect: number): ProjectedBuilding | null {
  let left = Infinity, right = -Infinity, distance = Infinity;
  for (const ring of building.rings) for (const [lng, lat] of ring) {
    const east = (lng - view.lng) * 111_320 * Math.cos((lat + view.lat) * Math.PI / 360);
    const north = (lat - view.lat) * 111_320;
    const length = Math.hypot(east, north);
    if (length < 25) return null;
    const delta = angleDifference(Math.atan2(east, north) * 180 / Math.PI, bearing);
    if (Math.abs(delta) > 80) continue;
    const x = projectTarget({ bearing: bearing + delta, elevation: 0 }, bearing, 0, fov, aspect).x;
    left = Math.min(left, x); right = Math.max(right, x); distance = Math.min(distance, length);
  }
  if (!Number.isFinite(left) || distance > RADIUS || left > 1.05 || right < -0.05) return null;
  const roof = Math.atan2(building.height - 1.7, distance) * 180 / Math.PI;
  const ground = Math.atan2(building.base - 1.7, distance) * 180 / Math.PI;
  const top = projectTarget({ bearing, elevation: roof }, bearing, pitch, fov, aspect).y;
  const bottom = Math.max(projectTarget({ bearing, elevation: ground }, bearing, pitch, fov, aspect).y, top + 0.002);
  return { left, right, top, bottom, distance };
}

export function drawMassing(canvas: HTMLCanvasElement, tiles: MassingTile[], view: Viewpoint, bearing: number, pitch: number, fov: number) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return 0;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  const context = canvas.getContext("2d");
  if (!context) return 0;
  context.scale(pixelRatio, pixelRatio);
  const aspect = width / height;
  const projected = tiles.flatMap(tile => tile.buildings.map(building => projectMassing(building, view, bearing, pitch, fov, aspect)).filter((item): item is ProjectedBuilding => item !== null));
  projected.sort((a, b) => b.distance - a.distance);
  for (const item of projected) {
    const left = Math.max(-2, item.left) * width, right = Math.min(3, item.right) * width;
    const top = item.top * height, bottom = item.bottom * height;
    const nearby = 1 - Math.min(item.distance / RADIUS, 1);
    context.fillStyle = `hsl(${211 + nearby * 5} 40% ${56 - nearby * 32}%)`;
    context.fillRect(left, top, Math.max(1, right - left), bottom - top);
    if (right - left > 4 && nearby > 0.2) {
      context.fillStyle = `rgba(11, 32, 60, ${nearby * 0.35})`;
      context.fillRect(left, top, 1, bottom - top);
    }
  }
  return projected.length;
}
