#!/usr/bin/env node
// Rebuilds catalog.official_facts from the raw layer and refreshes the conflict list (catalog.conflicts).
// Derived data: safe to re-run. Review decisions on conflicts are kept.
//
//   NEON_DATABASE_URL=... node scripts/build-facts.mjs            rebuild, then print a summary
//   NEON_DATABASE_URL=... node scripts/build-facts.mjs --list     also print every open conflict
import { connect } from "./lib/neon-sql.mjs";

const { sql } = connect();
const list = process.argv.includes("--list");

const [{ facts, open_conflicts }] = (await sql("select * from catalog.build_official_facts()")).rows;
// Wikidata facts are added after, because build_official_facts() empties the facts table (migration 0011).
if ((await sql("select to_regprocedure('catalog.build_wikidata_facts()') is not null as there")).rows[0].there) {
  await sql("select catalog.build_wikidata_facts()");
}
const [{ n }] = (await sql("select count(*) n from catalog.official_facts")).rows;
console.log(`Official facts: ${Number(n).toLocaleString("en-US")} rows (${Number(facts).toLocaleString("en-US")} before Wikidata). Open conflicts: ${open_conflicts}.`);

const { rows: bySource } = await sql(`
  select source, count(distinct building_id) buildings, count(*) facts
  from catalog.official_facts group by 1 order by 1`);
for (const r of bySource) console.log(`  ${r.source}: ${r.facts} facts on ${r.buildings} buildings`);

const { rows: byField } = await sql(`
  select field, source, status, count(*) n from catalog.conflicts group by 1, 2, 3 order by 3, 4 desc`);
console.log("Conflicts by field:");
for (const r of byField) console.log(`  ${r.status.padEnd(9)} ${r.field} (${r.source}): ${r.n}`);

if (list) {
  const { rows } = await sql(`
    select c.id, b.name, b.borough, c.field, c.source, c.detail
    from catalog.conflicts c join catalog.buildings b on b.id = c.building_id
    where c.status = 'open' order by c.field, b.name`);
  console.log("\nOpen conflicts (review with catalog.review_conflict(id, 'accepted'|'dismissed', reviewer, note)):");
  for (const r of rows) console.log(`  #${r.id}  ${r.name} (${r.borough})  ${r.field}: ${r.detail}`);
}
