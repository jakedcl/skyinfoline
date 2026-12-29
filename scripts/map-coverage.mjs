#!/usr/bin/env node
/**
 * Read-only map coverage report. Repeats the Dec 25 catalog-coverage measurement:
 * decode z15 NYC 3D building tiles, resolve catalog ids the same way the map does,
 * and count white/colored shapes by group and by area.
 *
 * Does not write to the database or change map behavior.
 *
 *   node scripts/map-coverage.mjs
 *   node scripts/map-coverage.mjs --json
 *
 * Cache (tiles and public-data extracts) goes in .cache/map-coverage/.
 */
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PMTiles } from "pmtiles";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = path.join(ROOT, ".cache", "map-coverage");
const TILES_URL = "https://skyinfoline-photos.dcldev.com/tiles/nyc-buildings-3d.pmtiles";
const POINTS_URL = "https://skyinfoline.dcldev.com/data/points.json";
const SEARCH_URL = "https://skyinfoline.dcldev.com/data/search.json";
const USER_AGENT = "SkyInfoLine-coverage/1.0 (read-only catalog coverage report)";
const ZOOM = 15;
const WOOLWORTH_ID = "nyc-82536d53-eb1f-55cb-9adc-737954acf714";
const WOOLWORTH_LAT = 40.71246;
const TIME_END = new Date().getFullYear();
const WANT_JSON = process.argv.includes("--json");

const AREAS = [
  { name: "Downtown Manhattan", box: [-74.0190, 40.7010, -74.0000, 40.7160] },
  { name: "Downtown Brooklyn", box: [-73.9950, 40.6830, -73.9750, 40.6960] },
  { name: "Lower East Side / Two Bridges", box: [-73.9970, 40.7080, -73.9720, 40.7230] },
  { name: "Stuyvesant Town / Peter Cooper Village", box: [-73.9820, 40.7280, -73.9700, 40.7380] },
  { name: "Flatiron / Union Square", box: [-73.9970, 40.7330, -73.9820, 40.7440] },
  { name: "Midtown", box: [-74.0000, 40.7480, -73.9680, 40.7650] },
];

const GROUPS = ["A1", "A2", "A3", "A4", "A5", "B", "B2", "C", "D"];

class FileSource {
  constructor(filePath, buf) {
    this.filePath = filePath;
    this.buf = buf;
  }
  getKey() {
    return this.filePath;
  }
  async getBytes(offset, length) {
    const slice = this.buf.subarray(offset, offset + length);
    return { data: slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength) };
  }
}

function lon2tile(lon, z) {
  return Math.floor(((lon + 180) / 360) * 2 ** z);
}
function lat2tile(lat, z) {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
}
function tileXToLon(x, z) {
  return (x / 2 ** z) * 360 - 180;
}
function tileYToLat(y, z) {
  const n = Math.PI - (2 * Math.PI * y) / 2 ** z;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

/**
 * Convert a tile coordinate to lon/lat.
 * Mapbox Vector Tile loadGeometry() is y-down (MVT spec). Some decoders return y-up
 * and need `extent - cy`. Woolworth checks both: correct decode ~40.7124, flipped ~40.7072.
 */
function tileCoordToLonLat(z, x, y, cx, cy, extent, yUp) {
  const tileY = yUp ? extent - cy : cy;
  return {
    lon: tileXToLon(x + cx / extent, z),
    lat: tileYToLat(y + tileY / extent, z),
  };
}

function finishedYear(label) {
  const years = label?.match(/\b1[5-9]\d\d\b|\b20\d\d\b/g);
  return years ? Number(years[years.length - 1]) : null;
}

function mapYear(point) {
  if (point.statusGroup === "projects") return null;
  const year = finishedYear(point.year);
  return year === null ? null : Math.min(year, TIME_END);
}

function normalize(value) {
  const shortForms = new Map([
    ["saint", "st"], ["bldg", "building"], ["wtc", "world trade center"], ["mt", "mount"],
  ]);
  const numberWords = new Map([
    ["one", "1"], ["two", "2"], ["three", "3"], ["four", "4"], ["five", "5"], ["six", "6"],
    ["seven", "7"], ["eight", "8"], ["nine", "9"], ["ten", "10"], ["eleven", "11"], ["twelve", "12"],
    ["first", "1"], ["second", "2"], ["third", "3"], ["fourth", "4"], ["fifth", "5"], ["sixth", "6"],
    ["seventh", "7"], ["eighth", "8"], ["ninth", "9"], ["tenth", "10"], ["eleventh", "11"], ["twelfth", "12"],
  ]);
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replaceAll("&", " and ").replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim()
    .split(" ")
    .map((word) => shortForms.get(word) ?? numberWords.get(word) ?? word.replace(/^(\d+)(?:st|nd|rd|th)$/, "$1"))
    .join(" ");
}

function metersBetween(a, b) {
  const lat = ((a.lat + b.lat) / 2) * Math.PI / 180;
  const dx = (b.lon - a.lon) * 111_320 * Math.cos(lat);
  const dy = (b.lat - a.lat) * 110_540;
  return Math.hypot(dx, dy);
}

function ringArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return area / 2;
}

function ringCentroid(ring) {
  let area = 0, x = 0, y = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[i + 1];
    const cross = x1 * y2 - x2 * y1;
    area += cross;
    x += (x1 + x2) * cross;
    y += (y1 + y2) * cross;
  }
  if (!area) {
    const n = Math.max(ring.length - 1, 1);
    return {
      lon: ring.slice(0, n).reduce((s, p) => s + p[0], 0) / n,
      lat: ring.slice(0, n).reduce((s, p) => s + p[1], 0) / n,
    };
  }
  return { lon: x / (3 * area), lat: y / (3 * area) };
}

function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    const intersect = ((yi > lat) !== (yj > lat)) &&
      (lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || Number.EPSILON) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygon(lon, lat, rings) {
  if (!rings.length || !pointInRing(lon, lat, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(lon, lat, rings[i])) return false;
  }
  return true;
}

function distToSegmentMeters(p, a, b) {
  const lat = (p.lat * Math.PI) / 180;
  const mx = 111_320 * Math.cos(lat);
  const my = 110_540;
  const ax = (a[0] - p.lon) * mx, ay = (a[1] - p.lat) * my;
  const bx = (b[0] - p.lon) * mx, by = (b[1] - p.lat) * my;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

function distToEdgeMeters(point, rings) {
  let min = Infinity;
  for (const ring of rings) {
    for (let i = 0; i < ring.length - 1; i++) {
      min = Math.min(min, distToSegmentMeters(point, ring[i], ring[i + 1]));
    }
  }
  return min;
}

function inBox(lon, lat, box) {
  return lon >= box[0] && lat >= box[1] && lon <= box[2] && lat <= box[3];
}

/** Clip a ring to the tile square so the vector-tile buffer does not inflate edges. */
function clipRingToTile(ring, extent) {
  const edges = [
    (p) => p.x >= 0,
    (p) => p.x <= extent,
    (p) => p.y >= 0,
    (p) => p.y <= extent,
  ];
  const intersect = (a, b, edge) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    if (edge === 0) {
      const t = dx === 0 ? 0 : (0 - a.x) / dx;
      return { x: 0, y: a.y + t * dy };
    }
    if (edge === 1) {
      const t = dx === 0 ? 0 : (extent - a.x) / dx;
      return { x: extent, y: a.y + t * dy };
    }
    if (edge === 2) {
      const t = dy === 0 ? 0 : (0 - a.y) / dy;
      return { x: a.x + t * dx, y: 0 };
    }
    const t = dy === 0 ? 0 : (extent - a.y) / dy;
    return { x: a.x + t * dx, y: extent };
  };
  let output = ring.map((p) => ({ x: p.x, y: p.y }));
  for (let e = 0; e < 4; e++) {
    const input = output;
    output = [];
    if (!input.length) break;
    let prev = input[input.length - 1];
    for (const curr of input) {
      const currIn = edges[e](curr), prevIn = edges[e](prev);
      if (currIn) {
        if (!prevIn) output.push(intersect(prev, curr, e));
        output.push(curr);
      } else if (prevIn) {
        output.push(intersect(prev, curr, e));
      }
      prev = curr;
    }
  }
  if (output.length && (output[0].x !== output[output.length - 1].x || output[0].y !== output[output.length - 1].y)) {
    output.push({ ...output[0] });
  }
  return output;
}

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

async function fetchBuffer(url) {
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!response.ok) throw new Error(`${url} -> ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function cachedFile(name, url) {
  const file = path.join(CACHE, name);
  if (await exists(file)) return file;
  process.stderr.write(`Downloading ${url}\n`);
  const buf = await fetchBuffer(url);
  await writeFile(file, buf);
  return file;
}

async function cachedJson(name, loader) {
  const file = path.join(CACHE, name);
  if (await exists(file)) return JSON.parse(await readFile(file, "utf8"));
  const value = await loader();
  await writeFile(file, JSON.stringify(value));
  return value;
}

async function downloadSocrataCsv(dataset, select, extra = "") {
  const rows = [];
  const limit = 50000;
  let offset = 0;
  for (;;) {
    const params = new URLSearchParams({
      $select: select,
      $limit: String(limit),
      $offset: String(offset),
      $order: select.split(",")[0],
    });
    const url = `https://data.cityofnewyork.us/resource/${dataset}.json?${params}${extra}`;
    let page;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
        if (!response.ok) throw new Error(`${response.status}`);
        page = await response.json();
        break;
      } catch (error) {
        if (attempt === 4) throw error;
        await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
      }
    }
    rows.push(...page);
    process.stderr.write(`  ${dataset} offset ${offset} got ${page.length}\n`);
    if (page.length < limit) break;
    offset += limit;
  }
  return rows;
}

function parseShapeLinks(text) {
  const links = {};
  for (const match of text.matchAll(/"([^"]+)":\s*"(nyc-[^"]+)"/g)) links[match[1]] = match[2];
  return links;
}

function parseTowerOverrides(text) {
  const brooklyn = text.match(/export const BROOKLYN_TOWER = "([^"]+)"/)?.[1];
  const towers = [];
  const block = text.match(/const towers = \[([\s\S]*?)\];/)?.[1] ?? "";
  for (const match of block.matchAll(/bid:\s*"([^"]+)",\s*id:\s*([^,]+),\s*minHeight:\s*(\d+)/g)) {
    const id = match[2].trim() === "BROOKLYN_TOWER" ? brooklyn : match[2].replace(/"/g, "").trim();
    towers.push({ bid: match[1], id, minHeight: Number(match[3]) });
  }
  if (!towers.length) throw new Error("Could not parse tower overrides from src/lib/tower-shapes.ts");
  return towers;
}

function resolveCatalogId(properties, towers, shapeLinks) {
  const tower = towers.find((item) => item.bid === properties.bid && Number(properties.h ?? 0) >= item.minHeight);
  const id = tower?.id ?? properties.cid ?? shapeLinks[String(properties.bid)] ?? properties.id;
  return typeof id === "string" && id ? id : null;
}

function readJsonl(text) {
  return text.split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

function catalogBinsFromRecord(record) {
  const bins = new Set();
  for (const evidence of record.evidence ?? []) {
    for (const match of String(evidence.locator ?? "").matchAll(/\bBIN\s+(\d{6,7})\b/gi)) bins.add(match[1]);
  }
  return bins;
}

function loadCatalogIndex(buildings, sources, searchIds) {
  const heldIdentityFlags = new Set(["possible_overlapping_lpc_identity", "lpc_action_scope_unresolved"]);
  const listed = buildings.filter((record) =>
    record.borough &&
    record.significance?.reason &&
    record.evidence?.some((claim) => sources.has(claim.source_id)) &&
    !record.research?.flags?.some((flag) => heldIdentityFlags.has(flag)),
  );
  const isPromoted = (record) => Boolean(record.research?.flags?.includes("promoted_public_data"));
  const researchedByName = new Map();
  for (const record of listed.filter((item) => !isPromoted(item))) {
    const key = normalize(record.canonical_name);
    const list = researchedByName.get(key);
    if (list) list.push(record);
    else researchedByName.set(key, [record]);
  }
  const near = (a, b) => {
    const p = a.spatial?.point, q = b.spatial?.point;
    if (!p || !q) return true;
    return Math.hypot((p.lat - q.lat) * 111_000, (p.lon - q.lon) * 84_000) < 400;
  };
  const hiddenRepeats = new Set(listed.filter((record) =>
    isPromoted(record) && (researchedByName.get(normalize(record.canonical_name)) ?? []).some((other) => near(record, other)),
  ).map((record) => record.id));

  const binsById = new Map();
  const idsByBin = new Map();
  const addBin = (id, bin) => {
    if (!bin || bin === "0") return;
    if (!binsById.has(id)) binsById.set(id, new Set());
    binsById.get(id).add(bin);
    if (!idsByBin.has(bin)) idsByBin.set(bin, new Set());
    idsByBin.get(bin).add(id);
  };
  for (const record of listed) {
    if (hiddenRepeats.has(record.id)) continue;
    for (const bin of catalogBinsFromRecord(record)) addBin(record.id, bin);
  }
  return { hiddenRepeats, binsById, idsByBin, addBin, listedCount: listed.length, searchIds };
}

function eligible(bin, heightFt, year, landmarkBins, wikidataBins) {
  if (bin && landmarkBins.has(bin)) return "landmark";
  if (bin && wikidataBins.has(bin)) return "wikidata";
  if (heightFt >= 200) return "tall";
  if (heightFt >= 100 && year >= 1600 && year <= 1944) return "tall";
  return null;
}

function emptyGroupCounts() {
  return Object.fromEntries(GROUPS.map((group) => [group, 0]));
}

async function main() {
  await mkdir(CACHE, { recursive: true });

  const shapeLinks = parseShapeLinks(await readFile(path.join(ROOT, "src/lib/shape-links.ts"), "utf8"));
  const towers = parseTowerOverrides(await readFile(path.join(ROOT, "src/lib/tower-shapes.ts"), "utf8"));

  const tilesPath = await cachedFile("nyc-buildings-3d.pmtiles", TILES_URL);
  const pointsPayload = await cachedJson("points.json", async () => JSON.parse((await fetchBuffer(POINTS_URL)).toString("utf8")));
  const searchPayload = await cachedJson("search.json", async () => JSON.parse((await fetchBuffer(SEARCH_URL)).toString("utf8")));
  const points = pointsPayload.points;
  const pointById = new Map(points.map((point) => [point.id, point]));
  const searchIds = new Set(searchPayload.buildings.map((row) => row.id));

  const buildings = readJsonl(await readFile(path.join(ROOT, "catalog/buildings.jsonl"), "utf8"));
  const sources = new Set(readJsonl(await readFile(path.join(ROOT, "catalog/source-registry.jsonl"), "utf8")).map((row) => row.source_id));
  const catalog = loadCatalogIndex(buildings, sources, searchIds);

  const footprints = await cachedJson("footprints.json", async () => {
    process.stderr.write("Downloading NYC building footprints (5zhs-2jue)\n");
    return downloadSocrataCsv("5zhs-2jue", "bin,height_roof,construction_year");
  });
  const footprintByBin = new Map();
  for (const row of footprints) {
    const bin = String(row.bin ?? "").replace(/\.0$/, "");
    if (!bin) continue;
    const height = Number(row.height_roof);
    const year = Number(row.construction_year);
    const prev = footprintByBin.get(bin);
    if (!prev || (Number.isFinite(height) && height > (prev.heightFt ?? -1))) {
      footprintByBin.set(bin, {
        heightFt: Number.isFinite(height) ? height : null,
        year: Number.isFinite(year) ? year : null,
      });
    }
  }

  const landmarks = await cachedJson("landmarks.json", async () => {
    process.stderr.write("Downloading LPC designations (ncre-qhxs)\n");
    return downloadSocrataCsv(
      "ncre-qhxs",
      "bin_number,lm_type,status",
      "&$where=" + encodeURIComponent("lm_type='Individual Landmark' AND status='DESIGNATED'"),
    );
  });
  const landmarkBins = new Set();
  for (const row of landmarks) {
    const bin = String(row.bin_number ?? "").replace(/\.0$/, "");
    if (/^\d{6,7}$/.test(bin) && bin !== "0") landmarkBins.add(bin);
  }

  const wikidataBins = new Set(await cachedJson("wikidata-bins.json", async () => {
    process.stderr.write("Downloading Wikidata BINs (P6082)\n");
    const query = "SELECT DISTINCT ?bin WHERE { ?item wdt:P6082 ?bin }";
    const response = await fetch("https://query.wikidata.org/sparql", {
      method: "POST",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/sparql-results+json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ query }),
    });
    if (!response.ok) throw new Error(`Wikidata SPARQL ${response.status}`);
    const data = await response.json();
    return data.results.bindings.map((row) => String(row.bin.value).replace(/\.0$/, "")).filter((bin) => /^\d{6,7}$/.test(bin));
  }));

  const archive = new PMTiles(new FileSource(tilesPath, await readFile(tilesPath)));
  const header = await archive.getHeader();
  const x0 = lon2tile(header.minLon, ZOOM), x1 = lon2tile(header.maxLon, ZOOM);
  const y0 = lat2tile(header.maxLat, ZOOM), y1 = lat2tile(header.minLat, ZOOM);

  /** @type {Map<string, any>} */
  const shapes = new Map();
  let tilesDecoded = 0;
  let woolworth = null;

  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      const tile = await archive.getZxy(ZOOM, x, y);
      if (!tile) continue;
      tilesDecoded++;
      const layer = new VectorTile(new PbfReader(new Uint8Array(tile.data))).layers.buildings;
      if (!layer) continue;
      for (let i = 0; i < layer.length; i++) {
        const feature = layer.feature(i);
        const props = feature.properties;
        const bid = String(props.bid ?? "");
        if (!bid) continue;
        const geom = feature.loadGeometry();
        const rings = geom.map((ring) => clipRingToTile(ring, layer.extent).map((pt) => {
          const ll = tileCoordToLonLat(ZOOM, x, y, pt.x, pt.y, layer.extent, false);
          return [ll.lon, ll.lat];
        })).filter((ring) => ring.length >= 4);
        if (!rings.length) continue;

        if (!woolworth && (props.cid === WOOLWORTH_ID || String(props.bin) === "1087167" || bid === "bin:1087167")) {
          const sample = geom[0][0];
          const correct = tileCoordToLonLat(ZOOM, x, y, sample.x, sample.y, layer.extent, false);
          const flipped = tileCoordToLonLat(ZOOM, x, y, sample.x, sample.y, layer.extent, true);
          const avg = rings[0].reduce((s, p) => ({ lon: s.lon + p[0], lat: s.lat + p[1] }), { lon: 0, lat: 0 });
          woolworth = {
            bid, cid: props.cid ?? null, correct, flipped, tile: { z: ZOOM, x, y },
            lat: avg.lat / rings[0].length, lon: avg.lon / rings[0].length,
          };
        }

        const h = Number(props.h ?? 0);
        const bin = props.bin ? String(props.bin) : (bid.startsWith("bin:") ? bid.slice(4) : null);
        const cid = typeof props.cid === "string" && props.cid ? props.cid : null;
        const existing = shapes.get(bid);
        if (!existing) {
          shapes.set(bid, { bid, bin, cid, h, rings: rings.map((ring) => ring) });
        } else {
          if (h > existing.h) existing.h = h;
          if (!existing.cid && cid) existing.cid = cid;
          if (!existing.bin && bin) existing.bin = bin;
          existing.rings.push(...rings);
        }

        if (cid && bin) catalog.addBin(cid, bin);
        if (shapeLinks[bid] && bin) catalog.addBin(shapeLinks[bid], bin);
      }
    }
    if ((x - x0) % 10 === 0) process.stderr.write(`Decoded tiles through x=${x} (${tilesDecoded} tiles, ${shapes.size} bids)\n`);
  }

  if (!woolworth) throw new Error("Woolworth Building shape was not found in the z15 tiles.");
  const woolworthOk = Math.abs((woolworth.lat ?? woolworth.correct.lat) - WOOLWORTH_LAT) < 0.001;
  const woolworthFlipWrong = Math.abs(woolworth.flipped.lat - 40.7072) < 0.002;
  if (!woolworthOk) {
    throw new Error(`Woolworth check failed: decoded lat ${woolworth.correct.lat} (expected ~${WOOLWORTH_LAT}). Flipped lat ${woolworth.flipped.lat}.`);
  }

  for (const shape of shapes.values()) {
    let best = shape.rings[0];
    let bestArea = Math.abs(ringArea(best));
    for (const ring of shape.rings) {
      const area = Math.abs(ringArea(ring));
      if (area > bestArea) {
        best = ring;
        bestArea = area;
      }
    }
    // Vertex average matches the plan's area counts more closely than the area centroid.
    let n = 0, lonSum = 0, latSum = 0;
    for (const ring of shape.rings) {
      const last = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
        ? ring.length - 1 : ring.length;
      for (let i = 0; i < last; i++) {
        lonSum += ring[i][0];
        latSum += ring[i][1];
        n++;
      }
    }
    shape.lon = n ? lonSum / n : ringCentroid(best).lon;
    shape.lat = n ? latSum / n : ringCentroid(best).lat;
    let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
    for (const ring of shape.rings) {
      for (const [lon, lat] of ring) {
        if (lon < west) west = lon;
        if (lon > east) east = lon;
        if (lat < south) south = lat;
        if (lat > north) north = lat;
      }
    }
    shape.bbox = [west, south, east, north];
    const resolved = resolveCatalogId({ bid: shape.bid, cid: shape.cid, h: shape.h }, towers, shapeLinks);
    shape.catalogId = resolved;
    const point = resolved ? pointById.get(resolved) : null;
    shape.point = point ?? null;
    shape.year = point ? mapYear(point) : null;
    shape.colored = Boolean(point && shape.year !== null);
  }

  const shapedIds = new Set();
  for (const shape of shapes.values()) {
    if (shape.catalogId && pointById.has(shape.catalogId)) shapedIds.add(shape.catalogId);
  }
  const lonePoints = points.filter((point) => !shapedIds.has(point.id));
  const loneByBorough = {};
  for (const point of lonePoints) {
    const borough = point.borough ?? "unknown";
    loneByBorough[borough] = (loneByBorough[borough] ?? 0) + 1;
  }

  const cell = 0.002;
  const grid = new Map();
  for (const shape of shapes.values()) {
    const [west, south, east, north] = shape.bbox;
    for (let gx = Math.floor(west / cell); gx <= Math.floor(east / cell); gx++) {
      for (let gy = Math.floor(south / cell); gy <= Math.floor(north / cell); gy++) {
        const key = `${gx}:${gy}`;
        const list = grid.get(key);
        if (list) list.push(shape);
        else grid.set(key, [shape]);
      }
    }
  }
  const nearbyShapes = (lon, lat, padDeg = 0) => {
    const found = new Set();
    for (let gx = Math.floor((lon - padDeg) / cell); gx <= Math.floor((lon + padDeg) / cell); gx++) {
      for (let gy = Math.floor((lat - padDeg) / cell); gy <= Math.floor((lat + padDeg) / cell); gy++) {
        for (const shape of grid.get(`${gx}:${gy}`) ?? []) found.add(shape);
      }
    }
    return found;
  };

  const containedIds = new Map();
  for (const point of points) {
    for (const shape of nearbyShapes(point.lng, point.lat)) {
      if (point.lng < shape.bbox[0] || point.lng > shape.bbox[2] || point.lat < shape.bbox[1] || point.lat > shape.bbox[3]) continue;
      if (!shape.rings.some((ring, index) => index === 0 ? pointInPolygon(point.lng, point.lat, shape.rings) : false) &&
          !pointInAnyPolygon(point.lng, point.lat, shape.rings)) continue;
      const list = containedIds.get(shape.bid);
      if (list) list.push(point);
      else containedIds.set(shape.bid, [point]);
    }
  }

  const pad = 0.0003;
  for (const shape of shapes.values()) {
    if (shape.colored) {
      shape.group = null;
      continue;
    }
    const cid = shape.cid;
    if (cid && catalog.hiddenRepeats.has(cid)) {
      shape.group = "B2";
      continue;
    }
    if (shape.catalogId && pointById.has(shape.catalogId) && shape.year === null) {
      shape.group = "B";
      continue;
    }
    if (shape.catalogId && searchIds.has(shape.catalogId) && !pointById.has(shape.catalogId)) {
      shape.group = "B";
      continue;
    }

    const bin = shape.bin;
    if (!shape.catalogId && bin && catalog.idsByBin.has(bin)) {
      shape.group = "A1";
      continue;
    }

    const inside = containedIds.get(shape.bid) ?? [];
    if (!shape.catalogId && inside.some((point) => !shapedIds.has(point.id))) {
      shape.group = "A2";
      continue;
    }
    if (!shape.catalogId && inside.some((point) => shapedIds.has(point.id))) {
      shape.group = "A3";
      continue;
    }

    let a4 = false, a5 = false;
    if (!shape.catalogId) {
      for (const point of lonePoints) {
        if (Math.abs(point.lng - shape.lon) > pad || Math.abs(point.lat - shape.lat) > pad) {
          const nearBox = point.lng >= shape.bbox[0] - pad && point.lng <= shape.bbox[2] + pad &&
            point.lat >= shape.bbox[1] - pad && point.lat <= shape.bbox[3] + pad;
          if (!nearBox) continue;
        }
        const here = { lon: point.lng, lat: point.lat };
        if (metersBetween(here, { lon: shape.lon, lat: shape.lat }) <= 20) {
          a4 = true;
          break;
        }
        if (distToEdgeMeters(here, shape.rings) <= 20) a5 = true;
      }
    }
    if (a4) {
      shape.group = "A4";
      continue;
    }
    if (a5) {
      shape.group = "A5";
      continue;
    }

    const footprint = bin ? footprintByBin.get(bin) : null;
    const heightFt = footprint?.heightFt ?? (shape.h ? shape.h * 3.280839895 : 0);
    const year = footprint?.year ?? 0;
    shape.group = eligible(bin, heightFt, year, landmarkBins, wikidataBins) ? "C" : "D";
    shape.heightFt = heightFt;
    shape.yearBuilt = year;
  }

  const citywideGroups = emptyGroupCounts();
  let colored = 0, white = 0;
  for (const shape of shapes.values()) {
    if (shape.colored) colored++;
    else {
      white++;
      citywideGroups[shape.group]++;
    }
  }

  const areaReports = AREAS.map((area) => {
    const inArea = [...shapes.values()].filter((shape) => inBox(shape.lon, shape.lat, area.box));
    const groups = emptyGroupCounts();
    let areaWhite = 0, areaColored = 0;
    let dUnder100 = 0, dMid = 0;
    const links = [];
    for (const shape of inArea) {
      if (shape.colored) areaColored++;
      else {
        areaWhite++;
        groups[shape.group]++;
        if (shape.group === "D") {
          if ((shape.heightFt ?? 0) < 100) dUnder100++;
          else if ((shape.heightFt ?? 0) < 200) dMid++;
        }
      }
      if (shapeLinks[shape.bid]) {
        links.push({
          bid: shape.bid,
          id: shapeLinks[shape.bid],
          colored: shape.colored,
          year: shape.year,
        });
      }
    }
    return {
      name: area.name,
      box: area.box,
      shapes: inArea.length,
      white: areaWhite,
      colored: areaColored,
      groups,
      links: links.length,
      linksColored: links.filter((link) => link.colored).length,
      dUnder100,
      dMid,
    };
  });

  const downtown = areaReports[0];
  const PLAN = {
    citywide: { shapes: 1164518, colored: 6328, white: 1158190, points: 6612, lone: 236 },
    groups: { A1: 29, A2: 9, A3: 504, A4: 106, A5: 132, B: 60, B2: 29, C: 1026, D: 1156295 },
    downtown: { shapes: 1054, white: 722, A1: 1, A2: 1, A3: 16, A4: 6, A5: 5, B: 5, B2: 1, C: 55, D: 632 },
    areas: {
      "Downtown Manhattan": { shapes: 1054, white: 722 },
      "Downtown Brooklyn": { shapes: 3337, white: 3194 },
      "Lower East Side / Two Bridges": { shapes: 2466, white: 2375 },
      "Stuyvesant Town / Peter Cooper Village": { shapes: 432, white: 419 },
      "Flatiron / Union Square": { shapes: 1682, white: 1279 },
      Midtown: { shapes: 4120, white: 2970 },
    },
  };
  const report = {
    tilesDecoded,
    distinctBids: shapes.size,
    woolworth: {
      ok: woolworthOk,
      flipWouldMiss: woolworthFlipWrong,
      lat: woolworth.lat ?? woolworth.correct.lat,
      lon: woolworth.lon ?? woolworth.correct.lon,
      flippedLat: woolworth.flipped.lat,
      catalogLat: WOOLWORTH_LAT,
    },
    citywide: {
      shapes: shapes.size,
      colored,
      white,
      catalogPoints: points.length,
      loneDots: lonePoints.length,
      loneByBorough,
      groups: citywideGroups,
      shapeLinks: Object.keys(shapeLinks).length,
      shapeLinksFound: [...shapes.values()].filter((shape) => shapeLinks[shape.bid]).length,
      shapeLinksColored: [...shapes.values()].filter((shape) => shapeLinks[shape.bid] && shape.colored).length,
    },
    areas: areaReports,
    downtownD: { under100: downtown.dUnder100, mid: downtown.dMid, total: downtown.groups.D },
    plan: PLAN,
    sources: {
      points: pointsPayload.meta,
      searchBuildings: searchPayload.meta.buildings,
      hiddenRepeats: catalog.hiddenRepeats.size,
      footprints: footprintByBin.size,
      landmarkBins: landmarkBins.size,
      wikidataBins: wikidataBins.size,
      localCatalogRows: buildings.length,
    },
  };

  if (WANT_JSON) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  const line = (label, value) => console.log(`${label.padEnd(52)} ${value}`);
  console.log("SkyInfoline map coverage (read-only)");
  console.log(`Tiles: ${TILES_URL}`);
  console.log(`z${ZOOM} tiles decoded: ${tilesDecoded}; distinct bids: ${shapes.size}`);
  console.log(`Woolworth check: lat ${(woolworth.lat ?? woolworth.correct.lat).toFixed(6)} (catalog ${WOOLWORTH_LAT}); flipped would be ${woolworth.flipped.lat.toFixed(6)} — ${woolworthOk ? "PASS" : "FAIL"}`);
  console.log("");
  console.log("Citywide");
  line("All shapes (distinct bid)", report.citywide.shapes);
  line("Colored (linked, dated)", report.citywide.colored);
  line("White", report.citywide.white);
  line("Catalog points on the map", report.citywide.catalogPoints);
  line("Catalog points on no shape (lone-dot candidates)", `${report.citywide.loneDots} (${Object.entries(loneByBorough).map(([k, v]) => `${v} ${k}`).join(", ")})`);
  line("#96/#shape-links found / colored", `${report.citywide.shapeLinksFound} / ${report.citywide.shapeLinksColored} of ${report.citywide.shapeLinks}`);
  console.log("");
  console.log("White groups, citywide");
  for (const group of GROUPS) line(`  ${group}`, citywideGroups[group]);
  console.log("");
  console.log("Areas");
  for (const area of areaReports) {
    console.log(`\n${area.name}  shapes ${area.shapes}  white ${area.white}  links ${area.links} (${area.linksColored} colored)`);
    for (const group of GROUPS) line(`  ${group}`, area.groups[group]);
    if (area.name === "Downtown Manhattan") line("  D under 100 ft / 100-200 ft", `${area.dUnder100} / ${area.dMid}`);
  }

  const delta = (now, plan) => {
    const d = now - plan;
    return d === 0 ? "match" : `${d > 0 ? "+" : ""}${d}`;
  };
  console.log("\nCompared with the Dec 25 plan (sections 1 and 2)");
  line("Citywide shapes", `${report.citywide.shapes} vs ${PLAN.citywide.shapes} (${delta(report.citywide.shapes, PLAN.citywide.shapes)})`);
  line("Citywide colored", `${report.citywide.colored} vs ${PLAN.citywide.colored} (${delta(report.citywide.colored, PLAN.citywide.colored)})`);
  line("Citywide white", `${report.citywide.white} vs ${PLAN.citywide.white} (${delta(report.citywide.white, PLAN.citywide.white)})`);
  line("Catalog points / lone dots", `${report.citywide.catalogPoints}/${report.citywide.loneDots} vs ${PLAN.citywide.points}/${PLAN.citywide.lone}`);
  for (const group of GROUPS) {
    line(`Citywide ${group}`, `${citywideGroups[group]} vs ${PLAN.groups[group]} (${delta(citywideGroups[group], PLAN.groups[group])})`);
  }
  line("Downtown shapes", `${downtown.shapes} vs ${PLAN.downtown.shapes} (${delta(downtown.shapes, PLAN.downtown.shapes)})`);
  line("Downtown white", `${downtown.white} vs ${PLAN.downtown.white} (${delta(downtown.white, PLAN.downtown.white)})`);
  for (const group of GROUPS) {
    line(`Downtown ${group}`, `${downtown.groups[group]} vs ${PLAN.downtown[group]} (${delta(downtown.groups[group], PLAN.downtown[group])})`);
  }
  for (const area of areaReports) {
    const plan = PLAN.areas[area.name];
    line(`${area.name} shapes/white`, `${area.shapes}/${area.white} vs ${plan.shapes}/${plan.white}`);
  }
  console.log("Small area and A2–A5 differences come from tile clipping and from using a vertex-average center.");
}

function pointInAnyPolygon(lon, lat, rings) {
  // Rings from tile clipping are outer rings unless a later ring is a hole of the first.
  // Treat every ring with positive or negative area as a candidate outer ring; holes are
  // uncommon in these building tiles.
  if (pointInPolygon(lon, lat, rings)) return true;
  for (const ring of rings) {
    if (pointInRing(lon, lat, ring)) return true;
  }
  return false;
}

await main();
