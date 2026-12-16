import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAtlas, distanceMeters } from "./atlas";
import {
  OPENMAPTILES_SOURCE,
  BUILDING_SOURCE_LAYER,
  collectVisiblePartIdsInsideOutline,
  geometryFullyInsideOutline,
  planBasemapSelection,
  pinMatchesOutlineGeometry,
} from "./atlas-basemap-selection";
import { CONTEXT_BUILDINGS_LAYER_ID } from "./map-basemap-3d";
import { polygonPartContainingPoint } from "./atlas-map-footprints";
import { pointInPolygon } from "./geo";
import type { Map as MapLibreMap } from "maplibre-gl";
import type { MultiPolygon, Polygon } from "geojson";

function squarePolygon(lng: number, lat: number, halfDeg: number): Polygon {
  return {
    type: "Polygon",
    coordinates: [
      [
        [lng - halfDeg, lat - halfDeg],
        [lng + halfDeg, lat - halfDeg],
        [lng + halfDeg, lat + halfDeg],
        [lng - halfDeg, lat + halfDeg],
        [lng - halfDeg, lat - halfDeg],
      ],
    ],
  };
}

function mockBasemapMap(sourceFeatures: { id?: number; geometry?: Polygon | MultiPolygon; properties?: Record<string, unknown> }[]): MapLibreMap {
  const rendered: typeof sourceFeatures = [];
  return {
    getSource: (id: string) => (id === OPENMAPTILES_SOURCE ? {} : null),
    getLayer: (id: string) => (id === CONTEXT_BUILDINGS_LAYER_ID ? {} : null),
    querySourceFeatures: (_sourceId: string, opts?: { sourceLayer?: string }) => {
      if (opts?.sourceLayer !== BUILDING_SOURCE_LAYER) return [];
      return sourceFeatures;
    },
    project: () => ({ x: 500, y: 500 }),
    queryRenderedFeatures: () => rendered,
    __setRendered(features: typeof sourceFeatures) {
      rendered.length = 0;
      rendered.push(...features);
    },
  } as unknown as MapLibreMap & { __setRendered: (f: typeof sourceFeatures) => void };
}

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

describe("atlas basemap selection", () => {
  it("merged MultiPolygon with one catalog building uses GeoJSON part, not shared tile id", () => {
    const lng = -73.991;
    const lat = 40.738;
    const parts = Array.from({ length: 5 }, (_, index) =>
      squarePolygon(lng + index * 0.0015, lat, 0.00004).coordinates,
    );
    const merged: MultiPolygon = { type: "MultiPolygon", coordinates: parts };
    const map = mockBasemapMap([{ id: 424242, geometry: merged }]);
    (map as MapLibreMap & { __setRendered: (f: unknown[]) => void }).__setRendered([
      { id: 424242, geometry: merged },
    ]);
    const plan = planBasemapSelection(map, [lng, lat], null);
    assert.deepEqual(plan.tileIds, []);
    assert.ok(plan.geoJsonPolygon);
    assert.ok(pointInPolygon([lng, lat], plan.geoJsonPolygon!));
    assert.equal(plan.geoJsonPolygon!.coordinates[0][0][0], parts[0][0][0][0]);
  });

  it("collectVisiblePartIdsInsideOutline rejects MultiPolygon when only first part is inside outline", () => {
    const lng = -74.01;
    const lat = 40.71;
    const near = squarePolygon(lng, lat, 0.00005);
    const far = squarePolygon(lng + 0.0025, lat, 0.00005);
    const multi: MultiPolygon = {
      type: "MultiPolygon",
      coordinates: [near.coordinates, far.coordinates],
    };
    const outline = squarePolygon(lng, lat, 0.0002);
    assert.ok(
      !geometryFullyInsideOutline(multi, outline),
      "multi-part tile feature with a distant sub-polygon must not count as inside",
    );
    const map = mockBasemapMap([{ id: 99, geometry: multi }]);
    const ids = collectVisiblePartIdsInsideOutline(map, outline, lng, lat);
    assert.deepEqual(ids, []);
  });

  it("One WTC hide_3d outline collects distinct in-envelope part tile ids", () => {
    const pinLng = -74.01317425;
    const pinLat = 40.7130098;
    const hideOutline = {
      type: "MultiPolygon" as const,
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
    const offsets = [
      [-0.00015, -0.00005],
      [-0.00008, 0.00002],
      [0, 0.00008],
      [0.00006, 0.00012],
      [-0.0001, 0.0001],
      [0.0001, -0.00004],
      [-0.00004, -0.0001],
      [0.00012, 0.00004],
    ];
    const parts = offsets.map(([dLng, dLat], index) => ({
      id: 7135657800 + index,
      geometry: squarePolygon(pinLng + dLng, pinLat + dLat, 0.000025),
    }));
    const sourceFeatures = [
      { id: 7135657762, geometry: hideOutline, properties: { hide_3d: true } },
      ...parts,
    ];
    const map = mockBasemapMap(sourceFeatures);
    const plan = planBasemapSelection(map, [pinLng, pinLat], hideOutline);
    assert.equal(plan.geoJsonPolygon, null);
    assert.equal(plan.tileIds.length, 8);
    assert.ok(plan.tileIds.every((id) => typeof id === "number"));
  });
});