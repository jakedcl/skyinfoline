#!/usr/bin/env node
// Runs before `next build` (npm "prebuild"). Chooses where the site's data comes from:
//   - CATALOG_DATABASE_URL set: pull a snapshot from the database into .catalog/ and build from that.
//   - not set: build from the committed files in catalog/ (local development, forks, offline builds).
// The site itself only ever reads files, so a running site never needs the database.
// CATALOG_DATABASE_URL must be a read-only login (member of catalog_reader). Never commit it.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connect } from "./lib/neon-sql.mjs";
import { buildCatalogFiles } from "./lib/catalog-export.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, ".catalog");
rmSync(out, { recursive: true, force: true });

const url = process.env.CATALOG_DATABASE_URL;
if (!url) {
  if (process.env.VERCEL_ENV === "production") throw new Error("Production requires CATALOG_DATABASE_URL.");
  console.log("[catalog] CATALOG_DATABASE_URL not set: building from the committed files in catalog/");
  process.exit(0);
}

const files = await buildCatalogFiles(connect(url).sql);
const lines = (name) => files[name].split("\n").filter(Boolean).length;

// Guard: never publish a site built from an empty or half-loaded database.
// The floor is the number of buildings the catalog started with (db/original-building-ids.txt), not the size of the
// exported files: Preview builds read a smaller test branch that is allowed to hold fewer buildings than the export.
const committed = readFileSync(join(root, "db", "original-building-ids.txt"), "utf8").split("\n").filter(Boolean).length;
if (lines("buildings.jsonl") < committed * 0.9) {
  console.error(`[catalog] The database returned ${lines("buildings.jsonl")} buildings but at least ${Math.ceil(committed * 0.9)} are expected. Refusing to build from it.`);
  process.exit(1);
}
if (lines("building-photos.jsonl") < 3240 /* 90% of the 3,600 photos the catalog started with */ || lines("source-registry.jsonl") < 1) {
  console.error("[catalog] The database snapshot is missing photos or sources. Refusing to build from it.");
  process.exit(1);
}

mkdirSync(out, { recursive: true });
for (const [name, text] of Object.entries(files)) writeFileSync(join(out, name), text);
// Dates for the Sources page. Optional: the build carries on without them.
try {
  const { rows } = await connect(url).sql("select source, source_updated_at, refreshed_at from catalog.source_freshness()");
  writeFileSync(join(out, "source-freshness.json"), JSON.stringify(rows));
} catch (error) {
  console.warn("[catalog] could not read source freshness:", error.message);
}
// Public records feed both the building pages and Browse filters. Fetch bounded
// pages so a growing catalog cannot silently lose all its public records.
const fields = [
  "lpc_designation", "designation_report_url", "nrhp_listing", "lpc_historic_district", "historic_district",
  "style", "primary_material", "original_use", "architect_as_recorded", "construction_date", "construction_year",
  "floors", "land_use", "building_class", "zoning", "lot_area_sqft", "building_area_sqft",
  "buildings_on_lot", "residential_units", "wikidata_qid", "wikidata_sitelinks", "roof_height_ft", "wikidata_label",
];
const { sql } = connect(url);
const grouped = {};
let cursor = "";
while (true) {
  const { rows } = await sql(`
    with page as (
      select id from catalog.buildings where id > $1 order by id limit 400
    )
    select page.id, fact.field, fact.source, fact.scope, fact.value
    from page left join catalog.official_facts fact
      on fact.building_id = page.id and fact.field in (select jsonb_array_elements_text($2::jsonb))
    order by page.id, fact.field, fact.source`, [cursor, JSON.stringify(fields)]);
  if (!rows.length) break;
  for (const { id, ...fact } of rows) {
    if (fact.field) (grouped[id] ??= []).push(fact);
  }
  cursor = rows.at(-1).id;
}
if (!Object.keys(grouped).length) throw new Error("No public records returned for the catalog.");
writeFileSync(join(out, "official-facts.json"), JSON.stringify(grouped));
console.log(`[catalog] built from the database: ${lines("buildings.jsonl")} buildings, ${lines("building-photos.jsonl")} photos`);
