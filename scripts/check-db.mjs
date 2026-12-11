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

// Row counts match the files.
const buildingFiles = lines("buildings.jsonl") + lines("context-entities.jsonl");
const counts = [
  ["buildings", buildingFiles],
  ["photos", lines("building-photos.jsonl")],
  ["sources", lines("source-registry.jsonl")],
  ["status_history", lines("status-history.jsonl")],
  ["geometries", lines("building-geometry.jsonl")],
];
for (const [table, expected] of counts) {
  const n = Number(await one(`select count(*) from catalog.${table}`));
  check(`${table} count matches the JSONL file`, n === expected, `db ${n}, file ${expected}`);
}

// Structure and relationships.
await expectZero("every building has at least one evidence row",
  "select count(*) from catalog.buildings b where b.entity_kind='building' and not exists (select 1 from catalog.evidence e where e.building_id=b.id)");
await expectZero("no BIN belongs to more than one building",
  "select count(*) from (select value from catalog.building_identifiers where scheme='bin' group by value having count(distinct building_id)>1) x");
await expectZero("photo positions are contiguous from 0 for each building",
  "select count(*) from (select building_id from catalog.photos group by building_id having max(position)+1 <> count(*) or min(position) <> 0) x");
await expectZero("every photo has an https R2 path",
  "select count(*) from catalog.photos where path !~ '^https://pub-[a-z0-9]+\\.r2\\.dev/building-photos/'");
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

// Agents cannot write to the catalog.
for (const t of ["buildings", "photos", "evidence", "sources"]) {
  const can = await one(`select has_table_privilege('catalog_agent', 'catalog.${t}', 'INSERT,UPDATE,DELETE')`);
  check(`catalog_agent cannot modify catalog.${t}`, can === false);
}
for (const fn of ["apply_claim(bigint,text)", "accept_candidate(bigint,text,text)", "publish_photo(bigint,text,jsonb,integer)", "refresh_all()"]) {
  const can = await one(`select has_function_privilege('catalog_agent', 'catalog.${fn}', 'EXECUTE')`);
  check(`catalog_agent cannot run ${fn.split("(")[0]}`, can === false);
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
  await expectZero("every official fact points to a live raw row", "select count(*) from catalog.official_facts f where not exists (select 1 from raw.rows r where r.source = f.source and r.key = f.source_key and r.removed_in_load is null)");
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

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
