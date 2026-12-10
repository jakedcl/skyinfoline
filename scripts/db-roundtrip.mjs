#!/usr/bin/env node
// The round-trip test: the database, exported again, must contain exactly what catalog/ contains.
//   NEON_DATABASE_URL=... node scripts/db-roundtrip.mjs
// Run `npm run db:load` first. Compares the meaning of every row (key order does not matter); buildings,
// sources and viewpoints must also be in the same order, and photos in the same order within a building.
// Run it against a staging branch or after a load, never against a database with unexported changes.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { connect } from "./lib/neon-sql.mjs";
import { buildCatalogFiles } from "./lib/catalog-export.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { sql } = connect();
const exported = await buildCatalogFiles(sql);

const parse = (name, text) =>
  name.endsWith(".json") ? JSON.parse(text) : text.split("\n").filter(Boolean).map((l) => JSON.parse(l));
const canon = (v) =>
  Array.isArray(v) ? v.map(canon)
  : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])]))
  : v;

let failed = 0;
for (const name of Object.keys(exported)) {
  let want = parse(name, readFileSync(join(root, "catalog", name), "utf8"));
  let got = parse(name, exported[name]);
  if (name === "building-photos.jsonl" || name === "status-history.jsonl" || name === "building-geometry.jsonl") {
    // Compare per building, keeping the order inside each building.
    const group = (rows) => {
      const m = new Map();
      for (const r of rows) (m.get(r.entity_id) ?? m.set(r.entity_id, []).get(r.entity_id)).push(canon(r));
      return Object.fromEntries([...m].sort(([a], [b]) => (a < b ? -1 : 1)));
    };
    want = group(want);
    got = group(got);
  } else if (name === "source-registry.jsonl") {
    const bySource = (rows) => Object.fromEntries(rows.map((r) => [r.source_id, canon(r)]));
    want = bySource(want);
    got = bySource(got);
  } else if (name === "holds.json") {
    want = canon(want);
    got = canon(got);
  } else {
    want = want.map(canon);
    got = got.map(canon);
  }
  const ok = isDeepStrictEqual(want, got);
  if (!ok) {
    failed++;
    const a = Array.isArray(want) ? want : Object.entries(want);
    const b = Array.isArray(got) ? got : Object.entries(got);
    const i = a.findIndex((row, idx) => !isDeepStrictEqual(row, b[idx]));
    console.log(`FAIL  ${name}: ${a.length} rows in the file, ${b.length} exported; first difference at row ${i}`);
    if (i >= 0) console.log("   file:    " + JSON.stringify(a[i]).slice(0, 400) + "\n   exported: " + JSON.stringify(b[i]).slice(0, 400));
  } else console.log(`PASS  ${name}`);
}
console.log(failed ? `\n${failed} file(s) differ` : "\nRound trip is exact");
process.exit(failed ? 1 : 0);
