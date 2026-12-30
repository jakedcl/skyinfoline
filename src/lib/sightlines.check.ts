import assert from "node:assert/strict";
import { test } from "node:test";
import { GROUND_ZOOM, placeName, placeNames, publicGround, type BasemapTile, type Street } from "./public-ground";
import { shapeFits } from "./sightlines-study";
import {
  bestPlaces, cellAt, cellCenter, EYE, framing, makeGrid, nearestGround, NOT_PUBLIC, pickUprights, raiseRoofs, scoreGrid,
  STANDING, toLngLat, toMeters, traceSightlines, type Grid, type Shape,
} from "./sightlines";
import { checkSight, listWalls } from "./true-outlines";

const near = (actual: number, expected: number, within: number) => assert.ok(Math.abs(actual - expected) <= within, `${actual} is not near ${expected}`);
const center = { lng: -73.98, lat: 40.75 };

/** A box in meters from the center: x runs east and y runs south. */
function box(grid: Grid, x: number, y: number, width: number, depth: number, height: number): Shape {
  const at = (dx: number, dy: number): [number, number] => { const { lng, lat } = toLngLat(grid, x + dx, y + dy); return [lng, lat]; };
  return { rings: [[at(-width / 2, -depth / 2), at(width / 2, -depth / 2), at(width / 2, depth / 2), at(-width / 2, depth / 2)]], height, base: 0 };
}
function trace(target: Shape[], others: Shape[], height = 100) {
  const grid = makeGrid(center, height);
  const own = new Float32Array(grid.size ** 2), roofs = new Float32Array(own.length);
  raiseRoofs(grid, own, target, true);
  raiseRoofs(grid, roofs, [...target, ...others]);
  const ground = new Uint8Array(own.length).fill(STANDING);
  const sight = traceSightlines(grid, roofs, own, ground, pickUprights(grid, own));
  return { grid, ground, sight, seen: (x: number, y: number) => sight.seen[cellAt(grid, x, y)] };
}
const grid = makeGrid(center, 100);
const tower = box(grid, 0, 0, 30, 30, 100);

test("positions survive the trip to the grid and back", () => {
  const { x, y } = toMeters(grid, -73.977, 40.752);
  const back = toLngLat(grid, x, y);
  near(back.lng, -73.977, 1e-9); near(back.lat, 40.752, 1e-9);
  assert.ok(x > 0 && y < 0, "east is right and north is up");
  const cell = cellCenter(grid, cellAt(grid, x, y));
  assert.ok(Math.hypot(cell.x - x, cell.y - y) < grid.cell);
});

test("with nothing in the way, the whole building is in view from every side", () => {
  const { seen } = trace([tower], []);
  for (const [x, y] of [[200, 0], [-200, 0], [0, 200], [0, -200], [140, 140], [500, 90]]) assert.equal(seen(x, y), 100);
});

test("a building's own setbacks don't count against a view", () => {
  const { seen } = trace([box(grid, 0, 0, 80, 80, 20), tower], []);
  assert.equal(seen(120, 0), 100);
});

test("a wall hides what geometry says it should", () => {
  // 100 m from the tower's east face, behind a 30 m wall that is 20 m from the viewer.
  const { seen } = trace([tower], [box(grid, 90, 0, 10, 400, 30)]);
  const slope = (30 - EYE) / (115 - 95);
  near(seen(115, 0), Math.max(0, 100 - (EYE + slope * 100)), 8);
  // The same wall barely matters from three times as far, on the other side of it.
  const far = (30 - EYE) / (400 - 95);
  near(seen(400, 0), 100 - (EYE + far * 385), 8);
  assert.equal(seen(-150, 0), 100);
});

test("a taller building in front hides everything", () => {
  const { seen } = trace([tower], [box(grid, 60, 0, 20, 200, 150)]);
  assert.equal(seen(110, 0), 0);
});

/** Checks every roof along one line, with no shortcuts. */
function lowestVisible(grid: Grid, roofs: Float32Array, from: { x: number; y: number }, to: { x: number; y: number }) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  let steepest = 0;
  for (let at = 0.5; at < length - grid.cell; at += 0.5) {
    const roof = roofs[cellAt(grid, from.x + (to.x - from.x) * at / length, from.y + (to.y - from.y) * at / length)];
    if (roof > EYE) steepest = Math.max(steepest, (roof - EYE) / at);
  }
  return EYE + steepest * length;
}

test("the fast method agrees with checking every line in a crowded city", () => {
  let seed = 11;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const city = Array.from({ length: 160 }, () => box(grid, random() * 1200 - 600, random() * 1200 - 600, 15 + random() * 40, 15 + random() * 40, 8 + random() * 60))
    .filter((shape) => { const { x, y } = toMeters(grid, ...shape.rings[0][0]); return Math.hypot(x, y) > 90; });
  const { sight, seen } = trace([box(grid, 0, 0, 6, 6, 100)], city);
  const roofs = new Float32Array(grid.size ** 2);
  raiseRoofs(grid, roofs, city);
  let compared = 0, error = 0;
  for (let tries = 0; tries < 900; tries++) {
    const x = random() * 1000 - 500, y = random() * 1000 - 500, index = cellAt(grid, x, y);
    if (roofs[index] || sight.seen[index] === NOT_PUBLIC || Math.hypot(x, y) < 40) continue;
    const expected = Math.max(0, 100 - Math.max(0, lowestVisible(grid, roofs, cellCenter(grid, index), { x: 0, y: 0 })));
    error += Math.abs(seen(x, y) - expected); compared++;
  }
  assert.ok(compared > 300);
  assert.ok(error / compared < 5, `average error ${error / compared}`);
});

test("the true outlines give the share of the building above whatever is in front", () => {
  const wall = box(grid, 90, 0, 10, 400, 30), walls = listWalls(grid, [], [tower], [wall]);
  // The same 30 m wall as above, worked out by hand.
  near(checkSight(walls, 115, 0).seen, Math.max(0, (98.3 / 100 - 28.3 / 20) / (98.3 / 100)) * 100, 1);
  near(checkSight(walls, 400, 0).seen, (98.3 / 385 - 28.3 / 300) / (98.3 / 385) * 100, 1);
  assert.deepEqual([checkSight(walls, -150, 0).seen, Math.round(checkSight(walls, -115, 0).rise)], [100, 45]);
  // Narrower than the tower, so it hides the bottom of the middle only.
  near(checkSight(listWalls(grid, [], [tower], [box(grid, 60, 0, 1, 10, 500)]), 115, 0).seen, 100 - 100 * (10 / 54.5) / (30 / 100), 3);
});

test("roofs behind the building or the viewer never hide it", () => {
  const others = [box(grid, -80, 0, 30, 300, 400), box(grid, 160, 0, 20, 300, 400), box(grid, 60, 90, 20, 100, 400)];
  assert.equal(checkSight(listWalls(grid, [], [tower], others), 115, 0).seen, 100);
});

test("a bridge deck doesn't hide its own towers, and can be seen over a low wall", () => {
  const deck = { ...box(grid, 0, 0, 20, 300, 44), base: 41 };
  assert.equal(checkSight(listWalls(grid, [deck], [box(grid, 0, 100, 20, 10, 90)], []), 200, 0).seen, 100);
  assert.equal(checkSight(listWalls(grid, [deck], [], [box(grid, 100, 0, 5, 600, 15)]), 200, 0).seen, 100);
  assert.equal(checkSight(listWalls(grid, [deck], [], [box(grid, 100, 0, 5, 600, 30)]), 200, 0).seen, 0);
});

test("a spot that only works from one exact point is passed over", () => {
  const { grid, ground, sight } = trace([tower], []);
  const lucky = (x: number, y: number) => {
    const { rise } = checkSight(listWalls(grid, [], [tower], []), x, y);
    // East is clear only on exact cell centers that a step to the side misses.
    return { rise, seen: x > 0 ? (Math.abs(((y + grid.radius) / grid.cell) % 1 - 0.5) < 0.01 && Math.abs(((x + grid.radius) / grid.cell) % 1 - 0.5) < 0.01 ? 100 : 0) : 90 };
  };
  const { spots } = bestPlaces(grid, scoreGrid(sight, "whole"), ground, "whole", lucky);
  assert.ok(spots[0].x < 0);
});

test("each kind of view favors its own distance", () => {
  near(framing("whole", 27), 1, 0.001);
  assert.ok(framing("whole", 27) > framing("whole", 60) && framing("whole", 27) > framing("whole", 8));
  assert.ok(framing("close", 60) > framing("close", 27));
  assert.ok(framing("far", 8) > framing("far", 27));
});

test("the best spots are on public ground, spread out, and best first", () => {
  const { grid, ground, sight } = trace([tower], []);
  for (let index = 0; index < ground.length; index++) if (cellCenter(grid, index).x > 0) ground[index] = 1;
  const walls = listWalls(grid, [], [tower], []);
  const { spots: peaks, slices } = bestPlaces(grid, scoreGrid(sight, "whole"), ground, "whole", (x, y) => checkSight(walls, x, y));
  assert.ok(peaks.length > 1);
  for (const peak of peaks) assert.ok(peak.x <= 0, "nobody is told to stand in the road");
  assert.equal(slices[9], null);
  assert.ok(slices[27]!.score > 0.9);
});

test("a tap snaps to the nearest public place, or to nothing", () => {
  const seen = new Uint8Array(grid.size ** 2).fill(NOT_PUBLIC);
  const place = cellAt(grid, 50, 0);
  seen[place] = 80;
  assert.equal(nearestGround(grid, seen, 20, 5), place);
  assert.equal(nearestGround(grid, seen, -200, 0), -1);
});

test("places are named by their cross street, not the next street over", () => {
  const line = (name: string, ax: number, ay: number, bx: number, by: number): Street => ({ name, path: false, line: [{ x: ax, y: ay }, { x: bx, y: by }] });
  const ground = {
    parkAt: new Uint16Array(grid.size ** 2), parks: ["Bryant Park"],
    streets: [line("West 34th Street", -300, 0, 300, 0), line("West 35th Street", -300, -30, 300, -30), line("7th Avenue", 60, -300, 60, 300)],
  };
  const here = cellAt(grid, 0, -8);
  assert.equal(placeName(grid, ground, here), "West 34th Street, near 7th Avenue");
  assert.equal(placeName(grid, ground, cellAt(grid, 50, 5)), "West 34th Street at 7th Avenue");
  ground.parkAt[here] = 1;
  assert.equal(placeName(grid, ground, here), "Bryant Park, near West 34th Street");
});

/** One basemap tile that is all park. */
function parkTile({ lng, lat }: { lng: number; lat: number }): BasemapTile {
  const size = 2 ** GROUND_ZOOM, extent = 4096;
  const x = Math.floor((lng + 180) / 360 * size), y = Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * size);
  const ring = [{ x: 0, y: 0 }, { x: extent, y: 0 }, { x: extent, y: extent }, { x: 0, y: extent }];
  const landcover = { length: 1, feature: () => ({ type: 3, extent, properties: { subclass: "park" }, loadGeometry: () => [ring] }) };
  return { x, y, tile: { layers: { landcover } } } as unknown as BasemapTile;
}

test("nobody is sent to New Jersey or to a closed island", () => {
  const open = (center: { lng: number; lat: number }) => {
    const grid = { center, radius: 100, cell: 5, size: 40 };
    return publicGround(grid, new Float32Array(1600), [parkTile(center)]).cells[20 * 40 + 20];
  };
  assert.equal(open({ lng: -73.9654, lat: 40.7829 }), 2, "Central Park");
  assert.equal(open({ lng: -73.9443, lat: 40.8512 }), 2, "Fort Washington Avenue");
  assert.equal(open({ lng: -73.9703, lat: 40.8509 }), 0, "Fort Lee");
  assert.equal(open({ lng: -74.1143, lat: 40.6687 }), 0, "Bayonne");
  assert.equal(open({ lng: -73.8825, lat: 40.7915 }), 0, "Rikers Island");
});

test("one street spelled two ways isn't its own cross street, and repeated names say which side", () => {
  const grid = { center: { lng: -74, lat: 40.75 }, radius: 100, cell: 5, size: 40 };
  const ground = { parkAt: new Uint16Array(1600), parks: [], streets: [
    { name: "Broadway", path: false, line: [{ x: -100, y: 0 }, { x: 100, y: 0 }] },
    { name: "broadway", path: false, line: [{ x: 0, y: -100 }, { x: 0, y: 100 }] },
  ] };
  assert.equal(placeName(grid, ground, cellAt(grid, 5, 5)), "Broadway");
  assert.deepEqual(placeNames(grid, ground, [cellAt(grid, 80, 2), cellAt(grid, -80, 2)]), ["Broadway (E side)", "Broadway (W side)"]);
});

test("a shape far shorter than the building is refused", () => {
  assert.equal(shapeFits(10, 260), false);
  assert.equal(shapeFits(16, 203), false);
  assert.equal(shapeFits(8, 14), true, "a few meters off on a small building");
  assert.equal(shapeFits(272, 45), true, "a tower whose recorded height is only its base");
});
