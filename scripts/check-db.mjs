#!/usr/bin/env node
// Checks that the database copy of the catalog is complete and consistent with catalog/*.jsonl.
//   NEON_DATABASE_URL=... node scripts/check-db.mjs
// Exits 1 if anything fails, so it can gate a deploy or run on a schedule.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { connect } from "./lib/neon-sql.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const lines = (name) => readFileSync(join(root, "catalog", name), "utf8").split("\n").filter(Boolean).length;
const { sql } = connect();
const one = async (q) => Object.values((await sql(q)).rows[0])[0];

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` (${detail})` : ""}`);
  if (!ok) failed++;
};
const expectZero = async (label, q) => {
  const n = Number(await one(q));
  check(label, n === 0, n ? `${n} found` : "");
};

// Row counts match the files. Buildings promoted from public data (migration 0015) are extra rows that are not in
// catalog/*.jsonl until the next export, so they are counted separately; sources can only have grown.
const hasPromotion = await one("select to_regclass('catalog.promoted_buildings') is not null");
const promoted = hasPromotion ? Number(await one("select count(*) from catalog.promoted_buildings")) : 0;
// The buildings the catalog started with (before any were added by rule or review). They must never go missing.
const originalIds = readFileSync(join(root, "db", "original-building-ids.txt"), "utf8").split("\n").filter(Boolean);
const fileIds = ["buildings.jsonl", "context-entities.jsonl"].flatMap((f) =>
  readFileSync(join(root, "catalog", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).id));
// Buildings created by accepting a reviewed candidate (accept_candidate) are also not in the files until the next export.
const acceptedIds = (await sql("select matched_building_id id from catalog.candidates where matched_building_id is not null and match_status = 'new_building'")).rows.map((r) => r.id);
const promotedIds = hasPromotion ? (await sql("select building_id id from catalog.promoted_buildings")).rows.map((r) => r.id) : [];
const accepted = acceptedIds.filter((id) => !originalIds.includes(id)).length;
// Expected buildings: everything in the files, plus promoted or accepted ones the last export did not include yet.
const buildingFiles = new Set([...fileIds, ...promotedIds, ...acceptedIds]).size;
const counts = [
  ["buildings", buildingFiles],
  ["photos", lines("building-photos.jsonl")],
  ["sources", lines("source-registry.jsonl")],
  ["status_history", lines("status-history.jsonl")],
  ["geometries", lines("building-geometry.jsonl")],
];
for (const [table, expected] of counts) {
  const n = Number(await one(`select count(*) from catalog.${table}`));
  // Photos are published through the database (publish_photo), so the export can lag behind; it must never shrink.
  if (table === "photos") check("photos: at least as many as the JSONL file (newly published photos are allowed)", n >= expected, `db ${n}, file ${expected}`);
  else if (table === "sources") check("sources: every source in the JSONL file is still there (extra sources are allowed)", n >= expected, `db ${n}, file ${expected}`);
  else check(`${table} count matches the JSONL file${table === "buildings" ? ` (files, promoted and accepted: ${promoted} promoted, ${accepted} accepted)` : ""}`, n === expected, `db ${n}, expected ${expected}`);
}

// The original buildings must never go missing: every id in catalog/buildings.jsonl and context-entities.jsonl is in the database.
const missingOriginals = Number((await sql(
  "select count(*) from jsonb_array_elements_text($1::jsonb) i where not exists (select 1 from catalog.buildings b where b.id = i)",
  [JSON.stringify(originalIds)])).rows[0].count);
check(`all ${originalIds.length} original building ids from catalog/*.jsonl are in the database`, missingOriginals === 0, missingOriginals ? `${missingOriginals} missing` : "");
check("the original building ids are unique", new Set(originalIds).size === originalIds.length);

// Structure and relationships.
await expectZero("every building has at least one evidence row",
  "select count(*) from catalog.buildings b where b.entity_kind='building' and not exists (select 1 from catalog.evidence e where e.building_id=b.id)");
await expectZero("no BIN belongs to more than one building",
  "select count(*) from (select value from catalog.building_identifiers where scheme='bin' group by value having count(distinct building_id)>1) x");
await expectZero("photo positions are contiguous from 0 for each building",
  "select count(*) from (select building_id from catalog.photos group by building_id having max(position)+1 <> count(*) or min(position) <> 0) x");
await expectZero("every photo has an https path on skyinfoline-photos.dcldev.com",
  "select count(*) from catalog.photos where path !~ '^https://skyinfoline-photos\\.dcldev\\.com/building-photos/'");
await expectZero("every relationship points at a known building or a hold",
  `select count(*) from catalog.building_relationships r where not exists (select 1 from catalog.buildings b where b.id=r.to_id)
     and not exists (select 1 from catalog.holds h where h.building_id=r.to_id)`);

// Plausible values.
await expectZero("map points fall inside the NYC area",
  "select count(*) from catalog.buildings where point is not null and not (st_x(point) between -74.3 and -73.6 and st_y(point) between 40.45 and 40.95)");
await expectZero("construction years are between 1600 and 2035",
  "select count(*) from catalog.buildings where built_year is not null and built_year not between 1600 and 2035");
await expectZero("status is one of the known values",
  `select count(*) from catalog.buildings where entity_kind='building' and status not in
     ('standing','demolished','destroyed','under_construction','unbuilt','planned_approved','ruins','lost_unspecified','unknown')`);
await expectZero("demolition year is not before construction year",
  "select count(*) from catalog.buildings where demolished_year is not null and built_year is not null and demolished_year < built_year");

// The record is the truth; the columns and tables derived from it must agree with it.
await expectZero("every building record is valid (ids, sources, dates, status)",
  "select count(*) from catalog.buildings where cardinality(catalog.profile_problems(profile)) > 0");
await expectZero("derived columns agree with the building record",
  `select count(*) from catalog.buildings where name <> profile ->> 'canonical_name'
     or status is distinct from profile #>> '{status,value}' or borough is distinct from profile ->> 'borough'
     or research_stage is distinct from profile #>> '{research,stage}'`);
await expectZero("every building's evidence table matches its record",
  `select count(*) from catalog.buildings b where (select count(*) from catalog.evidence e where e.building_id = b.id)
     <> jsonb_array_length(catalog.jarr(b.profile -> 'evidence'))`);

// Buildings promoted from public data (migration 0015).
if (hasPromotion) {
  await expectZero("every promoted building exists and is in a recorded batch", "select count(*) from catalog.promoted_buildings p where not exists (select 1 from catalog.buildings b where b.id = p.building_id) or not exists (select 1 from catalog.promotion_batches x where x.batch = p.batch)");
  await expectZero("every promoted building carries its BIN as an identifier", "select count(*) from catalog.promoted_buildings p where not exists (select 1 from catalog.building_identifiers i where i.building_id = p.building_id and i.scheme = 'bin' and i.value = p.bin)");
  await expectZero("a record flagged promoted_public_data is in promoted_buildings, and the other way round", "select count(*) from catalog.buildings b where (b.profile -> 'research' -> 'flags' ? 'promoted_public_data') <> exists (select 1 from catalog.promoted_buildings p where p.building_id = b.id)");
  await expectZero("no promoted building has an id from the original files", "select count(*) from catalog.promoted_buildings p where p.building_id = any (array(select jsonb_array_elements_text($1::jsonb)))".replace("$1::jsonb", `'${JSON.stringify(originalIds)}'::jsonb`));
  await expectZero("promoted buildings cite only the public-data sources, or the source of an approved claim", "select count(*) from catalog.promoted_buildings p join catalog.evidence e on e.building_id = p.building_id where e.source_id not in ('OTI-FOOT', 'DCP-PLUTO', 'LPC-SITES', 'WIKIDATA', 'NPS-NRHP') and not exists (select 1 from catalog.proposed_claims c where c.building_id = e.building_id and c.status = 'accepted' and coalesce(c.source_id, c.new_source ->> 'source_id') = e.source_id)");
  await expectZero("promoted buildings have a map point on the footprint", "select count(*) from catalog.promoted_buildings p join catalog.buildings b on b.id = p.building_id where b.point is null or b.point_method <> 'point_on_oti_footprint'");
  await expectZero("promoted buildings state which rule qualified them", "select count(*) from catalog.promoted_buildings p join catalog.buildings b on b.id = p.building_id where cardinality(p.rules) = 0 or b.significance_reason is null or b.significance_reason !~ '^Added from public data by rule'");
  for (const fn of ["promote_buildings(text,boolean,numeric,numeric,integer,integer,boolean,integer,text,boolean)", "rollback_promotion(text,text,boolean,integer)", "promotion_candidates(numeric,numeric,integer,integer,boolean)"]) {
    for (const role of ["catalog_agent", "catalog_ingest", "catalog_reader", "site_reader"]) {
      if (await one(`select exists (select 1 from pg_roles where rolname = '${role}')`)) {
        check(`${role} cannot run ${fn.split("(")[0]}`, (await one(`select has_function_privilege('${role}', 'catalog.${fn}', 'EXECUTE')`)) === false);
      }
    }
  }
  for (const role of ["catalog_agent", "catalog_ingest", "catalog_reader", "site_reader"]) {
    if (await one(`select exists (select 1 from pg_roles where rolname = '${role}')`)) {
      check(`${role} cannot modify the promotion tables`, (await one(`select has_table_privilege('${role}', 'catalog.promoted_buildings', 'INSERT,UPDATE,DELETE') or has_table_privilege('${role}', 'catalog.promotion_batches', 'INSERT,UPDATE,DELETE')`)) === false);
    }
  }
}

// Agents cannot write to the catalog.
for (const t of ["buildings", "photos", "evidence", "sources"]) {
  const can = await one(`select has_table_privilege('catalog_agent', 'catalog.${t}', 'INSERT,UPDATE,DELETE')`);
  check(`catalog_agent cannot modify catalog.${t}`, can === false);
}
for (const fn of [
    "apply_claim(bigint,text)",
    "accept_candidate(bigint,text,text)",
    "publish_photo(bigint,text,jsonb,integer)",
    "rename_building(text,text,text,text,text,text)",
    "finish_lpc_designation_followup_0020(text)",
    "log_lpc_designation_restorations(text)",
    "refresh_all()",
  ]) {
  for (const role of ["catalog_agent", "catalog_ingest"]) {
    if (await one(`select exists (select 1 from pg_roles where rolname = '${role}')`)) {
      const can = await one(`select has_function_privilege('${role}', 'catalog.${fn}', 'EXECUTE')`);
      check(`${role} cannot run ${fn.split("(")[0]}`, can === false);
    }
  }
}
const migrations = Number(await one("select count(*) from catalog.schema_migrations"));
check("migrations recorded", migrations >= 5, `${migrations} applied`);

// Normalized names (Phase 4): present only after migration 0007.
if (await one("select to_regclass('catalog.vocab') is not null")) {
  await expectZero("every researched person/firm on a building resolves to one canonical entry", "select count(*) from catalog.buildings b where case when jsonb_typeof(b.profile -> 'people') = 'array' then jsonb_array_length(b.profile -> 'people') else 0 end > 0 and not exists (select 1 from catalog.building_terms t where t.building_id = b.id and t.kind = 'designer')");
  await expectZero("no building term without a canonical entry", "select count(*) from catalog.building_terms where vocab_id is null");
  await expectZero("no canonical entry without an alias", "select count(*) from catalog.vocab v where not exists (select 1 from catalog.vocab_alias a where a.vocab_id = v.id)");
  await expectZero("no two canonical entries share a comparison key", "select count(*) from (select kind, alias_key from catalog.vocab_alias group by 1, 2 having count(distinct vocab_id) > 1) x");
  check("normalized names built", Number(await one("select count(*) from catalog.building_terms")) > 0);
}

// Official facts and conflicts (Phase 4): present only after migration 0009.
if (await one("select to_regclass('catalog.official_facts') is not null")) {
  const hasCity = await one("select to_regnamespace('city') is not null");
  if (hasCity) {
    // footprints and PLUTO live in the typed city layer (migration 0013); every other source is in raw.rows
    await expectZero("every official fact points to a live raw row", "select count(*) from catalog.official_facts f where f.source not in ('footprints', 'pluto') and not exists (select 1 from raw.rows r where r.source = f.source and r.key = f.source_key and r.removed_in_load is null)");
    await expectZero("every footprints fact points to a live city.buildings row", "select count(*) from catalog.official_facts f where f.source = 'footprints' and not exists (select 1 from city.buildings b where b.key = f.source_key and b.removed_in_load is null)");
    await expectZero("every PLUTO fact points to a live city.lots row", "select count(*) from catalog.official_facts f where f.source = 'pluto' and not exists (select 1 from city.lots l where l.bbl::text = f.source_key and l.removed_in_load is null)");
  } else {
    await expectZero("every official fact points to a live raw row", "select count(*) from catalog.official_facts f where not exists (select 1 from raw.rows r where r.source = f.source and r.key = f.source_key and r.removed_in_load is null)");
  }
  await expectZero("every official fact comes from a succeeded load", "select count(*) from catalog.official_facts f join raw.loads l on l.id = f.load_id where l.status <> 'succeeded'");
  await expectZero("no placeholder year stored as a fact", "select count(*) from catalog.official_facts where field = 'year_built' and (value #>> '{}')::int in (0, 1900)");
  // Wikidata facts (migration 0011): matched by BIN only when unambiguous.
  if (await one("select to_regprocedure('catalog.build_wikidata_facts()') is not null")) {
    await expectZero("no building has two Wikidata items attached", "select count(*) from (select building_id from catalog.official_facts where field = 'wikidata_qid' group by 1 having count(*) > 1) x");
    await expectZero("no Wikidata item is attached to two buildings", "select count(*) from (select value from catalog.official_facts where field = 'wikidata_qid' group by 1 having count(distinct building_id) > 1) x");
    check("build_wikidata_facts runs with owner rights (SECURITY DEFINER)", (await one("select prosecdef from pg_proc where oid = 'catalog.build_wikidata_facts()'::regprocedure")) === true);
    check("catalog_ingest can run build_wikidata_facts", (await one("select has_function_privilege('catalog_ingest', 'catalog.build_wikidata_facts()', 'EXECUTE')")) === true);
    check("catalog_agent cannot run build_wikidata_facts", (await one("select has_function_privilege('catalog_agent', 'catalog.build_wikidata_facts()', 'EXECUTE')")) === false);
  }
  if (await one("select to_regclass('catalog.nrhp_candidates') is not null")) {
    // National Register listings (migration 0012): only a one-to-one, name-checked match becomes a fact.
    await expectZero("no building has two National Register listings attached", "select count(*) from (select building_id from catalog.official_facts where field = 'nrhp_listing' group by 1 having count(*) > 1) x");
    await expectZero("no National Register listing is attached to two buildings", "select count(*) from (select value ->> 'ref_number' from catalog.official_facts where field = 'nrhp_listing' group by 1 having count(distinct building_id) > 1) x");
    await expectZero("no National Register historic district is attached as a building fact", "select count(*) from catalog.official_facts where field = 'nrhp_listing' and value ->> 'category' = 'district'");
    check("build_official_facts keeps its SECURITY DEFINER setting (0010)", (await one("select prosecdef from pg_proc where oid = 'catalog.build_official_facts()'::regprocedure")) === true);
    check("catalog_ingest can still run build_official_facts", (await one("select has_function_privilege('catalog_ingest', 'catalog.build_official_facts()', 'EXECUTE')")) === true);
  }
  await expectZero("every reviewed conflict has a reviewer", "select count(*) from catalog.conflicts where status in ('accepted', 'dismissed') and reviewed_by is null");
}

// Raw layer (Phase 4): present only after migration 0006.
if (await one("select to_regnamespace('raw') is not null")) {
  for (const role of ["catalog_reader", "catalog_agent"]) {
    check(`${role} cannot use the raw schema`, (await one(`select has_schema_privilege('${role}', 'raw', 'usage')`)) === false);
  }
  await expectZero("no load stuck in 'running' for over an hour", "select count(*) from raw.loads where status = 'running' and started_at_or_retrieved < now() - interval '1 hour'".replace("started_at_or_retrieved", "retrieved_at"));
  await expectZero("no leftover staged rows", "select count(*) from raw.stage s join raw.loads l on l.id = s.load_id where l.status <> 'running'");
  await expectZero("every live raw row belongs to a succeeded load", "select count(*) from raw.rows r join raw.loads l on l.id = r.last_changed_load where r.removed_in_load is null and l.status <> 'succeeded'");
  const loads = (await sql("select source, max(id) filter (where status = 'succeeded') last_ok, max(id) last_any from raw.loads group by source")).rows;
  for (const l of loads) check(`raw source ${l.source}: latest load succeeded`, l.last_ok === l.last_any, `load ${l.last_any}`);
}

// City layer (migration 0013): typed footprints and PLUTO.
if (await one("select to_regnamespace('city') is not null")) {
  for (const role of ["catalog_reader", "catalog_agent", "site_reader"]) {
    if (await one(`select exists (select 1 from pg_roles where rolname = '${role}')`)) {
      check(`${role} cannot use the city schema`, (await one(`select has_schema_privilege('${role}', 'city', 'usage')`)) === false);
      check(`${role} cannot read city.buildings or city.lots`, (await one(`select has_table_privilege('${role}', 'city.buildings', 'SELECT') or has_table_privilege('${role}', 'city.lots', 'SELECT')`)) === false);
    }
  }
  if (await one("select exists (select 1 from pg_roles where rolname = 'catalog_ingest')")) {
    check("catalog_ingest can run city.apply_load", (await one("select has_function_privilege('catalog_ingest', 'city.apply_load(bigint,text,numeric)', 'EXECUTE')")) === true);
    check("catalog_ingest cannot write city.buildings or city.lots directly", (await one("select has_table_privilege('catalog_ingest', 'city.buildings', 'INSERT,UPDATE,DELETE') or has_table_privilege('catalog_ingest', 'city.lots', 'INSERT,UPDATE,DELETE')")) === false);
    check("catalog_ingest cannot change researched buildings", (await one("select has_table_privilege('catalog_ingest', 'catalog.buildings', 'INSERT,UPDATE,DELETE')")) === false);
  }
  check("city.apply_load runs with owner rights and a pinned search_path", (await one("select prosecdef and proconfig is not null from pg_proc where oid = 'city.apply_load(bigint,text,numeric)'::regprocedure")) === true);
  await expectZero("no repeated building key (unique key)", "select count(*) from (select key from city.buildings group by 1 having count(*) > 1) x");
  await expectZero("no repeated BIN without a #n suffix", "select count(*) from (select bin from city.buildings where key !~ '#' group by 1 having count(*) > 1) x");
  await expectZero("every building key is its BIN, with an optional #n", "select count(*) from city.buildings where key !~ ('^' || bin || '(#[0-9]+)?$')");
  await expectZero("building map points fall inside the NYC area", "select count(*) from city.buildings where lon is not null and not (lon between -74.3 and -73.6 and lat between 40.45 and 40.95)");
  await expectZero("building borough matches the first digit of its BBL (and is 1 to 5)", "select count(*) from city.buildings where base_bbl is not null and (borough <> left(base_bbl::text, 1)::smallint or borough not between 1 and 5)");
  await expectZero("building and lot rows belong to a succeeded load", "select (select count(*) from city.buildings b join raw.loads l on l.id = b.last_changed_load where l.status <> 'succeeded') + (select count(*) from city.lots b join raw.loads l on l.id = b.last_changed_load where l.status <> 'succeeded')");
  await expectZero("footprint construction years are 0 or between 1600 and 2035", "select count(*) from city.buildings where construction_year is not null and construction_year <> 0 and construction_year not between 1600 and 2035");
  await expectZero("footprint roof heights are between 0 and 2000 ft", "select count(*) from city.buildings where roof_height_ft is not null and roof_height_ft not between 0 and 2000");
  await expectZero("lot year built is 0 or between 1600 and 2035", "select count(*) from city.lots where year_built is not null and year_built <> 0 and year_built not between 1600 and 2035");
  // PLUTO's alteration years hold a few source typos (1201, 2790...): 5 of 858,312 lots in the Dec 2026 release. A handful is tolerated, a flood is not.
  const badAlter = Number(await one("select count(*) from city.lots where (year_alter1 is not null and year_alter1 <> 0 and year_alter1 not between 1600 and 2035) or (year_alter2 is not null and year_alter2 <> 0 and year_alter2 not between 1600 and 2035)"));
  check("lot alteration years are plausible (at most 50 source typos tolerated)", badAlter <= 50, `${badAlter} out of range`);
  await expectZero("lot borough matches the first digit of its BBL (and is 1 to 5)", "select count(*) from city.lots where borough <> left(bbl::text, 1)::smallint or borough not between 1 and 5");
  await expectZero("lot land use is 1 to 11", "select count(*) from city.lots where land_use is not null and land_use not between 1 and 11");
  await expectZero("no owner columns in the city layer", "select count(*) from information_schema.columns where table_schema = 'city' and column_name ~* '(owner|ownr)'");
  await expectZero("no leftover staged rows in the city layer", "select (select count(*) from city.stage_buildings s left join raw.loads l on l.id = s.load_id where l.status is distinct from 'running') + (select count(*) from city.stage_lots s left join raw.loads l on l.id = s.load_id where l.status is distinct from 'running')");
  await expectZero("no city change-log row for an unknown load", "select count(*) from city.changes c where not exists (select 1 from raw.loads l where l.id = c.load_id)");
  const cityLoads = (await sql("select source, max(id) filter (where status = 'succeeded') last_ok, max(id) last_any from raw.loads where source in ('footprints', 'pluto') group by source")).rows;
  for (const l of cityLoads) check(`city source ${l.source}: latest load succeeded`, l.last_ok === l.last_any, `load ${l.last_any}`);
}

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
