import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { collapseFootprintToPoint } from "./atlas-map-footprints";

describe("atlas map footprints", () => {
  it("collapseFootprintToPoint keeps one polygon from a MultiPolygon", () => {
    const lngLat: [number, number] = [-73.9895, 40.7368];
    const near: [number, number][] = [
      [-73.9896, 40.7367],
      [-73.9894, 40.7367],
      [-73.9894, 40.7369],
      [-73.9896, 40.7369],
      [-73.9896, 40.7367],
    ];
    const far: [number, number][] = [
      [-73.98, 40.74],
      [-73.979, 40.74],
      [-73.979, 40.741],
      [-73.98, 40.741],
      [-73.98, 40.74],
    ];
    const multi = {
      type: "MultiPolygon" as const,
      coordinates: [[near], [far]],
    };
    const part = collapseFootprintToPoint(lngLat, multi);
    assert.ok(part);
    assert.equal(part.type, "Polygon");
    assert.equal(part.coordinates.length, 1);
    assert.deepEqual(part.coordinates[0][0], near[0]);
  });
});