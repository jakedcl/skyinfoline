// Run from repo root: node scripts/viewing-spots.mjs /path/to/nyc-buildings-3d.pmtiles
import { readFileSync, writeFileSync } from "node:fs";
import { PMTiles } from "pmtiles";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { visibility } from "./lib/visibility.mjs";

// Public paths and pedestrian plazas checked against OpenStreetMap, December 2026.
// Approximate standing positions, not surveyed camera locations.
const downtown = [
  ["City Hall Park · fountain", -74.007361, 40.712134],
  ["City Hall Park · Broadway path", -74.00779, 40.712476],
  ["Broadway & Park Row", -74.008026, 40.711793],
  ["Pier 1 · north overlook", -73.996289, 40.703237],
  ["Pier 1 · Granite Prospect", -73.997447, 40.702033],
  ["Empire Fulton Ferry lawn path", -73.992534, 40.704571],
  ["Main Street · Pebble Beach", -73.990345, 40.70475],
  ["Pier 17 · east promenade", -74.001138, 40.705433],
];
const midtown = [
  ["Gantry Plaza · 48th Ave pier", -73.959575, 40.74516],
  ["Gantry Plaza · 49th Ave pier", -73.960047, 40.744396],
  ["Hunters Point South Park", -73.961828, 40.741177],
  ["Gantry Plaza · north path", -73.958137, 40.747127],
  ["Herald Square", -73.988135, 40.749159],
  ["Greeley Square", -73.988736, 40.748232],
  ["Bryant Park · south walk", -73.983479, 40.753613],
  ["Fifth Avenue & 32nd Street", -73.985517, 40.747403],
];
const deck = JSON.parse(readFileSync("public/nyc-bridge-decks.geojson")).features.find(
  (f) => f.properties.key === "brooklyn-bridge" && f.properties.kind === "deck",
);
const targets = [
  ["Woolworth Building", -74.008139, 40.712462, downtown, "nyc-82536d53-eb1f-55cb-9adc-737954acf714"],
  ["Empire State Building", -73.985656, 40.748441, midtown, "nyc-dec828ec-dc99-5f57-9dac-7e702766d997"],
  ["Chrysler Building", -73.975315, 40.751664, midtown, "nyc-86fdfbd6-c018-5e60-8992-539ab94b9b20"],
  ["Brooklyn Bridge", -73.997018, 40.706295, downtown, null],
];

const data = readFileSync(process.argv[2]);
const archive = new PMTiles({
  getKey: () => process.argv[2],
  getBytes: async (offset, length) => ({
    data: data.buffer.slice(data.byteOffset + offset, data.byteOffset + offset + length),
  }),
});
const tileX = (x) => Math.floor(((x + 180) / 360) * 32768);
const tileY = (y) => Math.floor((1 - Math.asinh(Math.tan((y * Math.PI) / 180)) / Math.PI) * 16384);
async function footprints(points) {
  const xs = points.map((p) => tileX(p[1])),
    ys = points.map((p) => tileY(p[2]));
  const shapes = [];
  for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      const tile = await archive.getZxy(15, x, y);
      if (!tile) throw Error(`Missing tile ${x}/${y}`);
      const layer = new VectorTile(new PbfReader(new Uint8Array(tile.data))).layers.buildings;
      for (let i = 0; i < layer.length; i++) {
        const feature = layer.feature(i);
        const { properties, geometry } = feature.toGeoJSON(x, y, 15);
        const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
        for (const rings of polygons) shapes.push({ ...properties, rings });
      }
    }
  }
  return shapes;
}

const results = [];
for (const [name, lng, lat, candidates, id] of targets) {
  const shapes = await footprints([...candidates, [name, lng, lat]]);
  const own = shapes.filter((s) => id && s.cid === id);
  const height = id ? Math.max(...own.map((s) => s.h)) : deck.properties.height;
  if (!(height > 0)) {
    throw Error("Missing height for " + name);
  }
  const blockers = shapes.filter((s) => !own.includes(s));
  const spots = candidates
    .map(([label, x, y]) => {
      const dx = (lng - x) * 111320 * Math.cos((lat * Math.PI) / 180);
      const dy = (lat - y) * 111320;
      const score = visibility([x, y], [lng, lat], height, blockers, id ? 0 : deck.properties.min_height);
      return {
        label,
        lng: x,
        lat: y,
        metres: Math.round(Math.hypot(dx, dy)),
        bearing: (Math.round((Math.atan2(dx, dy) * 180) / Math.PI) + 360) % 360,
        ...score,
      };
    })
    .filter((s) => s.visible > 0)
    .sort((a, b) => b.visible - a.visible || b.upper - a.upper || a.metres - b.metres);
  if (!spots.length) throw Error("No clear views for " + name);
  results.push({ name, lng, lat, subject: id ? "height" : "deck height", spots: spots.slice(0, 3) });
}
writeFileSync("src/lib/viewing-spots.json", JSON.stringify(results, null, 2) + "\n");
