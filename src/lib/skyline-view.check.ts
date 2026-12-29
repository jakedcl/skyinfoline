import assert from "node:assert/strict";
import { test } from "node:test";
import type { AtlasPoint } from "./atlas";
import { angleDifference, calibrate, projectTarget, skylineCandidates, targetFrom } from "./skyline-view";
import { projectMassing } from "./skyline-massing";

const viewpoint = { lng: -74, lat: 40.7 };
const point = (id: string, lng: number, lat: number, roofFt: number, statusGroup = "standing") => ({
  id, lng, lat, roofFt, statusGroup, fame: 1,
}) as AtlasPoint;

test("viewpoint directions wrap correctly around north", () => {
  const north = targetFrom(viewpoint, point("north", -74, 40.71, 1000));
  const west = targetFrom(viewpoint, point("west", -74.01, 40.7, 1000));
  assert.equal(north.bearing, 0);
  assert.ok(Math.abs(west.bearing - 270) < 0.01);
  assert.equal(angleDifference(2, 358), 4);
});

test("two matched camera targets recover direction and field of view", () => {
  const trueBearing = 302;
  const truePitch = 1.5;
  const trueFov = 54;
  const aspect = 1.7;
  const targets = [{ bearing: 291, elevation: 6 }, { bearing: 317, elevation: 4 }];
  const anchors = targets.map(target => ({ ...target, ...projectTarget(target, trueBearing, truePitch, trueFov, aspect) }));
  const result = calibrate(anchors, 60, aspect);
  assert.ok(result);
  assert.ok(Math.abs(angleDifference(result.bearing, trueBearing)) < 0.2);
  assert.ok(Math.abs(result.fov - trueFov) < 0.5);
  assert.ok(Math.abs(result.pitch - truePitch) < 0.2);
});

test("skyline candidates exclude demolished, low and distant records", () => {
  const points = [
    point("tall", -74.01, 40.71, 1000),
    point("short", -74.01, 40.71, 80),
    point("lost", -74.01, 40.71, 1000, "lost"),
    point("far", -73.6, 40.7, 1000),
  ];
  assert.deepEqual(skylineCandidates(points, viewpoint).map(item => item.id), ["tall"]);
});

test("ground skyline shapes follow the same bearing and pitch as tower labels", () => {
  const building = { rings: [[[-74.001, 40.7099], [-73.999, 40.7099], [-73.999, 40.7101], [-74.001, 40.7101]] as [number, number][]], height: 100, base: 0 };
  const straight = projectMassing(building, viewpoint, 0, 0, 60, 1.6);
  const tilted = projectMassing(building, viewpoint, 0, 8, 60, 1.6);
  assert.ok(straight && tilted);
  assert.ok(straight.left < 0.5 && straight.right > 0.5);
  assert.ok(straight.top < 0.5 && straight.bottom > straight.top);
  assert.ok(tilted.top > straight.top);
  assert.equal(projectMassing(building, viewpoint, 180, 0, 60, 1.6), null);
});
