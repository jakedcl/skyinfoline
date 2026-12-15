import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { atlasSearch } from "./atlas";
import { searchAtlasIndex } from "./atlas-search";
import { wordStartMatch } from "./search-text";

describe("atlas palette search", () => {
  it('"post" returns 3 architects, 24 buildings, and 1 style without matching Apostle', () => {
    const index = atlasSearch();
    const results = searchAtlasIndex(index, "post");
    const buildingMatches = index.buildings.filter((row) => wordStartMatch("post", row.nameQuery));

    assert.equal(buildingMatches.length, 24, "building matches");
    assert.equal(results.architects.length, 3, "architect matches");
    assert.equal(results.styles.length, 1, "style matches");

    const apostle = index.buildings.find((row) => row.name.includes("Apostle"));
    assert.ok(apostle, "Apostle building should exist in the index");
    assert.equal(wordStartMatch("post", apostle.nameQuery), false);
    assert.equal(
      results.buildings.some((row) => row.id === apostle.id),
      false,
      "Apostle should not match post",
    );
  });
});