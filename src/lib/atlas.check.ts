import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BROOKLYN_TOWER, mapFeatureId } from "./tower-shapes";
import { buildAtlas, distanceMeters, estimatedMapYear } from "./atlas";
import { polygonPartContainingPoint } from "./atlas-map-footprints";
import { pointInPolygon } from "./geo";
import type { MultiPolygon, Polygon } from "geojson";
import {
  collectVisiblePartIdsInsideOutline,
  geometryFullyInsideOutline,
  isTileIdUnsafeToColorByState,
  planBasemapSelection,
} from "./legacy-openmaptiles-basemap-selection";
import {
  bidFromBuildingFeature,
  catalogIdFromBuildingProperties,
  findBidForCatalogId,
} from "./nyc-buildings-selection";
import { NYC_BUILDINGS_SOURCE_LAYER } from "./nyc-buildings-tiles";
import {
  CONTEXT_BUILDINGS_LAYER_ID,
  withExploreBasemapBuildings,
} from "./map-basemap-3d";
import { DEFAULT_ATLAS_CAMERA } from "./atlas-camera";
import type { Map as MapLibreMap } from "maplibre-gl";
import {
  BUILDING_SOURCE_LAYER,
  OPENMAPTILES_SOURCE,
} from "./legacy-openmaptiles-basemap-selection";

const WOOLWORTH = "nyc-82536d53-eb1f-55cb-9adc-737954acf714";
const TRANSPORTATION = "nyc-7bd6b1f0-5eb7-4105-8f13-a6a0f61cf49c";
const OWTC = "nyc-7a657ee7-eb30-551d-9783-3aebc3714b27";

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

function mockOpenmapTilesMap(
  sourceFeatures: {
    id?: number | string;
    geometry?: Polygon | MultiPolygon;
    properties?: Record<string, unknown>;
  }[],
) {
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

function mockNycBuildingsMap(
  sourceFeatures: {
    id?: string;
    geometry?: Polygon;
    properties?: Record<string, unknown>;
  }[],
) {
  const rendered: typeof sourceFeatures = [];
  return {
    getSource: (id: string) => (id === "nyc-buildings" ? {} : null),
    getLayer: (id: string) =>
      id === CONTEXT_BUILDINGS_LAYER_ID
        ? { source: "nyc-buildings" }
        : null,
    querySourceFeatures: (_sourceId: string, opts?: { sourceLayer?: string; filter?: unknown }) => {
      if (opts?.sourceLayer !== NYC_BUILDINGS_SOURCE_LAYER) return [];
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

describe("atlas data layer", () => {
  it("nearest neighbors omit self and Woolworth–Transportation is about 67 m", () => {
    const { points, derived } = buildAtlas();
    const ids = new Set(points.points.map((p) => p.id));
    assert.equal(ids.size, points.points.length, "duplicate ids in points");

    for (const id of ids) {
      const neighbors = derived.nearbyFor(id);
      assert.ok(!neighbors.includes(id), `nearby for ${id} includes itself`);
    }

    const woolworthNearby = derived.nearbyFor(WOOLWORTH);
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
});

describe("legacy OpenFreeMap basemap selection", () => {
  it("merged MultiPolygon with one catalog building uses GeoJSON part, not shared tile id", () => {
    const lng = -73.991;
    const lat = 40.738;
    const parts = Array.from({ length: 5 }, (_, index) =>
      squarePolygon(lng + index * 0.0015, lat, 0.00004).coordinates,
    );
    const merged: MultiPolygon = { type: "MultiPolygon", coordinates: parts };
    const map = mockOpenmapTilesMap([{ id: 424242, geometry: merged }]);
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
    assert.ok(!geometryFullyInsideOutline(multi, outline));
    const map = mockOpenmapTilesMap([{ id: 99, geometry: multi }]);
    const ids = collectVisiblePartIdsInsideOutline(map, outline, lng, lat);
    assert.deepEqual(ids, []);
  });

  it("isTileIdUnsafeToColorByState allows in-outline multi-part clips, rejects spill", () => {
    const lng = -74.01;
    const lat = 40.71;
    const outline = squarePolygon(lng, lat, 0.0002);
    const insideMulti: MultiPolygon = {
      type: "MultiPolygon",
      coordinates: [
        squarePolygon(lng, lat, 0.00004).coordinates,
        squarePolygon(lng + 0.00005, lat + 0.00004, 0.00003).coordinates,
      ],
    };
    const spillMulti: MultiPolygon = {
      type: "MultiPolygon",
      coordinates: [
        squarePolygon(lng, lat, 0.00004).coordinates,
        squarePolygon(lng + 0.0025, lat, 0.00004).coordinates,
      ],
    };
    const mapInside = mockOpenmapTilesMap([{ id: 2410292530, geometry: insideMulti }]);
    const mapSpill = mockOpenmapTilesMap([{ id: 999, geometry: spillMulti }]);
    assert.equal(isTileIdUnsafeToColorByState(mapInside, 2410292530, lng, lat, outline), false);
    assert.equal(isTileIdUnsafeToColorByState(mapSpill, 999, lng, lat, outline), true);
  });
});

describe("NYC buildings PMTiles selection", () => {
  it("findBidForCatalogId resolves one bid across multiple parts with the same cid", () => {
    const lng = -74.01317425;
    const lat = 40.7130098;
    const bid = "bin:1088469";
    const partA = squarePolygon(lng, lat, 0.00002);
    const partB = squarePolygon(lng + 0.00004, lat + 0.00003, 0.00002);
    const features = [
      {
        id: bid,
        geometry: partA,
        properties: { bid, cid: OWTC, h: 400, mh: 33 },
      },
      {
        id: bid,
        geometry: partB,
        properties: { bid, cid: OWTC, h: 120, mh: 0 },
      },
    ];
    const map = mockNycBuildingsMap(features);
    (map as MapLibreMap & { __setRendered: (f: unknown[]) => void }).__setRendered(features);
    const resolved = findBidForCatalogId(map, OWTC, [lng, lat]);
    assert.equal(resolved, bid);
  });

  it("bid and cid helpers read NYC building properties", () => {
    assert.equal(
      catalogIdFromBuildingProperties({ cid: OWTC, bid: "bin:1" }),
      OWTC,
    );
    assert.equal(
      bidFromBuildingFeature({ id: "bin:1000059", properties: { bid: "bin:1000059" } }),
      "bin:1000059",
    );
  });
});

describe("explore basemap 3D buildings layer", () => {
  it("keeps context extrusions visible at the default atlas zoom", () => {
    const style = withExploreBasemapBuildings(
      {
        version: 8,
        sources: { openmaptiles: { type: "vector", url: "https://example.test/tiles" } },
        layers: [{ id: "background", type: "background", paint: { "background-color": "#eee" } }],
      },
      { nycBuildings: true },
    );
    const layer = style.layers.find((row) => row.id === CONTEXT_BUILDINGS_LAYER_ID);
    assert.ok(layer);
    const maxzoom = "maxzoom" in layer ? layer.maxzoom : undefined;
    assert.ok(maxzoom === undefined || maxzoom > DEFAULT_ATLAS_CAMERA.zoom);
  });
});

describe("atlas interaction regressions", () => {
  it("returns the same eight neighbors as an exhaustive distance sort", async () => {
    const { getBuilding, getLocation } = await import("./catalog");
    const { derived, points } = buildAtlas();
    const located = points.points.map(({ id }) => ({ id, point: getLocation(getBuilding(id)!).point! }));
    for (const origin of located.filter((_, i) => i % 401 === 0)) {
      const expected = located.filter(row => row.id !== origin.id)
        .map(row => ({ id: row.id, distance: distanceMeters(origin.point, row.point) }))
        .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id))
        .slice(0, 8).map(row => row.id);
      assert.deepEqual(derived.nearbyFor(origin.id), expected);
    }
  });

  it("only updates changed pin states and reapplies filters on a replacement source", async () => {
    const { syncAtlasFilterDimming } = await import("./atlas-filter-map");
    let source = {};
    const writes: [string, boolean][] = [];
    const map = {
      getSource: () => source,
      setFeatureState: ({ id }: { id: string }, { dimmed }: { dimmed: boolean }) => writes.push([id, dimmed]),
    } as unknown as MapLibreMap;
    for (const ids of [[], ["a"], ["a"], ["b"]]) syncAtlasFilterDimming(map, new Set(ids));
    source = {};
    syncAtlasFilterDimming(map, new Set(["b"]));
    assert.deepEqual(writes, [["a", true], ["a", false], ["b", true], ["b", true]]);
  });

  it("counts each filter independently of its own selection", async () => {
    const { EMPTY_ATLAS_FILTERS, pointMatchesFilters } = await import("./atlas-filters");
    const { architectFacetOptions, styleFacetOptions } = await import("./atlas-filter-facets");
    const { points } = buildAtlas().points;
    const base = { ...EMPTY_ATLAS_FILTERS, borough: "Manhattan", photo: true };
    const matching = points.filter(point => pointMatchesFilters(point, base));
    for (const option of architectFacetOptions(points, { ...base, arch: "other" }, {})) {
      assert.equal(option.count, matching.filter(point => point.architectKeys.includes(option.value)).length);
    }
    for (const option of styleFacetOptions(points, { ...base, styleRec: "other" }, {})) {
      assert.equal(option.count, matching.filter(point => point.styleKeys.includes(option.value)).length);
    }
  });
});

describe("public records on building pages", () => {
  it("keeps LPC dates separate from measurements shared by a whole tax lot", async () => {
    const { publicRecordRows } = await import("./official-facts");
    const rows = publicRecordRows([
      { field: "construction_date", source: "lpc_buildings", scope: "building", value: { text: "1890–1892" } },
      { field: "building_area_sqft", source: "pluto", scope: "lot", value: 12500 },
      { field: "buildings_on_lot", source: "pluto", scope: "lot", value: 3 },
    ], { hasOwnFloors: false });
    assert.deepEqual(rows, [
      { label: "Construction date (LPC)", text: "1890–1892" },
      { label: "Building floor area", text: "12,500 sq ft", note: "tax lot record" },
      { label: "Buildings on the lot", text: "3", note: "tax lot record" },
    ]);
  });
});

describe("tower map identities", () => {
  it("separates the bank from the high-rise on the same tile feature", () => {
    const bank = { bid: "way:1229206093", cid: "nyc-7048a145-c268-583b-8711-80b84ec2e2ad" };
    assert.equal(mapFeatureId({ ...bank, h: 33.3 }), bank.cid);
    assert.equal(mapFeatureId({ ...bank, h: 324 }), BROOKLYN_TOWER);
    const points = buildAtlas().points.points;
    for (const [bid, name, year] of [
      ["way:1229206093", "The Brooklyn Tower, 9 DeKalb", "2022"],
      ["bin:1025451", "Hearst Tower", "2006"],
      ["way:261504064", "111 West 57th Street, new tower", "2022"],
    ]) {
      const point = points.find((item) => item.id === mapFeatureId({ bid, h: 324 }));
      assert.equal(point?.name, name);
      assert.equal(point?.year, year);
    }
  });

  it("restricts footprint estimates to modern standing buildings outside historic designations", () => {
    assert.equal(estimatedMapYear(2016, "standing", false), "c. 2016");
    assert.equal(estimatedMapYear(2016, "standing", true), null);
    assert.equal(estimatedMapYear(1900, "standing", false), null);
    assert.equal(estimatedMapYear(2025, "planned_approved", false), null);
    assert.equal(estimatedMapYear(undefined, "standing", false), null);
  });
});

describe("Browse categories", () => {
  it("ignores landmark categories and uses a named tax-lot district when available", async () => {
    const { historicDistrict } = await import("./official-facts");
    const lpc = { source: "lpc_buildings", field: "lpc_historic_district", scope: "building", value: "Individual Landmark" };
    const lot = { source: "pluto", field: "historic_district", scope: "lot", value: "Ladies' Mile Historic District" };
    assert.equal(historicDistrict([lpc]), null);
    assert.equal(historicDistrict([{ ...lpc, value: "Scenic Landmark" }]), null);
    assert.equal(historicDistrict([lpc, lot]), lot.value);
    assert.equal(historicDistrict([lot, { ...lpc, value: "SoHo-Cast Iron Historic District" }]), "SoHo-Cast Iron Historic District");
  });

  it("carries building type and district from the directory to the map and back", async () => {
    const { parseAtlasFilters, pointMatchesFilters, writeAtlasFilters } = await import("./atlas-filters");
    const { readBuildingsIndexParams, mapHomePathFromBuildingsFilters } = await import("./buildings-index");
    const district = "Upper West Side / Central Park West Historic District";
    const { filters } = readBuildingsIndexParams({ type: "Houses", district });
    const url = new URL(mapHomePathFromBuildingsFilters(filters), "https://example.org");
    const parsed = parseAtlasFilters(url.searchParams);
    const point = { ...buildAtlas().points.points[0], district, type: "Row House" };
    assert.ok(pointMatchesFilters(point, parsed));
    assert.ok(!pointMatchesFilters({ ...point, type: "School" }, parsed));
    assert.ok(!pointMatchesFilters({ ...point, district: undefined }, parsed));
    const params = new URLSearchParams();
    writeAtlasFilters(params, parsed);
    assert.equal(params.get("type"), "Houses");
    assert.equal(params.get("district"), district);
  });
});

describe("Homepage building callouts", () => {
  it("keeps clickable labels fixed when hovering nearby, distant and already labeled roofs", async () => {
    const { placeCallouts } = await import("./play-callouts");
    const space = { left: 420, right: 1300, top: 16, bottom: 700, phone: false };
    const points = buildAtlas().points.points;
    const roofs = [[500, 40], [560, 200], [620, 210], [980, 400], [1000, 760]]
      .map(([x, y], i) => ({ x, y, point: points[i] }));
    const names = (hover: typeof roofs[number] | null, historical = false) =>
      placeCallouts(roofs, space, hover, historical).map(label => label.point.id);
    assert.deepEqual(names(null), [points[1].id, points[3].id]);
    const fixed = placeCallouts(roofs, space, null, false);
    assert.deepEqual(placeCallouts(roofs, space, roofs[2], false), fixed);
    assert.deepEqual(placeCallouts(roofs, space, roofs[3], false), fixed);
    const full = { ...space, right: 1080, bottom: 540 };
    const extra = placeCallouts(roofs, full, { ...roofs[2], x: 570, y: 400 }, false);
    assert.deepEqual(extra.slice(0, 2), fixed);
    assert.equal(extra[2].preview, true);
    assert.equal(extra[2].point.id, points[2].id);
    assert.deepEqual(names(null, true), [points[1].id]);
    assert.deepEqual(placeCallouts(roofs, { ...space, bottom: 50 }, null, false), []);
  });
});
