import assert from "node:assert/strict";
import { test } from "node:test";
import { angleDifference, bearingTo, bestBearing, cameraPose, DEFAULT_BEARING, fittingFov, horizonAround, placeLabels, readView, screenX, screenY, streetBearing, wayAhead, type Frame } from "./skyline-view";
import { buildAtlasHomeSearch, parseStand, readAtlasHomeParams } from "./atlas-selection-url";
import { cableParts, cutDeck } from "./skyline-bridges";
import { massAt, projectBridge, projectFootprint, Skyline, visibleMasses } from "./skyline-massing";

const view = { lng: -74, lat: 40.7 };
const near = (actual: number, expected: number, within: number) => assert.ok(Math.abs(actual - expected) < within, `${actual} is not near ${expected}`);
const block = (lat: number, height: number, id: string, lng = -74, half = 0.0005) => ({
  rings: [[[lng - half, lat], [lng + half, lat], [lng + half, lat + 0.0005], [lng - half, lat + 0.0005]] as [number, number][]], height, base: 0, id,
});

test("directions wrap around north", () => {
  near(bearingTo(view, -74, 40.71), 0, 0.01);
  near(bearingTo(view, -74.01, 40.7), 270, 0.01);
  assert.equal(angleDifference(2, 358), 4);
  assert.equal(angleDifference(358, 2), -4);
});

test("shared links are read, and bad values fall back", () => {
  assert.deepEqual(readView({ lat: "40.75", lng: "-73.96", bearing: "370", fov: "60", pitch: "5" }), { view: { lat: 40.75, lng: -73.96 }, bearing: 10, fov: 60, pitch: 5 });
  const fallback = readView({ lat: "51", lng: "0", fov: "900" });
  assert.equal(fallback.bearing, DEFAULT_BEARING);
  assert.equal(fallback.fov, null);
  assert.equal(fallback.pitch, null);
});

test("an upright phone reports where its back camera points", () => {
  const north = cameraPose({ alpha: 0, beta: 90, gamma: 0, absolute: true });
  const east = cameraPose({ alpha: 270, beta: 90, gamma: 0, absolute: true });
  const up = cameraPose({ alpha: 0, beta: 110, gamma: 0, absolute: true });
  assert.ok(north && east && up);
  near(angleDifference(north.bearing, 0), 0, 0.01);
  near(east.bearing, 90, 0.01);
  near(up.pitch, 20, 0.01);
  assert.equal(cameraPose({ alpha: 0, beta: 90, gamma: 0, absolute: false }), null);
  assert.equal(cameraPose({ alpha: 0, beta: 90, gamma: 0, absolute: false, compass: 123 })?.bearing, 123);
});

test("buildings hidden behind taller nearer ones are left out", () => {
  const front = projectFootprint(block(40.705, 100, "front"), view)!;
  const hidden = projectFootprint(block(40.71, 100, "hidden"), view)!;
  const tall = projectFootprint(block(40.715, 400, "tall"), view)!;
  assert.deepEqual(visibleMasses([front, hidden, tall]).visible.map((mass) => mass.id), ["tall", "front"]);
  assert.equal(projectFootprint(block(40.6998, 100, "inside"), view), null);
});

test("wall shapes do not depend on ring direction, and cross north cleanly", () => {
  const shape = block(40.705, 100, "a");
  const forward = projectFootprint(shape, view)!;
  const reversed = projectFootprint({ ...shape, rings: shape.rings.map((ring) => [...ring].reverse()) }, view)!;
  assert.equal(forward.walls.length, reversed.walls.length);
  near(forward.right - forward.left, 8.7, 0.3);
});

test("a tap finds the nearest building under it", () => {
  const frame: Frame = { width: 1000, height: 600, bearing: 0, horizon: 400, scale: 20 };
  const front = projectFootprint(block(40.705, 100, "front"), view)!;
  const tall = projectFootprint(block(40.715, 400, "tall"), view)!;
  const { visible } = visibleMasses([front, tall]);
  assert.equal(massAt(visible, frame, screenX(frame, 0), 390)?.id, "front");
  assert.equal(massAt(visible, frame, screenX(frame, 0), screenY(frame, tall.top) + 4)?.id, "tall");
  assert.equal(massAt(visible, frame, screenX(frame, 0), 5), null);
});

test("labels never overlap and the chosen building always gets one", () => {
  const targets = Array.from({ length: 40 }, (_, index) => ({ id: `t${index}`, azimuth: (350 + index * 0.7) % 360, slope: 0.1, text: "Some Tower", score: 40 - index }));
  const placed = placeLabels(targets, 20, 4, () => 100, "t39");
  assert.ok(placed.some((label) => label.id === "t39"));
  assert.ok(placed.length > 4 && placed.length < 40);
  for (const a of placed) for (const b of placed) {
    if (a === b || a.lift !== b.lift) continue;
    assert.ok(Math.abs(angleDifference(a.azimuth, b.azimuth)) * 20 >= 100);
  }
});

test("a name points at the part of a tower that shows", () => {
  const front = projectFootprint(block(40.705, 100, "front"), view)!;
  // Wider than the building in front, and shorter from here, so only its right side shows.
  const back = projectFootprint(block(40.71, 100, "back", -73.9985, 0.002), view)!;
  const { visible } = visibleMasses([front, back]);
  const shown = visible.find((mass) => mass.id === "back")!;
  assert.ok(shown.mark.azimuth > front.right, "the mark sits past the building in front");
  near(shown.seen, back.right - front.right, 0.2);
  assert.ok(back.mark.slope <= back.top);
});

test("arriving somewhere faces the skyline and zooms to fit it", () => {
  const towers = [{ lng: -74, lat: 40.72, roofFt: 1200 }, { lng: -73.998, lat: 40.721, roofFt: 900 }];
  const horizon = horizonAround(view, towers);
  near(angleDifference(bestBearing(horizon, 180), 0), 0, 25);
  assert.equal(bestBearing(horizon, 8), 8);
  const close = fittingFov(horizonAround({ lng: -74, lat: 40.712 }, towers), 0, 1440, 300);
  const far = fittingFov(horizonAround({ lng: -74, lat: 40.65 }, towers), 0, 1440, 300);
  assert.ok(far < close);
  assert.equal(fittingFov(new Float32Array(180), 0, 390, 200), 42);
});

test("buildings still show under a bridge deck", () => {
  const shape = block(40.703, 0, "").rings[0];
  const deck = projectBridge({ id: "bridge:test", kind: "deck", shape, height: 44, endHeight: 44, base: 41 }, view)!;
  const low = projectFootprint(block(40.705, 30, "low"), view)!;
  assert.deepEqual(visibleMasses([deck, low]).visible.map((mass) => mass.id), ["low", "bridge:test"]);
  const frame: Frame = { width: 1000, height: 600, bearing: 0, horizon: 400, scale: 20 };
  const { visible } = visibleMasses([deck, low]);
  assert.equal(massAt(visible, frame, 500, 395)?.id, "low");
  assert.equal(massAt(visible, frame, 500, screenY(frame, (deck.walls[0].top[0] + deck.walls[0].base[0]) / 2))?.id, "bridge:test");
});

test("long decks are cut into short pieces, and cables reach the tower tops", () => {
  const pieces = cutDeck([[-74, 40.7], [-73.99, 40.7], [-73.99, 40.7002], [-74, 40.7002], [-74, 40.7]]);
  assert.equal(pieces.length, 14);
  for (const piece of pieces) assert.ok(Math.max(...piece.map((point) => point[0])) - Math.min(...piece.map((point) => point[0])) < 0.0009);
  const brooklyn = cableParts().filter((part) => part.id === "bridge:brooklyn-bridge");
  assert.equal(Math.max(...brooklyn.map((part) => part.height)), 82.9);
  assert.ok(brooklyn.every((part) => part.height >= part.base - 1e-9));
});

test("on a street you look along it, and a step follows it", () => {
  // Tall walls everywhere except up and down a street running east to west.
  const roofline = new Float32Array(7200).fill(3);
  for (const middle of [90, 270]) for (let step = -200; step <= 200; step++) roofline[middle * 20 + step] = middle === 90 ? 0.6 : 1;
  const open = Array.from({ length: 72 }, (_, turn) => turn === 18 || turn === 54 ? 110 : 6);
  const { bearing, dense } = streetBearing(roofline, 0, open);
  near(bearing, 90, 6);
  assert.ok(dense);
  assert.equal(wayAhead(open, 110, 45)?.bearing, 90);
  assert.equal(wayAhead(open, 110, 45)?.meters, 45);
  assert.equal(wayAhead(open, 180, 45), null);
  // Across the water from a skyline, face the skyline and not the empty river.
  const shore = new Float32Array(7200);
  for (let index = 6000; index < 7000; index++) shore[index] = 0.2;
  near(angleDifference(streetBearing(shore, 100).bearing, 325), 0, 20);
  assert.equal(streetBearing(shore, 320).bearing, 320);
});

test("a hidden building names what is in front of it", () => {
  const front = projectFootprint(block(40.705, 200, "front"), view)!, back = projectFootprint(block(40.71, 100, "back"), view)!;
  const skyline = new Skyline(view, false, () => {});
  Object.assign(skyline, { standing: [front, back], visible: visibleMasses([front, back]).visible });
  assert.equal(skyline.hiddenBy("back")?.id, "front");
  assert.equal(skyline.hiddenBy("front"), null);
  assert.equal(skyline.hiddenBy("missing"), null);
});

test("the home map's address keeps the person and the light", () => {
  const search = buildAtlasHomeSearch({ sel: "nyc-x", light: "far", stand: { lng: -73.985656, lat: 40.748441, bearing: 359.7 } });
  const read = readAtlasHomeParams(search);
  assert.deepEqual(read.stand, { lng: -73.98566, lat: 40.74844, bearing: 0 });
  assert.equal(read.light, "far");
  assert.equal(readAtlasHomeParams(buildAtlasHomeSearch({ light: "far" })).light, null, "nothing to light up");
  for (const bad of ["", "1,2", "a,b,c", "-73.9,,20", "-73.9,95,20", null]) assert.equal(parseStand(bad), null);
});
