/** The skyline seen from the ground, built from the home map's NYC building footprints and heights. */
import { VectorTile, type VectorTileLayer } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { PMTiles } from "pmtiles";
import { NYC_BUILDINGS_PMTILES_URL } from "./nyc-buildings-tiles";
import { bridgeFromTowerBid, bridgePlaceId } from "./bridge-links";
import { complexFromBid, complexPlaceId } from "./map-places";
import { loadBridges, type BridgePart } from "./skyline-bridges";
import { angleDifference, metersFrom, screenX, screenY, wrap, type Frame, type Viewpoint } from "./skyline-view";
import { mapFeatureId } from "./tower-shapes";

const ZOOM = 13;
const SIZE = 2 ** ZOOM;
const RADIUS = 16_000;
const TILE_REACH = 2700;
const EYE = 1.7;
const COLUMNS = 7200;
const RISE_MS = 650;
const TILE_WAIT_MS = 15_000;
/** Waits before trying failed tiles again, before asking the visitor to. */
const RETRY_MS = [1200, 4000];
const DEG = 180 / Math.PI;

type Ring = [number, number][];
export type Footprint = { rings: Ring[]; height: number; base: number; id: string | null };

/** One wall facing the viewer. Azimuths run left to right and can pass 360. */
type Wall = {
  from: number; to: number; top: [number, number]; base: [number, number]; tone: number;
  /** Meters away at each end, and meters along the wall, for drawing floors and windows up close. */
  away?: [number, number]; along?: [number, number];
};
export type Mass = {
  /** A catalog id, or the place id of a bridge or housing complex. */
  id: string | null;
  kind?: BridgePart["kind"];
  /** The underside of a bridge deck, as directions and height over distance. */
  under?: { azimuth: number; slope: number }[];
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
  /** The most it rises above whatever is in front of it, as height over distance. */
  clear: number;
  /** Middle of the widest stretch of roof that shows, where a name can point. */
  mark: { azimuth: number; slope: number };
  born: number;
  fills?: { key: string; colors: string[] };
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
      const length = Math.hypot(b.east - a.east, b.north - a.north);
      let last = { azimuth: a.azimuth, distance: Math.hypot(a.east, a.north), along: 0 };
      near = Math.min(near, last.distance);
      left = Math.min(left, a.azimuth); right = Math.max(right, a.azimuth);
      for (let step = 1; step <= steps; step++) {
        const t = step / steps;
        const east = a.east + (b.east - a.east) * t, north = a.north + (b.north - a.north) * t;
        const next = { azimuth: a.azimuth + angleDifference(Math.atan2(east, north) * DEG, a.azimuth), distance: Math.hypot(east, north), along: length * t };
        near = Math.min(near, next.distance);
        if (near < 8) return null;
        if (facing) {
          const [l, r] = last.azimuth <= next.azimuth ? [last, next] : [next, last];
          walls.push({
            from: l.azimuth, to: r.azimuth, tone, away: [l.distance, r.distance], along: [l.along, r.along],
            top: [slopeOf(height, l.distance), slopeOf(height, r.distance)],
            base: [slopeOf(base, l.distance), slopeOf(base, r.distance)],
          });
        }
        last = next;
      }
    }
  }
  if (!walls.length || right - left > 150 || near > RADIUS) return null;
  return { id, height, near, left, right, top: slopeOf(height, near), foot: slopeOf(base, near), walls, seen: 0, clear: 0, mark: { azimuth: (left + right) / 2, slope: slopeOf(height, near) }, born };
}

/** Bridge decks and cables, which can be seen under and through. */
export function projectBridge(part: BridgePart, view: Viewpoint): Mass | null {
  if (part.kind !== "cable") {
    const mass = projectFootprint({ rings: [part.shape], height: part.height, base: part.base, id: part.id }, view);
    if (!mass || part.kind === "tower") return mass;
    const middle = (mass.left + mass.right) / 2;
    mass.kind = "deck";
    mass.under = part.shape.map(([lng, lat]) => {
      const { east, north } = metersFrom(view, lng, lat);
      return { azimuth: middle + angleDifference(Math.atan2(east, north) * DEG, middle), slope: slopeOf(part.base, Math.hypot(east, north)) };
    });
    return mass;
  }
  const [a, b] = part.shape.map(([lng, lat], index) => {
    const { east, north } = metersFrom(view, lng, lat);
    const distance = Math.hypot(east, north);
    return { azimuth: Math.atan2(east, north) * DEG, distance, top: slopeOf(index ? part.endHeight : part.height, distance), base: slopeOf(part.base, distance) };
  });
  const near = Math.min(a.distance, b.distance), span = angleDifference(b.azimuth, a.azimuth);
  if (near < 8 || near > RADIUS || Math.abs(span) > 90) return null;
  const start = wrap(a.azimuth);
  const ends = [{ ...a, azimuth: start }, { ...b, azimuth: start + span }];
  const [l, r] = span >= 0 ? ends : ends.reverse();
  const top = Math.max(a.top, b.top);
  return {
    id: part.id, kind: "cable", height: part.height, near, left: l.azimuth, right: r.azimuth, top, foot: Math.min(a.base, b.base),
    walls: [{ from: l.azimuth, to: r.azimuth, top: [l.top, r.top], base: [l.base, r.base], tone: 1 }],
    seen: 0, clear: 0, mark: { azimuth: (l.azimuth + r.azimuth) / 2, slope: top }, born: 0,
  };
}

/** Height over distance of a wall's top edge in one direction. */
function topAt(wall: Wall, azimuth: number, edge = wall.top) {
  const span = wall.to - wall.from;
  const t = span > 1e-9 ? Math.min(1, Math.max(0, (azimuth - wall.from) / span)) : 0.5;
  return edge[0] + (edge[1] - edge[0]) * t;
}

/**
 * Walk outward from the viewer and keep only what shows above nearer buildings, following each
 * roof edge rather than the whole block. Takes masses nearest first and returns them far to near.
 */
export function visibleMasses(masses: Mass[]) {
  const roofline = new Float32Array(COLUMNS).fill(-1);
  const own = new Float32Array(COLUMNS);
  const perDegree = COLUMNS / 360;
  const visible: Mass[] = [];
  for (const mass of masses) {
    const first = Math.floor(mass.left * perDegree), last = Math.max(first, Math.ceil(mass.right * perDegree) - 1);
    const at = (column: number) => ((column % COLUMNS) + COLUMNS) % COLUMNS;
    for (let column = first; column <= last; column++) own[at(column)] = -1;
    for (const wall of mass.walls) {
      const from = Math.max(first, Math.floor(wall.from * perDegree)), to = Math.min(last, Math.max(from, Math.ceil(wall.to * perDegree) - 1));
      for (let column = from; column <= to; column++) {
        const index = at(column), slope = topAt(wall, (column + 0.5) / perDegree);
        if (slope > own[index]) own[index] = slope;
      }
    }
    const open = mass.kind === "deck" || mass.kind === "cable";
    let seen = 0, clear = 0, run = 0, widest = 0, end = first;
    for (let column = first; column <= last; column++) {
      const index = at(column);
      if (own[index] <= roofline[index]) { run = 0; continue; }
      clear = Math.max(clear, own[index] - Math.max(roofline[index], open ? 0 : mass.foot, 0));
      if (!open) roofline[index] = own[index];
      seen++;
      if (++run > widest) { widest = run; end = column; }
    }
    mass.seen = seen / perDegree;
    mass.clear = clear;
    if (!seen) continue;
    const middle = end - (widest - 1) / 2;
    mass.mark = { azimuth: (middle + 0.5) / perDegree, slope: own[at(Math.floor(middle))] };
    visible.push(mass);
  }
  return { visible: visible.reverse(), roofline };
}

/** The building at a point on the screen, nearest first. `slack` forgives a finger that just misses. */
export function massAt(visible: Mass[], frame: Frame, x: number, y: number, slack = 0): Mass | null {
  let close: Mass | null = null;
  for (let index = visible.length - 1; index >= 0; index--) {
    const mass = visible[index];
    if (mass.kind === "cable") continue;
    const middle = (mass.left + mass.right) / 2, half = (mass.right - mass.left) / 2 * frame.scale;
    const offset = x - screenX(frame, middle);
    if (Math.abs(offset) > half + slack || y > screenY(frame, mass.foot) + 6) continue;
    const azimuth = middle + offset / frame.scale;
    if (mass.walls.some((wall) => azimuth >= wall.from && azimuth <= wall.to && y >= screenY(frame, topAt(wall, azimuth)) &&
      (mass.kind !== "deck" || y <= screenY(frame, topAt(wall, azimuth, wall.base)) + 4))) return mass;
    if (slack && !close && y >= screenY(frame, mass.top) - slack) close = mass;
  }
  return close;
}

let archive = new PMTiles(NYC_BUILDINGS_PMTILES_URL);
const tileCache = new Map<string, Promise<VectorTileLayer | null>>();

/** A request that never answers counts as failed, so it can be tried again. */
function inTime<T>(request: Promise<T>) {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("slow")), TILE_WAIT_MS); });
  return Promise.race([request, late]).finally(() => clearTimeout(timer));
}
/** Let the page draw and respond to touch between pieces of work. */
function breathe() { return new Promise<void>((resolve) => setTimeout(resolve, 0)); }

function cachedTile(x: number, y: number) {
  const key = `${x}/${y}`;
  let promise = tileCache.get(key);
  if (!promise) {
    promise = inTime(archive.getZxy(ZOOM, x, y)).then((data) =>
      data ? new VectorTile(new PbfReader(new Uint8Array(data.data))).layers.buildings ?? null : null);
    promise.catch(() => tileCache.delete(key));
    tileCache.set(key, promise);
    if (tileCache.size > 60) tileCache.delete(tileCache.keys().next().value!);
  }
  return promise;
}

function tileAt({ lng, lat }: Viewpoint) {
  return { column: (lng + 180) / 360 * SIZE, row: (1 - Math.asinh(Math.tan(lat / DEG)) / Math.PI) / 2 * SIZE };
}

function tilesAround(view: Viewpoint, radius: number) {
  const { column, row } = tileAt(view);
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

/** A housing complex or bridge that a shape belongs to when it has no catalog page of its own. */
function placeOf(bid: unknown) {
  const complex = complexFromBid(bid), bridge = bridgeFromTowerBid(bid);
  return complex ? complexPlaceId(complex.key) : bridge ? bridgePlaceId(bridge.key) : null;
}

/** Loads buildings for one viewpoint, only in the directions someone has looked. */
export class Skyline {
  visible: Mass[] = [];
  roofline = new Float32Array(COLUMNS).fill(-1);
  /** True once some tiles have failed every automatic try. */
  failed = false;
  loading = false;
  /** Nearest first. */
  private masses: Mass[] = [];
  private standing: Mass[] = [];
  private waiting: ReturnType<typeof tilesAround>;
  private missed: ReturnType<typeof tilesAround> = [];
  private tries = 0;
  private bridges: "waiting" | "missed" | "done" = "waiting";
  /** Catalog ids that have a shape, and tiles read so far, to tell which buildings have none. */
  readonly shaped = new Set<string>();
  private read = new Set<string>();
  private facing = { bearing: 0, half: 0 };
  private stopped = false;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private born = -Infinity;

  /** `reach` is how many meters to load, for a view that doesn't need the whole horizon. */
  constructor(private view: Viewpoint, private rise: boolean, private changed: () => void, private stood: (id: string | null) => boolean = () => true, reach = RADIUS) {
    this.waiting = tilesAround(view, reach);
  }

  look(bearing: number, fov: number) {
    this.facing = { bearing, half: fov / 2 + 10 };
    // While a retry is due, turning around shouldn't use up the attempts.
    if (!this.loading && !this.retryTimer) void this.load();
  }

  stop() { this.stopped = true; clearTimeout(this.retryTimer); }

  /** Try only the tiles that failed. Everything already standing stays put. */
  retry() {
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    if (this.stopped || (!this.missed.length && this.bridges !== "missed")) return;
    if (this.bridges === "missed") this.bridges = "waiting";
    this.failed = false;
    this.waiting = [...this.missed, ...this.waiting].sort((a, b) => a.distance - b.distance);
    this.missed = [];
    if (!this.loading) void this.load();
  }

  /** Change which buildings have been built yet. New ones grow out of the ground. */
  show(stood: (id: string | null) => boolean) {
    this.stood = stood;
    const before = new Set(this.standing);
    const next = this.masses.filter((mass) => stood(mass.id));
    if (next.length === before.size && next.every((mass) => before.has(mass))) return;
    const now = performance.now();
    for (const mass of next) if (!before.has(mass)) { mass.born = now; this.born = now; }
    this.settle();
  }

  /** True while new buildings are still growing out of the ground. */
  growing(now: number) { return this.rise && now - this.born < RISE_MS; }

  /** True when a point's tile has been read and no building shape there carries its id. */
  shapeless(point: Viewpoint & { id: string }) {
    if (this.shaped.has(point.id)) return false;
    const { column, row } = tileAt(point);
    return this.read.has(`${Math.floor(column)}/${Math.floor(row)}`);
  }

  /**
   * Where a building without a linked shape stands on the skyline: null if it is too low to
   * matter or something nearer hides it.
   * Whatever stands right on its spot is ignored, since that is probably the building itself.
   */
  standIn(point: Viewpoint, height: number) {
    const { east, north } = metersFrom(this.view, point.lng, point.lat);
    const distance = Math.hypot(east, north), azimuth = Math.atan2(east, north) * DEG;
    if (distance < 60 || distance > RADIUS) return null;
    const slope = slopeOf(height, distance);
    if (slope < 0.03) return null;
    for (const mass of this.standing) {
      if (mass.near > distance - 60) break;
      if (mass.top < slope || mass.kind) continue;
      const middle = (mass.left + mass.right) / 2, at = middle + angleDifference(azimuth, middle);
      if (at >= mass.left && at <= mass.right && mass.walls.some((wall) => at >= wall.from && at <= wall.to && topAt(wall, at) > slope)) return null;
    }
    return { azimuth: wrap(azimuth), slope };
  }

  /**
   * What stands in front of a building that can't be seen: the shape rising highest across its middle.
   * Null when the building is in view, or hasn't loaded.
   */
  hiddenBy(id: string): Mass | null {
    const own = this.standing.filter((mass) => mass.id === id && !mass.kind);
    if (!own.length || own.some((mass) => this.visible.includes(mass))) return null;
    const target = own.reduce((a, b) => b.top > a.top ? b : a), middle = (target.left + target.right) / 2;
    let blocker: Mass | null = null, highest = 0;
    for (const mass of this.standing) {
      if (mass.near >= target.near) break;
      if (mass.kind) continue;
      const center = (mass.left + mass.right) / 2, at = center + angleDifference(middle, center);
      const top = Math.max(0, ...mass.walls.filter((wall) => at >= wall.from && at <= wall.to).map((wall) => topAt(wall, at)));
      if (top > highest) { highest = top; blocker = mass; }
    }
    return blocker;
  }

  private settle() {
    this.masses.sort((a, b) => a.near - b.near);
    this.standing = this.masses.filter((mass) => this.stood(mass.id));
    Object.assign(this, visibleMasses(this.standing));
    this.changed();
  }

  private takeBatch() {
    const { bearing, half } = this.facing;
    const batch = this.waiting.filter((tile) => tile.distance < TILE_REACH ||
      Math.abs(angleDifference(tile.azimuth, bearing)) < half + Math.asin(TILE_REACH / tile.distance) * DEG).slice(0, 6);
    this.waiting = this.waiting.filter((tile) => !batch.includes(tile));
    return batch;
  }

  private async load() {
    this.loading = true;
    if (this.bridges === "waiting") {
      this.bridges = "done";
      void loadBridges().then((parts) => {
        if (this.stopped) return;
        this.born = performance.now();
        for (const part of parts) {
          const mass = projectBridge(part, this.view);
          if (mass) { mass.born = this.born; this.masses.push(mass); }
        }
        this.settle();
      }).catch(() => { this.bridges = "missed"; if (!this.loading && !this.stopped) this.finish(); });
    }
    for (let batch = this.takeBatch(); batch.length && !this.stopped; batch = this.takeBatch()) {
      const layers = await Promise.allSettled(batch.map(({ x, y }) => cachedTile(x, y)));
      for (const [index, result] of layers.entries()) {
        if (this.stopped) return;
        if (result.status === "rejected") this.missed.push(batch[index]);
        else if (result.value) await this.add(result.value, batch[index]);
      }
      if (this.stopped) return;
      this.settle();
    }
    this.loading = false;
    if (!this.stopped) this.finish();
  }

  private finish() {
    if (!this.missed.length && this.bridges !== "missed") { this.tries = 0; this.failed = false; }
    else if (!this.retryTimer) {
      // The reader keeps a failed first request, so trying again needs a new one.
      archive = new PMTiles(NYC_BUILDINGS_PMTILES_URL);
      if (this.tries < RETRY_MS.length) this.retryTimer = setTimeout(() => this.retry(), RETRY_MS[this.tries++]);
      else this.failed = true;
    }
    this.changed();
  }

  private async add(layer: VectorTileLayer, tile: { x: number; y: number; distance: number }) {
    const added: Mass[] = [];
    let paused = performance.now();
    const nearest = Math.max(300, tile.distance - TILE_REACH);
    this.read.add(`${tile.x}/${tile.y}`);
    for (let index = 0; index < layer.length; index++) {
      if (index % 40 === 0 && performance.now() - paused > 6) {
        await breathe();
        if (this.stopped) return;
        paused = performance.now();
      }
      const feature = layer.feature(index);
      const height = Number(feature.properties.h);
      const own = mapFeatureId(feature.properties);
      if (own) this.shaped.add(own);
      // Skip anything that would be only a pixel or two tall from here.
      if (!(height >= 6) || height / nearest < 0.003) continue;
      const rings = feature.loadGeometry().map((ring) => ring.map((point): [number, number] => [
        (tile.x + point.x / layer.extent) / SIZE * 360 - 180,
        Math.atan(Math.sinh(Math.PI * (1 - 2 * (tile.y + point.y / layer.extent) / SIZE))) * DEG,
      ]));
      const mass = projectFootprint({
        rings: rings.slice(0, feature.type === 3 ? undefined : 0), height, base: Math.max(0, Number(feature.properties.mh) || 0),
        id: own ?? placeOf(feature.properties.bid),
      }, this.view);
      if (mass) added.push(mass);
    }
    if (!added.length) return;
    this.born = performance.now();
    for (const mass of added) { mass.born = this.born; this.masses.push(mass); }
  }
}

function mix(color: readonly number[], other: readonly number[], amount: number) {
  const channel = (index: number) => Math.round(color[index] + (other[index] - color[index]) * amount);
  return `rgb(${channel(0)} ${channel(1)} ${channel(2)})`;
}
const HAZE = [196, 228, 250], SHADE = [18, 34, 74], WHITE = [255, 255, 255];
function parseHex(hex: string) { return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)); }

function color(known: string | undefined) { return known ? parseHex(known) : WHITE; }
function hazeOf(mass: Mass) { return Math.min(mass.near / 9000, 1) ** 0.7; }
function fadeOf(mass: Mass, marked: boolean, known: boolean) { return marked ? 0 : hazeOf(mass) * (known ? 0.55 : 0.8); }

function prepare(canvas: HTMLCanvasElement, frame: Frame) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(frame.width * ratio), height = Math.round(frame.height * ratio);
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  const context = canvas.getContext("2d");
  context?.setTransform(ratio, 0, 0, ratio, 0, 0);
  context?.clearRect(0, 0, frame.width, frame.height);
  return context;
}

type Paint = { colors: Map<string, string>; active: string | null; hover: string | null; now: number; rise: boolean; windows?: boolean };

const FLOOR = 4, BAY = 4.5, WINDOWS_WITHIN = 450;

/** Rows of windows, so a nearby wall reads as a building and not a slab. Only a sketch: every building gets the same ones. */
function drawWindows(context: CanvasRenderingContext2D, mass: Mass, frame: Frame, x: (azimuth: number) => number, y: (slope: number) => number, light: boolean) {
  context.save();
  context.lineCap = "butt";
  for (const { from, to, away, along, base } of mass.walls) {
    const left = x(from), right = x(to), wide = right - left;
    if (!away || !along || right < 0 || left > frame.width || wide < 3) continue;
    const middle = (away[0] + away[1]) / 2, floor = FLOOR / middle * frame.scale * DEG;
    if (floor < 5) continue;
    const bay = wide / Math.max(0.01, Math.abs(along[1] - along[0])) * BAY;
    // Seen almost edge on, the windows run together.
    const fine = bay > 5;
    context.strokeStyle = light ? `rgb(18 34 74 / ${fine ? 0.2 : 0.1})` : `rgb(255 255 255 / ${fine ? 0.34 : 0.16})`;
    context.lineWidth = floor * 0.5;
    context.setLineDash(fine ? [bay * 0.56, bay * 0.44] : []);
    context.lineDashOffset = fine ? (Math.min(along[0], along[1]) === along[0] ? along[0] : -along[0]) / BAY * bay - bay * 0.22 : 0;
    const bottom = base[0] * away[0] + EYE;
    const lowest = Math.max(bottom + 2.6, (frame.horizon - frame.height) / frame.scale / DEG * middle);
    // Up close the rows slant, and each needs its own tilt to keep the window sides upright.
    const steep = fine && Math.abs(y((mass.height - EYE) / away[0]) - y((mass.height - EYE) / away[1])) > wide * 0.08;
    context.beginPath();
    for (let level = Math.max(0, Math.floor((lowest - bottom - 2.6) / FLOOR)); ; level++) {
      const up = bottom + 2.6 + level * FLOOR;
      if (up > mass.height - 1.5) break;
      const l = y((up - EYE) / away[0]), r = y((up - EYE) / away[1]);
      if (l < -floor && r < -floor) break;
      if (steep) {
        context.save();
        context.transform(1, (r - l) / wide, 0, 1, left, l);
        context.beginPath(); context.moveTo(0, 0); context.lineTo(wide, 0); context.stroke();
        context.restore();
      } else { context.moveTo(left, l); context.lineTo(right, r); }
    }
    if (!steep) context.stroke();
  }
  context.restore();
}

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
    const haze = hazeOf(mass);
    const known = mass.id ? paint.colors.get(mass.id) : undefined;
    const marked = mass.id !== null && (mass.id === paint.active || mass.id === paint.hover);
    // Wall colors only change when a building is picked, so they are kept between frames.
    const key = `${known}${marked}`;
    if (mass.fills?.key !== key) {
      const fade = fadeOf(mass, marked, Boolean(known));
      mass.fills = { key, colors: mass.walls.map((wall) => {
        const shade = (1 - wall.tone) * (known ? 0.32 : 0.2);
        return mix(color(known).map((channel, index) => channel + (SHADE[index] - channel) * shade), HAZE, fade);
      }) };
    }
    if (mass.kind === "cable") {
      // The main cable, with one hanger down to the deck.
      const [wall] = mass.walls;
      context.strokeStyle = mix(marked ? color(known) : SHADE, HAZE, fadeOf(mass, marked, true));
      context.lineWidth = marked ? 3.5 : 2;
      context.beginPath();
      context.moveTo(x(wall.from), y(wall.top[0])); context.lineTo(x(wall.to), y(wall.top[1]));
      context.stroke();
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(x(wall.from), y(wall.top[0])); context.lineTo(x(wall.from), y(wall.base[0]));
      context.stroke();
      continue;
    }
    if (mass.under) {
      context.fillStyle = mix(color(known).map((channel, index) => channel + (SHADE[index] - channel) * 0.55), HAZE, fadeOf(mass, marked, true));
      context.beginPath();
      for (const corner of mass.under) context.lineTo(x(corner.azimuth), y(corner.slope));
      context.fill();
    }
    for (const [index, wall] of mass.walls.entries()) {
      const from = x(wall.from), to = x(wall.to);
      context.fillStyle = mass.fills.colors[index];
      context.beginPath();
      context.moveTo(from, y(wall.top[0])); context.lineTo(to + 0.6, y(wall.top[1]));
      context.lineTo(to + 0.6, y(wall.base[1]) + 1); context.lineTo(from, y(wall.base[0]) + 1);
      context.fill();
    }
    if (paint.windows && !mass.kind && !mass.id?.startsWith("bridge:") && mass.near < WINDOWS_WITHIN) drawWindows(context, mass, frame, x, y, !known);
    // Ink outline, lighter with distance.
    if (half < 1.5 && !marked) continue;
    context.strokeStyle = marked ? "#12224a" : `rgb(18 34 74 / ${(known ? 0.95 : 0.5) * (1 - haze * 0.65)})`;
    context.lineWidth = marked ? 3.5 : known ? 1.7 : 1;
    context.beginPath();
    for (const wall of mass.walls) {
      context.moveTo(x(wall.from), y(wall.top[0])); context.lineTo(x(wall.to), y(wall.top[1]));
      if (mass.kind === "deck") { context.moveTo(x(wall.from), y(wall.base[0])); context.lineTo(x(wall.to), y(wall.base[1])); continue; }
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
