import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAtlas, distanceMeters } from "./atlas";
import { pinMatchesOutlineGeometry } from "./atlas-basemap-selection";
import { polygonPartContainingPoint } from "./atlas-map-footprints";
import { pointInPolygon } from "./geo";
import type { MultiPolygon, Polygon } from "geojson";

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

describe("atlas map footprints", () => {
  it("MultiPolygon OSM match keeps only the polygon part under the catalog point", () => {
    const lng = -73.9909477;
    const lat = 40.7375922;
    const near: Polygon = {
      type: "Polygon",
      coordinates: [
        [
          [lng - 0.00005, lat - 0.00005],
          [lng + 0.00005, lat - 0.00005],
          [lng + 0.00005, lat + 0.00005],
          [lng - 0.00005, lat + 0.00005],
          [lng - 0.00005, lat - 0.00005],
        ],
      ],
    };
    const far: Polygon = {
      type: "Polygon",
      coordinates: [
        [
          [lng + 0.001, lat + 0.001],
          [lng + 0.002, lat + 0.001],
          [lng + 0.002, lat + 0.002],
          [lng + 0.001, lat + 0.002],
          [lng + 0.001, lat + 0.001],
        ],
      ],
    };
    const multi: MultiPolygon = {
      type: "MultiPolygon",
      coordinates: [near.coordinates, far.coordinates],
    };
    const picked = polygonPartContainingPoint(multi, [lng, lat]);
    assert.ok(picked);
    assert.equal(picked.type, "Polygon");
    assert.ok(pointInPolygon([lng, lat], picked));
    assert.equal(picked.coordinates[0][0][0], near.coordinates[0][0][0]);
  });

  it("One WTC catalog pin matches mapped outline (strict or near envelope)", () => {
    const owtcOutline: MultiPolygon = {
      type: "MultiPolygon",
      coordinates: [
        [
          [
            [-74.0130301554, 40.712627417796],
            [-74.012676098965, 40.713116748056],
            [-74.013311382243, 40.713390681937],
            [-74.013674674942, 40.7129028597],
            [-74.0130301554, 40.712627417796],
          ],
        ],
      ],
    };
    const pin: [number, number] = [-74.01317425, 40.7130098];
    assert.ok(
      pinMatchesOutlineGeometry(pin, owtcOutline),
      "OWTC pin should fall inside or within the hide_3d/catalog near buffer",
    );
  });
});