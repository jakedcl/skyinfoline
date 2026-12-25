import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCatalogFiles } from "./catalog-files";
import { createExpression } from "@maplibre/maplibre-gl-style-spec";
import { BROOKLYN_TOWER, catalogIdExpression, mapFeatureId } from "./tower-shapes";
import { shapeLinks } from "./shape-links";
import { buildAtlas, distanceMeters, estimatedMapYear } from "./atlas";
import {
  CONTEXT_BUILDINGS_LAYER_ID,
  withExploreBasemapBuildings,
} from "./map-basemap-3d";
import { DEFAULT_ATLAS_CAMERA } from "./atlas-camera";
import type { Map as MapLibreMap } from "maplibre-gl";

const WOOLWORTH = "nyc-82536d53-eb1f-55cb-9adc-737954acf714";
const TRANSPORTATION = "nyc-7bd6b1f0-5eb7-4105-8f13-a6a0f61cf49c";

describe("catalog file resolution", () => {
  it("keeps snapshot-required rows, alias fallback, and snapshot-only optional files separate", (t) => {
    const root = mkdtempSync(path.join(tmpdir(), "skyinfoline-catalog-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const write = (file: string, content: string) => writeFileSync(path.join(root, file), content);
    mkdirSync(path.join(root, "catalog"));
    mkdirSync(path.join(root, ".catalog"));
    write("catalog/buildings.jsonl", '{"id":"committed"}\n\n');
    write("catalog/architect-aliases.json", JSON.stringify({ entries: [
      { alias: "Cass W. Gilbert", canonical: "Cass Gilbert" },
    ] }));
    write("catalog/official-facts.json", '{"wrong":true}');
    const local = createCatalogFiles(root);
    assert.deepEqual(local.readRows("buildings.jsonl"), [{ id: "committed" }]);
    assert.deepEqual(local.readSnapshotJson("official-facts.json", {}), {});
    assert.equal(local.loadArchitectAliases().get("cass w gilbert"), "Cass Gilbert");

    write(".catalog/source-freshness.json", '["snapshot-only"]');
    assert.deepEqual(local.readSnapshotJson("source-freshness.json", []), ["snapshot-only"]);

    write(".catalog/buildings.jsonl", '{"id":"snapshot"}\n');
    const snapshot = createCatalogFiles(root);
    assert.deepEqual(snapshot.readRows("buildings.jsonl"), [{ id: "snapshot" }]);
    assert.throws(() => snapshot.readRows("source-registry.jsonl"), { code: "ENOENT" });
    assert.equal(snapshot.loadArchitectAliases().get("cass w gilbert"), "Cass Gilbert");
    assert.strictEqual(snapshot.loadArchitectAliases(), snapshot.loadArchitectAliases());

    write(".catalog/architect-aliases.json", JSON.stringify({ entries: [
      { alias: "Cass W. Gilbert", canonical: "Snapshot canonical" },
      { alias: "Cass W Gilbert", canonical: "Last entry wins" },
    ] }));
    const withAliases = createCatalogFiles(root);
    assert.equal(withAliases.loadArchitectAliases().get("cass w gilbert"), "Last entry wins");
    write(".catalog/official-facts.json", '{"building":[]}');
    assert.deepEqual(withAliases.readSnapshotJson("official-facts.json", {}), { building: [] });
    write(".catalog/official-facts.json", "malformed");
    assert.throws(() => withAliases.readSnapshotJson("official-facts.json", {}), SyntaxError);
  });
});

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

  it("links map shapes that have no catalog id to their pages", () => {
    const ids = Object.values(shapeLinks);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) assert.match(id, /^nyc-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    assert.equal(mapFeatureId({ bid: "way:457386018" }), "nyc-0527c49d-d549-433b-a66b-6fc459ba16b0");
    assert.equal(mapFeatureId({ bid: "way:457386018", cid: "nyc-kept" }), "nyc-kept");
    assert.equal(mapFeatureId({ bid: "bin:0" }), null);
    const compiled = createExpression(catalogIdExpression, "layers");
    assert.equal(compiled.result, "success");
    if (compiled.result !== "success") return;
    const evaluate = (properties: Record<string, unknown>) =>
      compiled.value.evaluate({ zoom: 14 }, { type: "Polygon", properties } as never);
    assert.equal(evaluate({ bid: "way:457386018", h: 250 }), "nyc-0527c49d-d549-433b-a66b-6fc459ba16b0");
    assert.equal(evaluate({ bid: "way:1229206093", h: 324 }), BROOKLYN_TOWER);
    assert.equal(evaluate({ bid: "bin:0", h: 9 }), "");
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
  it("keeps the top landmark, skips crowded and clipped roofs and gives hover priority", async () => {
    const { placeCallouts } = await import("./play-callouts");
    const space = { left: 420, right: 1300, top: 16, bottom: 700, phone: false };
    const points = buildAtlas().points.points;
    const roofs = [[500, 40], [560, 200], [620, 210], [980, 400], [1000, 760]]
      .map(([x, y], i) => ({ x, y, point: points[i] }));
    const names = (hover: typeof roofs[number] | null, historical = false) =>
      placeCallouts(roofs, space, hover, historical).map(label => label.point.id);
    assert.deepEqual(names(null), [points[1].id, points[3].id]);
    assert.deepEqual(names(roofs[2]), [points[2].id, points[3].id]);
    assert.deepEqual(names(null, true), [points[1].id]);
    assert.deepEqual(placeCallouts(roofs, { ...space, bottom: 50 }, null, false), []);
  });
});
