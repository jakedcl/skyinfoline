// Rewrites src/lib/viewing-spots.json, the spots the MCP server answers with, using the same math as /views.
// Run from the repo root after changing that math or the building tiles: npm run viewing-spots
import { readFileSync, writeFileSync } from "node:fs";
import { bridgeShapes } from "../src/lib/bridge-links";
import { placeNames } from "../src/lib/public-ground";
import { toLngLat } from "../src/lib/sightlines";
import { study, type Target } from "../src/lib/sightlines-study";
import { bearingTo } from "../src/lib/skyline-view";

const bridges = JSON.parse(readFileSync("public/nyc-bridge-decks.geojson", "utf8"));
const landmarks: (Target & { name: string; subject: string })[] = [
  { name: "Woolworth Building", subject: "whole building", id: "nyc-82536d53-eb1f-55cb-9adc-737954acf714", lng: -74.008139, lat: 40.712462 },
  { name: "Empire State Building", subject: "whole building", id: "nyc-dec828ec-dc99-5f57-9dac-7e702766d997", lng: -73.985656, lat: 40.748441 },
  { name: "Chrysler Building", subject: "whole building", id: "nyc-86fdfbd6-c018-5e60-8992-539ab94b9b20", lng: -73.975315, lat: 40.751664 },
  { name: "Brooklyn Bridge", subject: "whole bridge", id: "bridge:brooklyn-bridge", ...bridgeShapes("brooklyn-bridge", bridges) },
];

const round = (value: number, digits: number) => Number(value.toFixed(digits));
const rows = [];
for (const landmark of landmarks) {
  const result = await study(landmark, () => {});
  const { spots } = result.best.whole, names = placeNames(result.grid, result, spots.map(({ index }) => index));
  if (!spots.length) throw new Error(`No spots for ${landmark.name}`);
  rows.push({
    name: landmark.name, lng: round(landmark.lng, 6), lat: round(landmark.lat, 6), subject: landmark.subject,
    spots: spots.map(({ x, y, seen, rise }, order) => {
      const at = toLngLat(result.grid, x, y);
      return {
        label: names[order], lng: round(at.lng, 6), lat: round(at.lat, 6), metres: Math.round(Math.hypot(x, y)),
        bearing: Math.round(bearingTo(at, landmark.lng, landmark.lat)) % 360, visible: seen, rise: Math.round(rise),
      };
    }),
  });
}
writeFileSync("src/lib/viewing-spots.json", `${JSON.stringify(rows, null, 2)}\n`);
console.log(rows.map(({ name, spots }) => `${name}: ${spots.length} spots`).join("\n"));
