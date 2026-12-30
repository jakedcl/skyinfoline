import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { createCatalogFiles } from "./catalog-files";
import { createExpression } from "@maplibre/maplibre-gl-style-spec";
import { BROOKLYN_TOWER, catalogIdExpression, hiddenRepeatLinks, mapFeatureId } from "./tower-shapes";
import { shapeLinks } from "./shape-links";
import { complexAccessoriesLeftOut, complexLinks, complexes } from "./complex-links";
import { bridgeByKey, bridgeTowerLinks, bridges } from "./bridge-links";
import { mapClickTarget } from "./map-places";
import { buildingPaint, bridgePaint } from "./play-map";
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

describe("vocabulary behavior before deduplication", () => {
  it("preserves the map, article, and selection vocabulary for 20 representative buildings", (t) => {
    const ids = [
      "nyc-fbb654a9-9f3e-56b1-aa7c-dc8dbfd1f882",
      "nyc-8bcd94ef-7bcc-5972-8484-5f52566418b3",
      "nyc-23c7eff9-7474-5892-834f-e201879564c9",
      "nyc-c27b44b2-bf54-54cd-a656-1957e41478a3",
      "nyc-f1cfb65c-4ccb-5db3-b1f4-ffb0dd1c49bc",
      "nyc-b9f1c83e-6da9-5990-ba37-4ed15e34a5f3",
      "nyc-01d05088-1b3b-57bd-8c8f-9d5a98c3bb03",
      "nyc-c7c0906c-fe3e-5026-8865-c9f2c907035b",
      "nyc-6d3510f8-bc6b-50fc-afad-c2ed8397c80c",
      "nyc-120c7527-c0ea-5c68-923d-dfcc917b37a0",
      "nyc-af82904f-4fa3-527d-ab6d-92b4c21c6fcf",
      "nyc-bb1f3871-715b-5478-a257-3b64a30d5582",
      "nyc-59d3b601-416b-563b-b6c0-54015bd3cb09",
      "nyc-6ad153de-b9b8-505d-8a96-9fa53a8e3f72",
      "nyc-c25c78df-3580-5306-9b30-7aa0ef7b1e6d",
      "nyc-d0dad60b-6781-56f6-9129-58f2e8a07612",
      "nyc-ea366c59-0efb-5d91-b792-c83e5fae7a8f",
      "nyc-1be1149f-79eb-50cf-8bed-ad59bcbbbe52",
      "nyc-831735d4-56e2-5bd0-b823-3e4707ebde07",
      "nyc-bea35de1-49c7-5ed9-b838-142d248f2b37",
    ];
    // Use only the committed export, with two synthetic LPC-only style records.
    // The isolated directory avoids changing any real catalog or snapshot.
    const fixture = mkdtempSync(path.join(tmpdir(), "skyinfoline-vocab-"));
    t.after(() => rmSync(fixture, { recursive: true, force: true }));
    symlinkSync(path.resolve("catalog"), path.join(fixture, "catalog"), "junction");
    mkdirSync(path.join(fixture, ".catalog"));
    writeFileSync(path.join(fixture, ".catalog", "official-facts.json"), JSON.stringify({
      [ids[18]]: [
        { field: "style", source: "lpc_buildings", scope: "building", value: "Art Deco / Gothic Revival" },
        { field: "architect_as_recorded", source: "lpc_buildings", scope: "building", value: "Cass W. Gilbert; Raymond M. Hood" },
      ],
      [ids[19]]: [{ field: "style", source: "lpc_buildings", scope: "building", value: "Beaux-Arts" }],
    }));
    const script = `
const path = require("node:path");
const root = process.argv[1];
const load = file => require(path.join(root, file + ".ts"));
const { atlasPoints } = load("atlas");
const { buildBuildingReference, architectIndexPath, styleIndexPath } = load("building-reference");
const { buildAtlasSelectionDetail } = load("atlas-selection-detail");
const points = new Map(atlasPoints().points.map(p => [p.id, p]));
const result = JSON.parse(process.argv[2]).map(id => {
  const p = points.get(id);
  const r = buildBuildingReference(id);
  const s = buildAtlasSelectionDetail(id);
  return [p.name, p.architectKey, p.architectKeys.join("|"), p.styleKeys.join("|"),
    r.architectKey, r.styleKeys.join("|"), r.primaryStyle?.styleKey ?? null,
    s.architectSlug, s.styleSlug, r.architectKey ? architectIndexPath(r.architectKey) : null];
});
console.log(JSON.stringify(result));`;
    const loader = createRequire(path.resolve("package.json")).resolve("tsx");
    const run = spawnSync(process.execPath, ["--import", loader, "-e", script, path.resolve("src/lib"), JSON.stringify(ids)], {
      cwd: fixture, encoding: "utf8",
    });
    assert.equal(run.status, 0, run.stderr || run.error?.message);
    // Name, map primary architect key, map architect keys, map styles, article
    // architect key, article styles, article catalog-only primary style,
    // selection architect/style slugs, and article architect link (in that order).
    const expected = [
      ["Engine Company/Squad 41", "alexander h stevens", "alexander h stevens", "renaissance revival", "alexander stevens", "renaissance revival", "renaissance revival", null, "renaissance-revival", "/architects/alexander-stevens"],
      ["West 261st Street", null, "", "gothic revival|italianate", "thomas l smith", "gothic revival|italianate", "gothic revival", null, "gothic-revival", "/architects/thomas-l-smith"],
      ["Emmanuel Baptist Church", "francis h kimball", "francis h kimball", "neo french gothic", "francis kimball", "neo french gothic", "neo french gothic", null, "neo-french-gothic", "/architects/francis-kimball"],
      ["Lincoln Club", "rudolph l daus", "rudolph l daus", "queen anne|french renaissance", "rudolphe l daus", "queen anne|french renaissance", "queen anne", null, "queen-anne", "/architects/rudolphe-l-daus"],
      ["National Title Guaranty Company", "corbett harrison and macmurray", "corbett harrison and macmurray|raw:corbett harrison and macmurray rene chamellan sculptor|rene chambellan", "art deco", "corbett harrison and macmurray", "art deco", "art deco", "corbett-harrison-and-macmurray", "art-deco", "/architects/corbett-harrison-and-macmurray"],
      ["New York and New Jersey Telephone and Telegraph Building", "rudolph l daus", "rudolph l daus", "beaux arts", "rudolphe l daus", "beaux arts", "beaux arts", null, "beaux-arts", "/architects/rudolphe-l-daus"],
      ["103 Riverside Drive House", "clarence true", "clarence true", "elizabethan revival", "clarence f true", "elizabethan revival", "elizabethan revival", null, "elizabethan-revival", "/architects/clarence-f-true"],
      ["173 East 73rd Street Building", "hobart a walker", "hobart a walker", "romanesque revival", "hobart h walker", "romanesque revival", "romanesque revival", null, "romanesque-revival", "/architects/hobart-h-walker"],
      ["Beaux-Arts Apartments", "raymond hood", "raymond hood", "international style|art moderne", "raymond m hood", "international style|art moderne", "international style", null, "international-style", "/architects/raymond-m-hood"],
      ["Gay Activists Alliance Firehouse (former Engine Company No. 13)", "napoleon le brun and sons", "napoleon le brun and sons", "neo grec|queen anne", "napoleon le brun and son", "neo grec|queen anne", "neo grec", null, "neo-grec", "/architects/napoleon-le-brun-and-son"],
      ["Gould Memorial Library", "mckim mead and white", "mckim mead and white|stanford white", "eclectic roman|classical", "mckim mead and white", "eclectic roman|classical", "eclectic roman", "mckim-mead-and-white", "eclectic-roman", "/architects/mckim-mead-and-white"],
      ["Brooklyn Public Library, Central Building", "alfred morton githens", "alfred morton githens|raw:alfred morton githens francis keally|francis keally", "modern classical|art deco", "alfred morton githens", "modern classical|art deco", "modern classical", "alfred-morton-githens", "modern-classical", "/architects/alfred-morton-githens"],
      ["McCarren Play Center", "aymar embury ii", "aymar embury ii|raw:aymar embury ii joseph l hautman henry ahrens g clarke|g clarke|henry ahrens|joseph l hautman", "art moderne|modern classical", "aymar embury ii", "art moderne|modern classical", "art moderne", "aymar-embury-ii", "art-moderne", "/architects/aymar-embury-ii"],
      ["Aeolian Building", "warren and wetmore", "warren and wetmore|raw:warren and wetmore arch james baird construction co bldr", "neoclassical|french renaissance", "warren and wetmore", "neoclassical|french renaissance", "neoclassical", "warren-and-wetmore", "neoclassical", "/architects/warren-and-wetmore"],
      ["Cathedral Church of St. John the Divine", "heins and lafarge", "heins and lafarge|ralph adams cram", "gothic|byzanitne|gothic revival", "heins and lafarge", "gothic|byzanitne|gothic revival", "gothic", "heins-and-lafarge", "gothic", "/architects/heins-and-lafarge"],
      ["Church Missions House / now Protestant Welfare Agencies Building", "robert williams gibson", "edward j neville stent|robert williams gibson|raw:robert williams gibson edward j neville stent", "medieval town hall|renaissance", "robert williams gibson", "medieval town hall|renaissance", "medieval town hall", "robert-williams-gibson", "medieval-town-hall", "/architects/robert-williams-gibson"],
      ["Fred F. French Building", "h douglas ives", "h douglas ives|raw:h douglas ives sloan and robertson|sloan and robertson", "art deco|near eastern", "h douglas ives", "art deco|near eastern", "art deco", "h-douglas-ives", "art-deco", "/architects/h-douglas-ives"],
      ["Manhattan Company Building", "h craig severance", "h craig severance|raw:h craig severance yasuo matsui shreve and lamb|shreve and lamb|yasuo matsui", "art deco|modernized french gothic", "h craig severance", "art deco|modernized french gothic", "art deco", "h-craig-severance", "art-deco", "/architects/h-craig-severance"],
      ["1771-1777 Andrews Avenue South", "cass gilbert", "cass gilbert|raymond hood", "art deco|gothic revival", "cass w gilbert", "art deco|gothic revival", null, null, null, "/architects/cass-w-gilbert"],
      ["1 WEST KINGSBRIDGE RD", null, "", "beaux arts", null, "beaux arts", null, null, "beaux-arts", null],
    ];
    assert.deepEqual(JSON.parse(run.stdout), expected);
  });

  it("preserves the article's trimmed route links", async () => {
    const { architectIndexPath, styleIndexPath } = await import("./building-reference");
    assert.equal(architectIndexPath("  cass   gilbert "), "/architects/cass-gilbert");
    assert.equal(styleIndexPath("  art   deco "), "/styles/art-deco");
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

  it("gives every part of One57 to One57, not the dancing school next door", () => {
    const one57 = "nyc-e16ff9e0-b85b-5b99-bc12-1244c8f5eff4";
    const compiled = createExpression(catalogIdExpression, "layers");
    assert.equal(compiled.result, "success");
    if (compiled.result !== "success") return;
    for (const h of [30, 125, 306]) {
      const properties = { bid: "way:260283692", cid: "nyc-6f68746a-93db-54f5-b6c4-867fa9219721", h };
      assert.equal(mapFeatureId(properties), one57);
      assert.equal(compiled.value.evaluate({ zoom: 14 }, { type: "Polygon", properties } as never), one57);
    }
    assert.equal(buildAtlas().points.points.find((point) => point.id === one57)?.name, "One57");
  });

  it("links map shapes that have no catalog id to their pages", () => {
    const ids = Object.values(shapeLinks);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) assert.match(id, /^nyc-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    assert.equal(Object.keys(shapeLinks).length, 101);
    assert.equal(shapeLinks["way:1275711615"], "nyc-83a7bbb7-412a-41f5-841e-03888784b14c");
    assert.equal(shapeLinks["bin:3058411"], "nyc-0c8da710-2600-4370-a192-ae8ba13e69df");
    assert.equal(shapeLinks["bin:1083350"], "nyc-e0b15f8a-abe3-4e8d-8dbb-89530aaf9540");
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

  it("keeps reviewed complex member links as data only", () => {
    assert.deepEqual(complexes.map((complex) => [complex.key, complex.mapYear]), [
      ["stuyvesant-town-peter-cooper-village", 1947],
      ["knickerbocker-village", 1935],
      ["vladeck", 1940],
    ]);
    const keys = new Set(complexes.map((complex) => complex.key));
    const counts = { "stuyvesant-town-peter-cooper-village": 0, "knickerbocker-village": 0, vladeck: 0 };
    for (const [bid, key] of Object.entries(complexLinks)) {
      assert.match(bid, /^(bin|way|rel|mrel):\d+$/);
      assert.equal(keys.has(key), true, bid);
      counts[key] += 1;
    }
    assert.equal(counts["stuyvesant-town-peter-cooper-village"], 53);
    assert.equal(counts["knickerbocker-village"], 2);
    assert.equal(counts.vladeck, 24);
    assert.equal(Object.keys(complexLinks).length, 79);
    assert.equal(complexLinks["bin:1077585"], "knickerbocker-village");
    assert.equal(complexLinks["bin:1077591"], "knickerbocker-village");
    assert.equal(shapeLinks["bin:1077585"], "nyc-abc2975b-8f05-45bd-b9a1-9454b58f91ad");
    assert.equal(shapeLinks["bin:1077591"], "nyc-69357643-0ef7-4c5a-a634-50d52cf4569b");
    for (const accessory of complexAccessoriesLeftOut) {
      if (accessory.bid) assert.equal(complexLinks[accessory.bid], undefined, accessory.bid);
    }
    assert.equal(complexLinks["bin:1082864"], undefined);
    assert.equal(complexLinks["bin:1083679"], undefined);
    assert.equal(complexLinks["way:886044254"], undefined);
  });

  it("links only the reviewed bridge towers and keeps catalog pages on dated complex members", () => {
    assert.equal(bridges.length, 35);
    assert.equal(bridgeByKey["brooklyn-bridge"]?.year, 1883);
    assert.deepEqual(Object.keys(bridgeTowerLinks).sort(), [
      "way:1016434034", "way:1016434035", "way:1016487154", "way:1016487155", "way:1016487157",
      "way:1016487159", "way:1016642058", "way:1016642060", "way:1016642595", "way:1016642596",
      "way:1016646456", "way:1016646459", "way:1255353996", "way:1255363983", "way:266199260",
      "way:317352033", "way:317352708",
    ].sort());
    assert.equal(bridgeTowerLinks["bin:3000080"], undefined);
    assert.equal(mapFeatureId({ bid: "bin:3000080", cid: "nyc-dfe3a196-f78c-46ea-8959-e8ea51a148dd" }), "nyc-dfe3a196-f78c-46ea-8959-e8ea51a148dd");
    assert.equal(mapFeatureId({ bid: "bin:1077585" }), "nyc-abc2975b-8f05-45bd-b9a1-9454b58f91ad");
    assert.equal(mapFeatureId({ bid: "bin:1077591" }), "nyc-69357643-0ef7-4c5a-a634-50d52cf4569b");
    const catalogIds = new Set([
      "nyc-abc2975b-8f05-45bd-b9a1-9454b58f91ad",
      "nyc-69357643-0ef7-4c5a-a634-50d52cf4569b",
    ]);
    assert.deepEqual(mapClickTarget({ bid: "bin:1077585" }, catalogIds), {
      type: "building", id: "nyc-abc2975b-8f05-45bd-b9a1-9454b58f91ad",
    });
    assert.deepEqual(mapClickTarget({ bid: "bin:1082644" }, catalogIds), {
      type: "place",
      place: {
        id: "complex:stuyvesant-town-peter-cooper-village",
        kind: "complex",
        key: "stuyvesant-town-peter-cooper-village",
        name: "Stuyvesant Town–Peter Cooper Village",
        year: 1947,
      },
    });
    assert.deepEqual(mapClickTarget({ bid: "way:1255363983" }, catalogIds), {
      type: "place",
      place: { id: "bridge:brooklyn-bridge", kind: "bridge", key: "brooklyn-bridge", name: "Brooklyn Bridge", year: 1883 },
    });
    const decks = JSON.parse(readFileSync(new URL("../../public/nyc-bridge-decks.geojson", import.meta.url), "utf8")) as {
      features: { properties: { key: string; year: number; kind: string } }[];
    };
    assert.equal(decks.features.length, 41);
    for (const feature of decks.features) {
      assert.equal(bridgeByKey[feature.properties.key]?.year, feature.properties.year, feature.properties.key);
    }
    assert.equal(decks.features.filter((feature) => feature.properties.kind === "tower").length, 2);
    const points = buildAtlas().points.points;
    const paint = buildingPaint(points);
    for (const expression of [paint["fill-extrusion-color"], paint["fill-extrusion-height"], bridgePaint()["fill-extrusion-color"]]) {
      const compiled = createExpression(expression, "layers");
      assert.equal(compiled.result, "success");
    }
    const yearOf = (id: string) => points.find((point) => point.id === id)?.year;
    assert.equal(yearOf("nyc-abc2975b-8f05-45bd-b9a1-9454b58f91ad"), "c. 1935");
    assert.equal(yearOf("nyc-69357643-0ef7-4c5a-a634-50d52cf4569b"), "c. 1935");
  });

  it("points hidden-repeat tower shapes at the visible catalog records", async () => {
    const { hiddenRepeats } = await import("./catalog");
    for (const id of [...Object.values(shapeLinks), ...Object.values(hiddenRepeatLinks)]) {
      assert.equal(hiddenRepeats.has(id), false, id);
    }
    assert.equal(mapFeatureId({ bid: "bin:1090192", cid: "nyc-41c07814-f87c-4a2c-b308-93f4e468233b", h: 237 }), "nyc-91768463-8b53-5132-9b5d-10add0856fa8");
    assert.equal(mapFeatureId({ bid: "bin:1088749", cid: "nyc-c84197a3-227e-4085-bce3-c601525ab903", h: 213.4 }), "nyc-eaf14cd2-449a-5c17-9b96-f8f6acbcb903");
    assert.equal(mapFeatureId({ bid: "bin:1087769", cid: "nyc-5208f158-2978-4be7-b87d-235e9ffeed6b", h: 188 }), "nyc-5208f158-2978-4be7-b87d-235e9ffeed6b");
    const compiled = createExpression(catalogIdExpression, "layers");
    assert.equal(compiled.result, "success");
    if (compiled.result !== "success") return;
    const evaluate = (properties: Record<string, unknown>) =>
      compiled.value.evaluate({ zoom: 14 }, { type: "Polygon", properties } as never);
    assert.equal(evaluate({ bid: "bin:1090192", cid: "nyc-41c07814-f87c-4a2c-b308-93f4e468233b", h: 237 }), "nyc-91768463-8b53-5132-9b5d-10add0856fa8");
    assert.equal(evaluate({ bid: "bin:1088749", cid: "nyc-c84197a3-227e-4085-bce3-c601525ab903", h: 213.4 }), "nyc-eaf14cd2-449a-5c17-9b96-f8f6acbcb903");
    assert.equal(evaluate({ bid: "bin:1087769", cid: "nyc-5208f158-2978-4be7-b87d-235e9ffeed6b", h: 188 }), "nyc-5208f158-2978-4be7-b87d-235e9ffeed6b");
    const points = buildAtlas().points.points;
    assert.equal(points.find((item) => item.id === "nyc-91768463-8b53-5132-9b5d-10add0856fa8")?.name, "50 West Street");
    assert.equal(points.find((item) => item.id === "nyc-eaf14cd2-449a-5c17-9b96-f8f6acbcb903")?.name, "Metropolitan Life Insurance Company Tower");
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

describe("Shared catalog filter URL dialects", () => {
  it("retains the historical map aliases and distinct list URL meanings", async () => {
    const { parseAtlasFilters, writeAtlasFilters, readListFilters, readExploreFilters, writeBuildingsMapFilters } = await import("./catalog-filter-url");
    const raw = { q: " woolworth ", type: "Houses", district: "Test District", borough: "Manhattan",
      status: "standing", era: "setback_and_art_deco", style: "art-deco", architect: "cass-gilbert", designation: "landmark", photo: "yes" };
    const list = readListFilters(raw);
    assert.deepEqual(list, { ...raw, q: "woolworth" });
    const handoff = writeBuildingsMapFilters(list);
    assert.equal(handoff, "q=woolworth&type=Houses&district=Test+District&borough=Manhattan&era=setback_and_art_deco&status=standing&lm=1&styleSlug=art-deco&arch=cass+gilbert&photo=1");
    const map = parseAtlasFilters(new URLSearchParams(handoff));
    assert.equal(map.styleSlug, "art-deco");
    assert.equal(map.style, "");
    assert.equal(map.arch, "cass gilbert");
    assert.equal(map.landmark, true);
    assert.equal(map.photo, true);
    assert.deepEqual(parseAtlasFilters(new URLSearchParams("styleKey=art+deco&architect=cass-gilbert&photo=no&designation=nrhp")),
      { ...parseAtlasFilters(new URLSearchParams()), style: "art deco", arch: "cass gilbert", photoNo: true, designation: "nrhp" });
    const encoded = new URLSearchParams();
    writeAtlasFilters(encoded, map);
    assert.deepEqual(parseAtlasFilters(encoded), map);
    const explore = readExploreFilters({ ...raw, match: "words" }, ["Houses"]);
    assert.deepEqual(explore, { q: "woolworth", borough: "Manhattan", status: "standing",
      era: "setback_and_art_deco", type: "Houses", designation: "landmark", match: "words" });
    assert.equal(readExploreFilters({ type: "Houses" }, []).type, "");
    assert.equal(readListFilters({ photo: "1", q: ["a", "b"] }).photo, "");
    assert.equal(readListFilters({ q: ["a", "b"] }).q, "");
    assert.equal(parseAtlasFilters(new URLSearchParams("borough=+Manhattan+")).borough, "");
    assert.equal(readListFilters({ borough: " Manhattan " }).borough, "Manhattan");
  });

  it("retains substring and word-start search modes", async () => {
    const { matchSearchText } = await import("./search-text");
    assert.equal(matchSearchText("substring-words", "post", "apostle"), true);
    assert.equal(matchSearchText("word-start", "post", "apostle"), false);
    assert.equal(matchSearchText("substring-words", "building woolworth", "woolworth building"), true);
    assert.equal(matchSearchText("word-start", "Wool Bldg", "Woolworth Building"), true);
    assert.equal(matchSearchText("word-start", "unknown", "Woolworth Building"), false);
  });
});
