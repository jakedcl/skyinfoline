/** The skyline seen from the ground, built from the home map's NYC building footprints and heights. */
import { VectorTile, type VectorTileLayer } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { PMTiles } from "pmtiles";
import { NYC_BUILDINGS_PMTILES_URL } from "./nyc-buildings-tiles";
import { angleDifference, metersFrom, screenX, screenY, wrap, type Frame, type Viewpoint } from "./skyline-view";
import { mapFeatureId } from "./tower-shapes";

const ZOOM = 13;
const SIZE = 2 ** ZOOM;
const RADIUS = 16_000;
const TILE_REACH = 2700;
const EYE = 1.7;
const COLUMNS = 7200;
const RISE_MS = 650;
const DEG = 180 / Math.PI;

type Ring = [number, number][];
export type Footprint = { rings: Ring[]; height: number; base: number; id: string | null };

/** One wall facing the viewer. Azimuths run left to right and can pass 360. */
type Wall = { from: number; to: number; top: [number, number]; base: [number, number]; tone: number };
export type Mass = {
  id: string | null;
  height: number;
  /** Meters to the nearest wall. */
  near: number;
  left: number;
  right: number;
  /** Height over distance at the highest visible roof edge, and at the foot of the wall. */
  top: number;
  foot: number;
  walls: Wall[];
  /** Degrees of the view where this roof rises above everything in front of it. */
  seen: number;
  born: number;
};

/** Height over distance as seen from eye level, with the Earth's curve and refraction. */
export function slopeOf(height: number, distance: number) {
  return (height - EYE - distance * distance * 6.8e-8) / distance;
}

/** Null when the viewer is inside or right up against the building. */
export function projectFootprint({ rings, height, base, id }: Footprint, view: Viewpoint, born = 0): Mass | null {
  const walls: Wall[] = [];
  let start: number | null = null;
  let near = Infinity, left = Infinity, right = -Infinity;
  let outer = 0;
  for (const ring of rings) {
    const corners = ring.map(([lng, lat]) => {
      const { east, north } = metersFrom(view, lng, lat);
      const azimuth = Math.atan2(east, north) * DEG;
      start ??= wrap(azimuth);
      return { east, north, azimuth: start + angleDifference(azimuth, start) };
    });
    // Winding tells which walls face the viewer, whichever way the source drew the ring.
    let area = 0;
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i], b = corners[(i + 1) % corners.length];
      area += a.east * b.north - b.east * a.north;
    }
    outer ||= Math.sign(area);
    // Rings wound the other way are courtyards, which can't be seen from the street.
    if (Math.sign(area) !== outer) continue;
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i], b = corners[(i + 1) % corners.length];
      const span = angleDifference(b.azimuth, a.azimuth);
      if (Math.abs(span) > 120) return null;
      // Long walls nearby are split, because their roofline curves as it recedes.
      const steps = Math.max(1, Math.ceil(Math.abs(span) / 6));
      const facing = area > 0 ? span > 0 : span < 0;
      const tone = 0.5 + 0.5 * Math.sin(Math.atan2(b.north - a.north, b.east - a.east) + (area > 0 ? 0 : Math.PI) + 0.6);
      let last = { azimuth: a.azimuth, distance: Math.hypot(a.east, a.north) };
      near = Math.min(near, last.distance);
      left = Math.min(left, a.azimuth); right = Math.max(right, a.azimuth);
      for (let step = 1; step <= steps; step++) {
        const t = step / steps;
        const east = a.east + (b.east - a.east) * t, north = a.north + (b.north - a.north) * t;
        const next = { azimuth: a.azimuth + angleDifference(Math.atan2(east, north) * DEG, a.azimuth), distance: Math.hypot(east, north) };
        near = Math.min(near, next.distance);
        if (near < 8) return null;
        if (facing) {
          const [l, r] = last.azimuth <= next.azimuth ? [last, next] : [next, last];
          walls.push({
            from: l.azimuth, to: r.azimuth, tone,
            top: [slopeOf(height, l.distance), slopeOf(height, r.distance)],
            base: [slopeOf(base, l.distance), slopeOf(base, r.distance)],
          });
        }
        last = next;
      }
    }
  }
  if (!walls.length || right - left > 150 || near > RADIUS) return null;
  return { id, height, near, left, right, top: slopeOf(height, near), foot: slopeOf(base, near), walls, seen: 0, born };
}

/** Walk outward from the viewer and keep only what shows above nearer buildings. Returns far to near. */
export function visibleMasses(masses: Mass[]) {
  const roofline = new Float32Array(COLUMNS).fill(-1);
  const perDegree = COLUMNS / 360;
  const visible: Mass[] = [];
  for (const mass of [...masses].sort((a, b) => a.near - b.near)) {
    const first = Math.floor(mass.left * perDegree), last = Math.max(first, Math.ceil(mass.right * perDegree) - 1);
    let seen = 0;
    for (let column = first; column <= last; column++) {
      const index = ((column % COLUMNS) + COLUMNS) % COLUMNS;
      if (mass.top > roofline[index]) { roofline[index] = mass.top; seen++; }
    }
    mass.seen = seen / perDegree;
    if (seen) visible.push(mass);
  }
  return { visible: visible.reverse(), roofline };
}

/** The building at a point on the screen, nearest first. */
export function massAt(visible: Mass[], frame: Frame, x: number, y: number, slack = 0): Mass | null {
  for (let index = visible.length - 1; index >= 0; index--) {
    const mass = visible[index];
    const left = screenX(frame, (mass.left + mass.right) / 2) - (mass.right - mass.left) / 2 * frame.scale;
    const right = left + (mass.right - mass.left) * frame.scale;
    if (x < left - slack || x > right + slack) continue;
    if (y >= screenY(frame, mass.top) - slack && y <= screenY(frame, mass.foot) + 6) return mass;
  }
  return null;
}

let archive = new PMTiles(NYC_BUILDINGS_PMTILES_URL);
const tileCache = new Map<string, Promise<VectorTileLayer | null>>();

function cachedTile(x: number, y: number) {
  const key = `${x}/${y}`;
  let promise = tileCache.get(key);
  if (!promise) {
    promise = archive.getZxy(ZOOM, x, y).then((data) =>
      data ? new VectorTile(new PbfReader(new Uint8Array(data.data))).layers.buildings ?? null : null);
    promise.catch(() => tileCache.delete(key));
    tileCache.set(key, promise);
    if (tileCache.size > 60) tileCache.delete(tileCache.keys().next().value!);
  }
  return promise;
}

function tilesAround(view: Viewpoint, radius: number) {
  const column = (view.lng + 180) / 360 * SIZE;
  const row = (1 - Math.asinh(Math.tan(view.lat / DEG)) / Math.PI) / 2 * SIZE;
  const reach = Math.ceil(radius / 3600) + 1;
  const tiles: { x: number; y: number; distance: number; azimuth: number }[] = [];
  for (let x = Math.floor(column) - reach; x <= column + reach; x++) for (let y = Math.floor(row) - reach; y <= row + reach; y++) {
    const lng = (x + 0.5) / SIZE * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + 0.5) / SIZE))) * DEG;
    const { east, north } = metersFrom(view, lng, lat);
    const distance = Math.hypot(east, north);
    if (distance < radius + TILE_REACH) tiles.push({ x, y, distance, azimuth: wrap(Math.atan2(east, north) * DEG) });
  }
  return tiles.sort((a, b) => a.distance - b.distance);
}

type SkylineOptions = {
  /** Meters to load, for a view that doesn't need the whole horizon. */
  radius?: number;
  /** Shapes to add that aren't in the tiles, such as bridge decks. */
  extra?: Footprint[];
  /** Names a shape the catalog doesn't, such as a bridge tower. */
  nameShape?: (bid: string) => string | null;
};

/** Loads buildings for one viewpoint, only in the directions someone has looked. */
export class Skyline {
  visible: Mass[] = [];
  roofline = new Float32Array(COLUMNS).fill(-1);
  failed = false;
  loading = false;
  private masses: Mass[] = [];
  private extra: Mass[] = [];
  private waiting: ReturnType<typeof tilesAround> = [];
  private facing = { bearing: 0, half: 0 };
  private stopped = false;

  constructor(private view: Viewpoint, private rise: boolean, private changed: () => void, private options: SkylineOptions = {}) {
    this.start();
  }

  private start() {
    this.waiting = tilesAround(this.view, this.options.radius ?? RADIUS);
    this.masses = [];
    this.extra = (this.options.extra ?? []).flatMap((shape) => projectFootprint(shape, this.view) ?? []);
  }

  look(bearing: number, fov: number) {
    this.facing = { bearing, half: fov / 2 + 10 };
    if (!this.loading) void this.load();
  }

  stop() { this.stopped = true; }

  retry() {
    // The reader keeps a failed first request, so a retry needs a new one.
    archive = new PMTiles(NYC_BUILDINGS_PMTILES_URL);
    this.failed = false;
    this.start();
    void this.load();
  }

  /** True while new buildings are still growing out of the ground. */
  growing(now: number) { return this.rise && now - this.born < RISE_MS; }
  private born = -Infinity;

  private takeBatch() {
    const { bearing, half } = this.facing;
    const batch = this.waiting.filter((tile) => tile.distance < TILE_REACH ||
      Math.abs(angleDifference(tile.azimuth, bearing)) < half + Math.asin(TILE_REACH / tile.distance) * DEG).slice(0, 6);
    this.waiting = this.waiting.filter((tile) => !batch.includes(tile));
    return batch;
  }

  private async load() {
    this.loading = true;
    for (let batch = this.takeBatch(); batch.length && !this.stopped; batch = this.takeBatch()) {
      const layers = await Promise.allSettled(batch.map(({ x, y }) => cachedTile(x, y)));
      if (this.stopped) return;
      const now = performance.now();
      layers.forEach((result, index) => {
        if (result.status === "rejected") this.failed = true;
        else if (result.value) this.add(result.value, batch[index], now);
      });
      Object.assign(this, visibleMasses(this.masses));
      // You can see under and over a bridge deck, so it never counts as hiding what's behind it.
      if (this.extra.length) this.visible = [...this.visible, ...this.extra].sort((a, b) => b.near - a.near);
      this.changed();
    }
    this.loading = false;
    if (!this.stopped) this.changed();
  }

  private add(layer: VectorTileLayer, tile: { x: number; y: number; distance: number }, now: number) {
    const nearest = Math.max(300, tile.distance - TILE_REACH);
    for (let index = 0; index < layer.length; index++) {
      const feature = layer.feature(index);
      const height = Number(feature.properties.h);
      // Skip anything that would be only a pixel or two tall from here.
      if (!(height >= 6) || height / nearest < 0.003) continue;
      const rings = feature.loadGeometry().map((ring) => ring.map((point): [number, number] => [
        (tile.x + point.x / layer.extent) / SIZE * 360 - 180,
        Math.atan(Math.sinh(Math.PI * (1 - 2 * (tile.y + point.y / layer.extent) / SIZE))) * DEG,
      ]));
      const mass = projectFootprint({
        rings: rings.slice(0, feature.type === 3 ? undefined : 0), height, base: Math.max(0, Number(feature.properties.mh) || 0),
        id: this.options.nameShape?.(String(feature.properties.bid)) ?? mapFeatureId(feature.properties),
      }, this.view, now);
      if (mass) { this.masses.push(mass); this.born = now; }
    }
  }
}

function mix(color: readonly number[], other: readonly number[], amount: number) {
  const channel = (index: number) => Math.round(color[index] + (other[index] - color[index]) * amount);
  return `rgb(${channel(0)} ${channel(1)} ${channel(2)})`;
}
const HAZE = [196, 228, 250], SHADE = [18, 34, 74], WHITE = [255, 255, 255];
function parseHex(hex: string) { return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)); }

function prepare(canvas: HTMLCanvasElement, frame: Frame) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(frame.width * ratio), height = Math.round(frame.height * ratio);
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  const context = canvas.getContext("2d");
  context?.setTransform(ratio, 0, 0, ratio, 0, 0);
  context?.clearRect(0, 0, frame.width, frame.height);
  return context;
}

type Paint = { colors: Map<string, string>; active: string | null; hover: string | null; now: number; rise: boolean };

export function drawSkyline(canvas: HTMLCanvasElement, visible: Mass[], frame: Frame, paint: Paint) {
  const context = prepare(canvas, frame);
  if (!context) return;
  context.lineJoin = "round";
  for (const mass of visible) {
    const middle = screenX(frame, (mass.left + mass.right) / 2);
    const half = (mass.right - mass.left) / 2 * frame.scale;
    if (middle + half < -2 || middle - half > frame.width + 2) continue;
    const origin = middle - half - mass.left * frame.scale;
    const x = (azimuth: number) => origin + azimuth * frame.scale;
    const age = paint.rise ? Math.min(1, (paint.now - mass.born) / RISE_MS) : 1;
    const grown = 1 - (1 - age) ** 3;
    const y = (slope: number) => screenY(frame, slope > 0 ? slope * grown : slope);
    const haze = Math.min(mass.near / 9000, 1) ** 0.7;
    const known = mass.id ? paint.colors.get(mass.id) : undefined;
    const marked = mass.id !== null && (mass.id === paint.active || mass.id === paint.hover);
    const color = known ? parseHex(known) : WHITE;
    const fade = marked ? 0 : haze * (known ? 0.55 : 0.8);
    for (const wall of mass.walls) {
      const from = x(wall.from), to = x(wall.to);
      const shade = (1 - wall.tone) * (known ? 0.32 : 0.2);
      const lit = color.map((channel, index) => channel + (SHADE[index] - channel) * shade);
      context.fillStyle = mix(lit, HAZE, fade);
      context.beginPath();
      context.moveTo(from, y(wall.top[0])); context.lineTo(to + 0.6, y(wall.top[1]));
      context.lineTo(to + 0.6, y(wall.base[1]) + 1); context.lineTo(from, y(wall.base[0]) + 1);
      context.fill();
    }
    // Ink outline, lighter with distance.
    if (half < 1.5 && !marked) continue;
    context.strokeStyle = marked ? "#12224a" : `rgb(18 34 74 / ${(known ? 0.95 : 0.5) * (1 - haze * 0.65)})`;
    context.lineWidth = marked ? 3.5 : known ? 1.7 : 1;
    context.beginPath();
    for (const wall of mass.walls) {
      context.moveTo(x(wall.from), y(wall.top[0])); context.lineTo(x(wall.to), y(wall.top[1]));
      if (wall.from <= mass.left + 1e-6) { context.moveTo(x(wall.from), y(wall.top[0])); context.lineTo(x(wall.from), y(wall.base[0])); }
      if (wall.to >= mass.right - 1e-6) { context.moveTo(x(wall.to), y(wall.top[1])); context.lineTo(x(wall.to), y(wall.base[1])); }
    }
    context.stroke();
  }
}

/** Over the live camera, only the roofline is drawn, as a guide for lining up. */
export function drawRoofline(canvas: HTMLCanvasElement, roofline: Float32Array, frame: Frame) {
  const context = prepare(canvas, frame);
  if (!context) return;
  context.lineJoin = "round";
  context.beginPath();
  for (let x = 0; x <= frame.width; x += 1.5) {
    const azimuth = wrap(frame.bearing + (x - frame.width / 2) / frame.scale);
    const y = screenY(frame, Math.max(0, roofline[Math.floor(azimuth / 360 * COLUMNS) % COLUMNS]));
    if (x === 0) context.moveTo(x, y); else context.lineTo(x, y);
  }
  context.strokeStyle = "#12224a"; context.lineWidth = 6; context.stroke();
  context.strokeStyle = "#ffd23f"; context.lineWidth = 3; context.stroke();
}
