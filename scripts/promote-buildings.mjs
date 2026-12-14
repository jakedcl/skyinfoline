#!/usr/bin/env node
// Adds buildings from public data (the city layer, LPC landmarks, Wikidata) to the catalog by rule.
// ADDITIVE ONLY: it never updates or deletes an existing building, photo, claim or identifier.
// See docs/DATABASE.md ("Promoting public-data buildings") and db/migrations/0015_promote_buildings.sql.
//
//   NEON_DATABASE_URL=... node scripts/promote-buildings.mjs                       dry run: counts only (the default)
//   NEON_DATABASE_URL=... node scripts/promote-buildings.mjs --apply --batch promote-2026-12
//                                                                                  promote, with the before/after proof
//   NEON_DATABASE_URL=... node scripts/promote-buildings.mjs --list                list batches
//   NEON_DATABASE_URL=... node scripts/promote-buildings.mjs --rollback <batch> [--apply]
//                                                                                  list (or remove) exactly one batch
//   Extra options: --tall-ft 250  --mid-ft 100  --mid-from 1600  --mid-to 1944  --nrhp  --chunk 400
//                  --allow-unlabeled   (also add buildings with no name and no address)
//                  --proof proof.json   --sample sample.tsv (30 random promoted buildings of --batch)
//
// Run it on the Neon `staging` branch first. Idempotent: a second run adds nothing.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { connect } from "./lib/neon-sql.mjs";

// ---- THE RULE: change the thresholds here (or with the command-line options) ---------------------------------
const RULES = {
  tallFt: 200,        // roof height at or above this always qualifies
  midFt: 100,         // roof height at or above this qualifies when built between midYearFrom and midYearTo
  midYearFrom: 1600,
  midYearTo: 1944,
  useNrhp: false,     // also promote National Register building/structure listings matched by address (off by default)
};
// ----------------------------------------------------------------------------------------------------------------

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, fallback) => { const i = args.indexOf(name); return i === -1 ? fallback : args[i + 1]; };

const rules = {
  tallFt: Number(opt("--tall-ft", RULES.tallFt)),
  midFt: Number(opt("--mid-ft", RULES.midFt)),
  midYearFrom: Number(opt("--mid-from", RULES.midYearFrom)),
  midYearTo: Number(opt("--mid-to", RULES.midYearTo)),
  useNrhp: flag("--nrhp") || RULES.useNrhp,
};
const apply = flag("--apply");
const allowUnlabeled = flag("--allow-unlabeled");
const chunk = Number(opt("--chunk", 400));
const batchId = opt("--batch", null);
const actor = opt("--actor", "promote-script");
const { sql } = connect();

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` (${detail})` : ""}`);
  if (!ok) failed++;
};

// ---- before/after proof -------------------------------------------------------------------------------------
// Tables that hang off a building, and the column that says which one. Their rows for the buildings that exist
// BEFORE the run are hashed before and after: the hashes must be identical.
const BUILDING_TABLES = [
  ["buildings", "id"], ["photos", "building_id"], ["building_identifiers", "building_id"], ["evidence", "building_id"],
  ["building_names", "building_id"], ["building_addresses", "building_id"], ["building_events", "building_id"],
  ["building_people", "building_id"], ["alternatives", "building_id"], ["building_relationships", "from_id"],
  ["status_history", "building_id"], ["geometries", "building_id"], ["holds", "building_id"],
  ["building_terms", "building_id"], ["official_facts", "building_id"], ["conflicts", "building_id"],
];
const WHOLE_TABLES = ["proposed_claims", "candidates", "photo_candidates", "agent_runs"];

async function hashRows(from, where, params) {
  const q = `select count(*)::text n, coalesce(md5(string_agg(h, '' order by h)), '') h
               from (select md5(t::text) h from ${from} t ${where}) x`;
  const r = (await sql(q, params)).rows[0];
  return { n: Number(r.n), hash: r.h };
}

async function snapshot(preIds, maxChangeLog) {
  const ids = JSON.stringify(preIds);
  const snap = { counts: {}, tables: {} };
  for (const t of ["buildings", "photos", "building_identifiers", "evidence", "sources", "proposed_claims", "change_log"]) {
    snap.counts[t] = Number((await sql(`select count(*) from catalog.${t}`)).rows[0].count);
  }
  for (const [table, col] of BUILDING_TABLES) {
    snap.tables[table] = await hashRows(`catalog.${table}`, `where t.${col} in (select jsonb_array_elements_text($1::jsonb))`, [ids]);
  }
  for (const table of WHOLE_TABLES) snap.tables[table] = await hashRows(`catalog.${table}`, "", []);
  snap.tables.tasks = await hashRows("catalog.tasks", "where t.building_id in (select jsonb_array_elements_text($1::jsonb))", [ids]);
  snap.tables.sources = await hashRows("catalog.sources", "where t.source_id not in ('WIKIDATA', 'NPS-NRHP')", []);
  snap.tables.change_log = await hashRows("catalog.change_log", "where t.id <= $1::bigint", [String(maxChangeLog)]);
  // one hash per pre-existing building, so a difference can be named
  snap.profiles = Object.fromEntries(
    (await sql("select id, md5(profile::text) h from catalog.buildings where id in (select jsonb_array_elements_text($1::jsonb))", [ids])).rows.map((r) => [r.id, r.h]),
  );
  return snap;
}

// ---- the original buildings must all be there ------------------------------------------------------------------
async function originalIdsPresent() {
  const ids = ["buildings.jsonl", "context-entities.jsonl"].flatMap((f) =>
    readFileSync(join(root, "catalog", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).id));
  const missing = Number((await sql(
    "select count(*) from jsonb_array_elements_text($1::jsonb) i where not exists (select 1 from catalog.buildings b where b.id = i)", [JSON.stringify(ids)])).rows[0].count);
  return { total: ids.length, missing };
}

const call = async (fn, params) => (await sql(`select ${fn} as r`, params)).rows[0].r;
const ruleParams = [rules.tallFt, rules.midFt, rules.midYearFrom, rules.midYearTo, rules.useNrhp];

function printStats(s) {
  const r = s.by_rule;
  console.log(`Rule: roof >= ${s.params.tall_ft} ft, or >= ${s.params.mid_ft} ft and built ${s.params.mid_year_from}-${s.params.mid_year_to}; landmark; Wikidata with BIN; National Register ${s.params.use_nrhp ? "ON" : "off"}`);
  console.log(`  footprints matching any rule     ${s.footprints_matching_any_rule}`);
  console.log(`  qualifying (enabled rules)       ${s.qualifying}`);
  console.log(`  already in the catalog (by BIN)  ${s.already_in_catalog}   (skipped)`);
  console.log(`  held: possible duplicates        ${s.possible_duplicates_held}   (same address or within 15 m of a catalog building with no BIN; not promoted)`);
  console.log(`  held: no name and no address     ${s.unlabeled_held}   (not promoted; --allow-unlabeled to include them)`);
  console.log(`  NEW buildings to add             ${s.new}`);
  for (const k of ["landmark", "wikidata", "tall", "nrhp"]) console.log(`    rule ${k.padEnd(9)} qualifying ${String(r[k].qualifying).padStart(6)}   new ${String(r[k].new).padStart(6)}${k === "nrhp" ? (r[k].enabled ? "" : "   (rule off: reported only)") : ""}`);
  console.log(`  of the new: with a name from LPC/Wikidata ${s.new_with_name}, a year ${s.new_with_year}, a roof height ${s.new_with_height}, an address ${s.new_with_address}`);
  console.log(`  sparse (lack 2 of name/year/height) ${s.new_sparse}; bare (lack all three) ${s.new_bare}`);
}

// ---- list batches -----------------------------------------------------------------------------------------------
if (flag("--list")) {
  const rows = (await sql(`select b.batch, b.created_at, b.params, count(p.*) buildings from catalog.promotion_batches b
                             left join catalog.promoted_buildings p using (batch) group by b.batch order by b.created_at`)).rows;
  for (const r of rows) console.log(`${r.batch}  ${r.created_at}  ${r.buildings} buildings  ${JSON.stringify(r.params)}`);
  if (!rows.length) console.log("No batches.");
  process.exit(0);
}

// ---- sample ----------------------------------------------------------------------------------------------------
async function writeSample(file, batch) {
  const rows = (await sql(
    `select p.profile ->> 'canonical_name' as name, p.profile #>> '{addresses,0,text}' as address, p.profile ->> 'borough' as borough,
            (select h ->> 'value' from jsonb_array_elements(coalesce(nullif(p.profile #> '{measurements,heights}', 'null'::jsonb), '[]'::jsonb)) h where h ->> 'type' = 'roof' limit 1) as roof_ft,
            p.profile #>> '{dates,construction,start}' as year, array_to_string(pb.rules, '+') as rules
       from catalog.promoted_buildings pb join catalog.buildings p on p.id = pb.building_id
      where pb.batch = $1 order by random() limit 30`, [batch])).rows;
  const counts = (await sql(
    `select r as rule, count(*) filter (where true) as buildings, count(*) filter (where array_length(rules, 1) = 1) as only_this_rule
       from catalog.promoted_buildings pb, unnest(pb.rules) r where pb.batch = $1 group by 1 order by 2 desc`, [batch])).rows;
  const total = (await sql("select count(*) from catalog.promoted_buildings where batch = $1", [batch])).rows[0].count;
  const tsv = ["name\taddress\tborough\troof_height_ft\tyear\trules_that_qualified_it",
    ...rows.map((r) => [r.name, r.address ?? "", r.borough, r.roof_ft ?? "", r.year ?? "", r.rules].join("\t")),
    "", `# Per-rule counts for batch ${batch} (${total} buildings; a building can qualify under several rules)`, "rule\tbuildings\tqualified_only_by_this_rule",
    ...counts.map((c) => `${c.rule}\t${c.buildings}\t${c.only_this_rule}`)].join("\n") + "\n";
  writeFileSync(file, tsv);
  console.log(`Wrote ${file}`);
}

if (flag("--sample") && !apply && !flag("--rollback")) {
  await writeSample(opt("--sample"), batchId ?? (() => { throw new Error("--sample needs --batch"); })());
  process.exit(0);
}

// ---- guard and snapshot --------------------------------------------------------------------------------------------
const orig = await originalIdsPresent();
check("all original building ids from catalog/*.jsonl are in the database", orig.missing === 0, `${orig.total - orig.missing} of ${orig.total} present`);
if (orig.missing) { console.error("Refusing to continue."); process.exit(1); }

// ---- rollback --------------------------------------------------------------------------------------------------------
const rollbackBatch = opt("--rollback", null);
if (rollbackBatch) {
  const preIds = (await sql("select id from catalog.buildings where id not in (select building_id from catalog.promoted_buildings where batch = $1)", [rollbackBatch])).rows.map((r) => r.id);
  const maxLog = Number((await sql("select coalesce(max(id), 0) m from catalog.change_log")).rows[0].m);
  const dry = await call("catalog.rollback_promotion($1::text, $2::text, true, $3::int)", [rollbackBatch, actor, chunk]);
  console.log(`Batch ${rollbackBatch}: ${dry.in_batch} buildings; this removes only those.`);
  if (!apply) { console.log("Dry run. Add --apply to remove them."); process.exit(0); }
  const before = await snapshot(preIds, maxLog);
  for (;;) {
    const r = await call("catalog.rollback_promotion($1::text, $2::text, false, $3::int)", [rollbackBatch, actor, chunk]);
    console.log(`  removed ${r.removed}, remaining ${r.remaining}`);
    if (r.remaining === 0 || r.removed === 0) break;
  }
  const after = await snapshot(preIds, maxLog);
  compare(before, after, { buildingsDelta: -dry.in_batch });
  const left = Number((await sql("select count(*) from catalog.promoted_buildings where batch = $1", [rollbackBatch])).rows[0].count);
  check("no building of the batch is left", left === 0);
  process.exit(failed ? 1 : 0);
}

// ---- dry run (default) --------------------------------------------------------------------------------------------
const dryStats = await call("catalog.promote_buildings($1::text, true, $2::numeric, $3::numeric, $4::int, $5::int, $6::boolean, 500, 'dry', $7::boolean)", [batchId ?? "dry-run", ...ruleParams, allowUnlabeled]);
printStats(dryStats);
if (!apply) { console.log("\nDry run: nothing was changed. Add --apply --batch <id> to promote."); process.exit(0); }
if (!batchId) { console.error("--apply needs --batch <id>, for example --batch promote-2026-12"); process.exit(1); }

// ---- promote ------------------------------------------------------------------------------------------------------
const preIds = (await sql("select id from catalog.buildings")).rows.map((r) => r.id);
const maxLog = Number((await sql("select coalesce(max(id), 0) m from catalog.change_log")).rows[0].m);
console.log(`\nBefore: ${preIds.length} buildings. Taking the proof snapshot...`);
const before = await snapshot(preIds, maxLog);
let inserted = 0;
for (;;) {
  const r = await call("catalog.promote_buildings($1::text, false, $2::numeric, $3::numeric, $4::int, $5::int, $6::boolean, $7::int, $8::text, $9::boolean)", [batchId, ...ruleParams, chunk, `promote:${actor}`, allowUnlabeled]);
  inserted += r.inserted;
  console.log(`  inserted ${r.inserted} (total ${inserted}), remaining ${r.remaining}`);
  if (r.inserted === 0 || r.remaining <= 0) break;
}
const after = await snapshot(preIds, maxLog);
compare(before, after, { buildingsDelta: inserted });
const idem = await call("catalog.promote_buildings($1::text, true, $2::numeric, $3::numeric, $4::int, $5::int, $6::boolean, 500, 'dry', $7::boolean)", [batchId, ...ruleParams, allowUnlabeled]);
check("running it again would add nothing (idempotent)", idem.new === 0, `${idem.new} would be added`);
const dupBins = Number((await sql("select count(*) from (select value from catalog.building_identifiers where scheme='bin' group by 1 having count(distinct building_id) > 1) x")).rows[0].count);
check("no BIN belongs to more than one building", dupBins === 0);
const marked = Number((await sql("select count(*) from catalog.promoted_buildings where batch = $1", [batchId])).rows[0].count);
check("every new building is in promoted_buildings for this batch", marked === inserted, `${marked} marked, ${inserted} inserted`);
if (opt("--proof")) writeFileSync(opt("--proof"), JSON.stringify({ batch: batchId, rules, inserted, before: { counts: before.counts, tables: before.tables }, after: { counts: after.counts, tables: after.tables } }, null, 2));
if (opt("--sample")) await writeSample(opt("--sample"), batchId);
console.log(failed ? `\n${failed} check(s) FAILED` : `\nDone: ${inserted} buildings added in batch ${batchId}. Every pre-existing record is unchanged.`);
process.exit(failed ? 1 : 0);

function compare(b, a, { buildingsDelta }) {
  console.log("\nBefore / after proof");
  const pre = Object.keys(b.profiles).length;
  check("every pre-existing building id is still there", Object.keys(a.profiles).length === pre, `${Object.keys(a.profiles).length} of ${pre}`);
  const changed = Object.keys(b.profiles).filter((id) => a.profiles[id] !== b.profiles[id]);
  check("every pre-existing building profile is byte-identical", changed.length === 0, changed.length ? `${changed.length} differ, e.g. ${changed[0]}` : `${pre} profiles compared`);
  check("catalog.buildings count changed only by the batch", a.counts.buildings - b.counts.buildings === buildingsDelta, `${b.counts.buildings} -> ${a.counts.buildings}`);
  check("photo count unchanged", a.counts.photos === b.counts.photos, `${b.counts.photos} -> ${a.counts.photos}`);
  check("proposed_claims count unchanged", a.counts.proposed_claims === b.counts.proposed_claims, `${b.counts.proposed_claims}`);
  console.log(`  identifiers ${b.counts.building_identifiers} -> ${a.counts.building_identifiers}, evidence ${b.counts.evidence} -> ${a.counts.evidence}, sources ${b.counts.sources} -> ${a.counts.sources}, change_log ${b.counts.change_log} -> ${a.counts.change_log}`);
  for (const t of Object.keys(b.tables)) {
    const same = b.tables[t].hash === a.tables[t].hash && b.tables[t].n === a.tables[t].n;
    check(`pre-existing rows of ${t} unchanged (${b.tables[t].n} rows, hash ${b.tables[t].hash.slice(0, 8)})`, same);
  }
}
