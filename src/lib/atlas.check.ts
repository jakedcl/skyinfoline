import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAtlas, distanceMeters } from "./atlas";

const WOOLWORTH = "nyc-82536d53-eb1f-55cb-9adc-737954acf714";
const TRANSPORTATION = "nyc-7bd6b1f0-5eb7-4105-8f13-a6a0f61cf49c";

describe("atlas data layer", () => {
  it("nearest neighbors omit self and Woolworth–Transportation is about 67 m", () => {
    const { points, derived } = buildAtlas();
    const ids = new Set(points.points.map((p) => p.id));
    assert.equal(ids.size, points.points.length, "duplicate ids in points");

    for (const [id, neighbors] of Object.entries(derived.nearby)) {
      assert.ok(!neighbors.includes(id), `nearby for ${id} includes itself`);
    }

    const woolworthNearby = derived.nearby[WOOLWORTH];
    assert.ok(woolworthNearby?.includes(TRANSPORTATION), "Transportation Building should be among Woolworth's nearest");

    const wPoint = points.points.find((p) => p.id === WOOLWORTH);
    const tPoint = points.points.find((p) => p.id === TRANSPORTATION);
    assert.ok(wPoint && tPoint, "Woolworth and Transportation must have coordinates");
    const meters = distanceMeters(
      { lat: wPoint.lat, lon: wPoint.lng },
      { lat: tPoint.lat, lon: tPoint.lng },
    );
    assert.ok(
      meters > 50 && meters < 90,
      `expected Woolworth–Transportation distance ~67 m, got ${meters.toFixed(1)} m between ${WOOLWORTH} and ${TRANSPORTATION}`,
    );
  });
});