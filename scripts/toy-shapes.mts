/**
 * Writes public/toy-shapes.json: the real outline of every catalog building in the 3D tiles, simplified,
 * so the zoomed-out home map can draw a big cartoon of it. The tiles themselves start at zoom 13.
 *
 *   npm run toy-shapes
 *
 * Run it after the tiles or the shape links change. A building missing from the file is drawn as a plain block.
 */
import { writeFile } from "node:fs/promises";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { PMTiles } from "pmtiles";
import { NYC_BUILDINGS_PMTILES_URL, NYC_BUILDINGS_SOURCE_LAYER } from "../src/lib/nyc-buildings-tiles";
import { mapFeatureId } from "../src/lib/tower-shapes";
import { toyKey, type ToyShape, type ToyShapes } from "../src/lib/toy-city";

type Spot = [number, number];
/** One tile shape, in meters east and north of the tile's corner. */
type Part = { top: number; base: number; ring: Spot[]; area: number };

const ZOOM = 13;
const MAX_PARTS = 9;
/** Smaller parts are dropped, as a share of the whole building. The top is always kept. */
const MIN_SHARE = 0.03;
/** Corners closer to a straight line than this are dropped. */
const ROUGHNESS = 2.5;
/** A catalog record can cover a whole complex. Only what stands near its main building is drawn. */
const REACH = 130;

const lngAt = (x: number) => x / 2 ** ZOOM * 360 - 180;
const latAt = (y: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** ZOOM))) * 180 / Math.PI;

function signedArea(ring: Spot[]) {
  return ring.reduce((sum, [x, y], i) => { const [nx, ny] = ring[(i + 1) % ring.length]; return sum + x * ny - nx * y; }, 0) / 2;
}

function simplify(line: Spot[]): Spot[] {
  if (line.length < 3) return line;
  const [ax, ay] = line[0], [bx, by] = line[line.length - 1], span = Math.hypot(bx - ax, by - ay);
  let far = 0, at = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const [x, y] = line[i];
    const off = span ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / span : Math.hypot(x - ax, y - ay);
    if (off > far) { far = off; at = i; }
  }
  return far <= ROUGHNESS ? [line[0], line[line.length - 1]] : [...simplify(line.slice(0, at + 1)).slice(0, -1), ...simplify(line.slice(at))];
}

const middle = (part: Part): Spot => {
  const xs = part.ring.map(([x]) => x), ys = part.ring.map(([, y]) => y);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
};

const tiles = new PMTiles(NYC_BUILDINGS_PMTILES_URL);
const { minLon, minLat, maxLon, maxLat } = await tiles.getHeader();
const column = (lng: number) => Math.floor((lng + 180) / 360 * 2 ** ZOOM);
const row = (lat: number) => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** ZOOM);

/** The fullest copy of each building. One on a tile's edge is cut off in all but one of its tiles. */
const best = new Map<string, { parts: Part[]; area: number; lng: number; lat: number }>();
for (let x = column(minLon); x <= column(maxLon); x++) {
  for (let y = row(maxLat); y <= row(minLat); y++) {
    const tile = await tiles.getZxy(ZOOM, x, y);
    const layer = tile && new VectorTile(new PbfReader(new Uint8Array(tile.data))).layers[NYC_BUILDINGS_SOURCE_LAYER];
    if (!layer) continue;
    const lng = lngAt(x), lat = latAt(y);
    const unit = 40_075_017 * Math.cos(latAt(y + 0.5) * Math.PI / 180) / 2 ** ZOOM / layer.extent;
    const found = new Map<string, Part[]>();
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i), id = mapFeatureId(feature.properties);
      if (!id) continue;
      for (const points of feature.loadGeometry()) {
        const ring = points.slice(0, -1).map((point): Spot => [point.x * unit, -point.y * unit]);
        const area = signedArea(ring);
        // Outer rings run clockwise once north is up. The rest are courtyards.
        if (area >= 0) continue;
        const part = { top: Number(feature.properties.h ?? 8), base: Number(feature.properties.mh ?? 0), ring, area: -area };
        const parts = found.get(id);
        if (parts) parts.push(part); else found.set(id, [part]);
      }
    }
    for (const [id, parts] of found) {
      const area = parts.reduce((sum, part) => sum + part.area, 0);
      if (area > (best.get(id)?.area ?? 0)) best.set(id, { parts, area, lng, lat });
    }
  }
}

const shapes: ToyShapes = {};
for (const id of [...best.keys()].sort()) {
  const { parts, lng, lat } = best.get(id)!;
  const volume = (part: Part) => part.area * (part.top - part.base);
  const main = parts.reduce((a, b) => volume(b) > volume(a) ? b : a), [mx, my] = middle(main);
  const near = parts.filter((part) => { const [x, y] = middle(part); return Math.hypot(x - mx, y - my) < REACH; });
  const top = near.reduce((a, b) => b.top > a.top ? b : a);
  const least = near.reduce((sum, part) => sum + volume(part), 0) * MIN_SHARE;
  const kept = [top, ...near.filter((part) => part !== top && volume(part) >= least).sort((a, b) => volume(b) - volume(a))].slice(0, MAX_PARTS);
  const xs = kept.flatMap(({ ring }) => ring.map(([x]) => x)), ys = kept.flatMap(({ ring }) => ring.map(([, y]) => y));
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const shape: ToyShape = [
    Number((lng + cx / (111_320 * Math.cos(lat * Math.PI / 180))).toFixed(5)), Number((lat + cy / 111_320).toFixed(5)),
    ...kept.flatMap(({ top, base, ring }) => {
      const half = Math.floor(ring.length / 2);
      const line = [...simplify(ring.slice(0, half + 1)).slice(0, -1), ...simplify([...ring.slice(half), ring[0]]).slice(0, -1)];
      return (line.length < 3 ? [] : [[Math.round(top), Math.round(base), ...line.flatMap(([x, y]) => [Math.round(x - cx), Math.round(y - cy)])]]);
    }),
  ];
  if (shape.length < 3) continue;
  if (shapes[toyKey(id)]) throw new Error(`Two buildings share the key ${toyKey(id)}`);
  shapes[toyKey(id)] = shape;
}
const lines = Object.entries(shapes).map(([id, shape]) => `${JSON.stringify(id)}:${JSON.stringify(shape)}`);
await writeFile(new URL("../public/toy-shapes.json", import.meta.url), `{\n${lines.join(",\n")}\n}\n`);
console.log(`${lines.length} buildings`);
