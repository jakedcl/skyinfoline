import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { buildAtlas, type AtlasPoint } from "./atlas";
import { mapYear, toyCity } from "./play-map";
import { TIME_END } from "./play-time";
import { chooseToys, drawnHeight, REAL_ZOOM, standingToys, toyKey, TOY_ZOOMS, type ToyShapes } from "./toy-city";

const EMPIRE_STATE = "nyc-dec828ec-dc99-5f57-9dac-7e702766d997";
const points = buildAtlas().points.points;
const shapes: ToyShapes = JSON.parse(readFileSync("public/toy-shapes.json", "utf8"));

describe("the zoomed-out toy city", () => {
  const { toys, data } = toyCity(points, shapes);

  it("tells every building apart by its short key", () => {
    assert.equal(new Set(points.map(({ id }) => toyKey(id))).size, points.length);
  });

  it("adds buildings as the map zooms in, and leaves the close-up to the real city", () => {
    const counts = TOY_ZOOMS.map((zoom) => standingToys(toys, zoom, TIME_END)!.size);
    assert.deepEqual(counts, [...counts].sort((a, b) => a - b));
    assert.ok(counts[0] > 20 && counts[counts.length - 1] < 2000, String(counts));
    assert.equal(standingToys(toys, REAL_ZOOM, TIME_END), null);
  });

  it("keeps the Empire State Building in sight, but not before it was built", () => {
    for (const zoom of [10.5, 11, 12, 12.9]) {
      assert.ok(standingToys(toys, zoom, TIME_END)!.has(EMPIRE_STATE), `today at ${zoom}`);
      assert.ok(standingToys(toys, zoom, 1935)!.has(EMPIRE_STATE), `1935 at ${zoom}`);
      assert.ok(!standingToys(toys, zoom, 1925)!.has(EMPIRE_STATE), `1925 at ${zoom}`);
    }
  });

  it("shows only finished buildings in a past year", () => {
    const byId = new Map(points.map((point) => [point.id, point]));
    for (const id of standingToys(toys, 12, 1900)!) assert.ok(mapYear(byId.get(id)!)! <= 1900, id);
  });

  it("hands a patch to a taller building when it goes up", () => {
    const at = (id: string, year: string, roofFt: number) => ({ ...points[0], id, year, roofFt, fame: 0, statusGroup: "standing" }) as AtlasPoint;
    const pair = chooseToys([at("old", "1890", 100), at("new", "1920", 600)], {}, mapYear);
    assert.deepEqual([1880, 1900, 1930, TIME_END].map((year) => [...standingToys(pair, 12, year)!]), [[], ["old"], ["new"], ["new"]]);
  });

  it("draws closed shapes, and heights that settle to life size", () => {
    for (const { geometry: { coordinates: [ring] } } of data.features) {
      assert.ok(ring.length >= 4 && ring.flat().every(Number.isFinite));
      assert.deepEqual(ring[0], ring[ring.length - 1]);
    }
    assert.equal(drawnHeight(100, 15), 100);
    assert.ok(drawnHeight(100, 11) > 5 * 100);
  });
});
