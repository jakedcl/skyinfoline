import assert from "node:assert/strict";
import { test } from "node:test";
import { angleDifference, bearingTo, cameraPose, placeLabels, readView, screenX, screenY, type Frame } from "./skyline-view";
import { massAt, projectFootprint, visibleMasses } from "./skyline-massing";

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
  assert.equal(fallback.bearing, 303);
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
  assert.deepEqual(visibleMasses([hidden, tall, front]).visible.map((mass) => mass.id), ["tall", "front"]);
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
