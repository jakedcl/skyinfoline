import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { catalogFiles } from "./catalog-files";
import { getBuilding, publicBuildings } from "./catalog";
import {
  buildingsNear, catalogGaps, catalogInfo, getBuildingDetail, MCP_LIMITS, McpInputError,
  searchCatalog, viewingSpots,
} from "./mcp-catalog";
import viewingSpotsJson from "./viewing-spots.json";

const WOOLWORTH = "nyc-82536d53-eb1f-55cb-9adc-737954acf714";
const CHRYSLER = "nyc-86fdfbd6-c018-5e60-8992-539ab94b9b20";
const ESB = "nyc-dec828ec-dc99-5f57-9dac-7e702766d997";

function assertPublicIds(ids: (string | null | undefined)[]) {
  for (const id of ids) {
    if (!id) continue;
    assert.ok(getBuilding(id), `expected public building ${id}`);
  }
}

function assertPhotoCredits(photos: { license: string; attribution: string }[]) {
  for (const photo of photos) {
    assert.ok(photo.license.trim(), "photo license must be non-empty");
    assert.ok(photo.attribution.trim(), "photo attribution must be non-empty");
  }
}

describe("mcp catalog search", () => {
  it("ranks Woolworth first for Woolworth", () => {
    const result = searchCatalog({ query: "Woolworth" });
    assert.ok(result.results.length > 0);
    assert.equal(result.results[0]?.id, WOOLWORTH);
    assert.equal(result.results[0]?.year, "1913");
    assertPublicIds(result.results.map((row) => row.id));
    if (result.results[0]?.photo) assertPhotoCredits([result.results[0].photo]);
  });

  it("finds Woolworth for architect cass gilbert", () => {
    const result = searchCatalog({ architect: "cass gilbert", limit: 25 });
    assert.ok(result.results.some((row) => row.id === WOOLWORTH));
    assertPublicIds(result.results.map((row) => row.id));
  });

  it("finds Chrysler and the Empire State Building for art deco in Manhattan", () => {
    const result = searchCatalog({ style: "art deco", borough: "manhattan", limit: 25 });
    const ids = result.results.map((row) => row.id);
    assert.ok(ids.includes(CHRYSLER), "Chrysler");
    assert.ok(ids.includes(ESB), "Empire State Building");
    assert.equal(result.facets_used.borough, "Manhattan");
    assertPublicIds(ids);
  });

  it("clamps limit to 25", () => {
    const result = searchCatalog({ borough: "Manhattan", limit: 100 });
    assert.ok(result.returned <= MCP_LIMITS.searchMax);
    assert.ok(result.results.length <= 25);
    assert.equal(result.results.length, result.returned);
  });

  it("throws when no query or filter is given", () => {
    assert.throws(() => searchCatalog({}), (error: unknown) => {
      assert.ok(error instanceof McpInputError);
      assert.match(error.message, /Give a query or at least one filter/);
      return true;
    });
  });

  it("throws when free text is over the character cap", () => {
    const query = "x".repeat(MCP_LIMITS.textMaxChars + 1);
    assert.throws(() => searchCatalog({ query }), McpInputError);
  });

  it("throws for an unknown borough and lists allowed values", () => {
    assert.throws(() => searchCatalog({ borough: "Narnia" }), (error: unknown) => {
      assert.ok(error instanceof McpInputError);
      assert.match(error.message, /Manhattan/);
      assert.match(error.message, /Brooklyn/);
      return true;
    });
  });
});

describe("mcp catalog building detail", () => {
  it("returns the same Woolworth id from id, path, URL, and exact name", () => {
    const byId = getBuildingDetail(WOOLWORTH);
    const byPath = getBuildingDetail(`/buildings/${WOOLWORTH}`);
    const byUrl = getBuildingDetail(`https://skyinfoline.dcldev.com/buildings/${WOOLWORTH}?from=mcp#top`);
    const byName = getBuildingDetail("Woolworth Building");
    assert.equal(byId?.id, WOOLWORTH);
    assert.equal(byPath?.id, WOOLWORTH);
    assert.equal(byUrl?.id, WOOLWORTH);
    assert.equal(byName?.id, WOOLWORTH);
    assert.equal(byId?.year, "1913");
    assert.ok(byId?.people.some((person) => person.name.includes("Cass Gilbert")));
    assert.ok(byId?.styles.some((style) => /gothic/i.test(style)));
    assert.equal(byId?.era?.key, "pre_zoning_boom");
    assertPublicIds([byId?.id, byPath?.id, byUrl?.id, byName?.id]);
    assertPhotoCredits(byId?.photos ?? []);
    if (byId?.photo) assertPhotoCredits([byId.photo]);
  });

  it("returns Chrysler and Empire State details used by search checks", () => {
    const chrysler = getBuildingDetail(CHRYSLER);
    const esb = getBuildingDetail(ESB);
    assert.equal(chrysler?.year, "1930");
    assert.ok(chrysler?.people.some((person) => person.name.includes("William Van Alen")));
    assert.ok(chrysler?.styles.some((style) => /art deco/i.test(style)));
    assert.equal(esb?.year, "1931");
    assert.ok(esb?.people.some((person) => person.name.includes("Shreve, Lamb & Harmon")));
    assert.ok(esb?.styles.some((style) => /art deco/i.test(style)));
    assertPhotoCredits([...(chrysler?.photos ?? []), ...(esb?.photos ?? [])]);
  });

  it("returns null for a non-public id", () => {
    const hidden = catalogFiles.readRows<{ id: string }>("buildings.jsonl")
      .map((row) => row.id)
      .find((id) => !getBuilding(id));
    assert.equal(getBuildingDetail(hidden ?? "nyc-00000000-0000-0000-0000-000000000000"), null);
    assert.equal(getBuildingDetail("nyc-00000000-0000-0000-0000-000000000000"), null);
  });
});

describe("mcp catalog nearby", () => {
  it("returns Woolworth first within 300 m of its point, sorted by distance", () => {
    const woolworth = getBuilding(WOOLWORTH);
    assert.ok(woolworth);
    const detail = getBuildingDetail(WOOLWORTH);
    assert.ok(detail?.lat != null && detail.lng != null);
    const result = buildingsNear({ lat: detail.lat, lng: detail.lng, radius_m: 300 });
    assert.ok(result.results.length > 0);
    assert.equal(result.results[0]?.id, WOOLWORTH);
    assert.ok((result.results[0]?.distance_m ?? 99) < 50);
    for (let i = 1; i < result.results.length; i++) {
      assert.ok(result.results[i]!.distance_m >= result.results[i - 1]!.distance_m);
    }
    assertPublicIds(result.results.map((row) => row.id));
  });

  it("throws for a 5000 m radius and for latitude 0", () => {
    assert.throws(() => buildingsNear({ lat: 40.71246, lng: -74.00814, radius_m: 5000 }), McpInputError);
    assert.throws(() => buildingsNear({ lat: 0, lng: -74.00814 }), McpInputError);
  });
});

describe("mcp catalog viewing spots", () => {
  it("returns every landmark in the JSON", () => {
    const result = viewingSpots({});
    const names = (viewingSpotsJson as { name: string }[]).map((row) => row.name);
    assert.deepEqual(result.available, names);
    assert.equal(result.results.length, names.length);
    assert.equal(result.page_url, "https://skyinfoline.dcldev.com/views");
    assertPublicIds(result.results.map((row) => row.building_id));
  });

  it("maps chrysler to the Chrysler Building id", () => {
    const result = viewingSpots({ landmark: "chrysler" });
    assert.equal(result.results.length, 1);
    assert.equal(result.results[0]?.building_id, CHRYSLER);
    assert.ok(result.results[0].spots.length > 0);
    for (const spot of result.results[0].spots) assert.ok(spot.visible_pct > 0 && spot.visible_pct <= 100 && spot.look_up_deg > 0);
    assertPublicIds([result.results[0]?.building_id]);
  });
});

describe("mcp catalog gaps and info", () => {
  it("keeps gap counts within the public total and pages public ids", () => {
    const result = catalogGaps({ limit: 10 });
    assert.ok(result.counts.year <= result.public_total);
    assert.ok(result.counts.photo <= result.public_total);
    assert.ok(result.counts.map_point <= result.public_total);
    assert.ok(result.counts.map_outline <= result.public_total);
    assert.equal(result.public_total, publicBuildings.length);
    assert.ok(result.results.length <= 10);
    assert.ok(result.returned <= 10);
    assertPublicIds(result.results.map((row) => row.id));
  });

  it("reports catalog snapshot info", () => {
    const info = catalogInfo();
    assert.equal(info.name, "SkyInfoLine");
    assert.equal(info.buildings_public, publicBuildings.length);
    assert.ok(info.with_point <= info.buildings_public);
    assert.ok(info.with_photo <= info.buildings_public);
    assert.equal(info.generated_note, "Data is a build-time snapshot; it changes on the next deploy.");
    assert.equal(info.photo_license_note, "Photos keep their own licenses; always show the attribution field.");
  });
});
