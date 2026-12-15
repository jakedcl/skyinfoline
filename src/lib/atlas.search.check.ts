import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { atlasSearch } from "./atlas";
import { searchAtlasIndex } from "./atlas-search";
import { searchBuildings } from "./catalog";
import { wordStartMatch } from "./search-text";

const emptyExploreFilters = {
  borough: "",
  status: "",
  era: "",
  type: "",
  designation: "",
};

describe("atlas palette search", () => {
  it('"post" returns 3 architects, 24 buildings, and style spellings without matching Apostle', () => {
    const index = atlasSearch();
    const results = searchAtlasIndex(index, "post");

    const buildingMatches = index.buildings.filter((row) => wordStartMatch("post", row.nameQuery));
    assert.equal(buildingMatches.length, 24, "building matches");
    assert.equal(results.buildings.total, 24, "building total in palette");
    assert.equal(results.architects.total, 3, "architect matches");
    assert.ok(results.buildings.items.length <= 8, "palette previews at most 8 buildings");
    assert.ok(results.buildings.total > results.buildings.items.length, "palette should truncate building preview");

    const styleMatches = index.styles.filter((row) => wordStartMatch("post", row.name));
    const styleNames = styleMatches.map((row) => row.name).sort();
    assert.equal(results.styles.total, styleMatches.length);
    for (const name of styleNames) {
      assert.ok(
        name === "Postmodern" || name === "Post-Modern",
        `unexpected style name for post search: ${name}`,
      );
    }
    if (styleNames.length === 2) {
      assert.deepEqual(styleNames, ["Post-Modern", "Postmodern"]);
    }

    const apostle = index.buildings.find((row) => row.name.includes("Apostle"));
    assert.ok(apostle, "Apostle building should exist in the index");
    assert.equal(wordStartMatch("post", apostle.nameQuery), false);
    assert.equal(
      results.buildings.items.some((row) => row.id === apostle.id),
      false,
      "Apostle should not match post",
    );

    const exploreMatches = searchBuildings({ q: "post", match: "words", ...emptyExploreFilters });
    assert.equal(exploreMatches.length, 24, "explore word-start matches palette building total");
    assert.equal(
      exploreMatches.some((row) => row.record.canonical_name.includes("Apostle")),
      false,
      "explore word-start should not include Apostle",
    );
  });
});