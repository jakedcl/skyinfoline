#!/usr/bin/env node
// Loads one public dataset into the raw layer (schema raw). Safe to re-run: an unchanged dataset changes nothing.
//
//   NEON_DATABASE_URL=... node scripts/ingest.mjs <source> [--limit N] [--dry-run]
//
// <source> is a name from scripts/ingest-sources.mjs (a Socrata dataset, or a source with its own `fetch`). The rows are staged, checked, then applied in one
// transaction by raw.apply_load(); a failed check leaves the previous data in place and the load is marked failed.
import { createHash } from "node:crypto";
import { connect } from "./lib/neon-sql.mjs";
import * as socrata from "./lib/socrata.mjs";
import { sources } from "./ingest-sources.mjs";
import { loadCity } from "./lib/city-load.mjs";

const args = process.argv.slice(2);
const name = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--limit" && args[i - 1] !== "--where");
const flag = (f) => args.includes(f);
const limit = args.includes("--limit") ? Number(args[args.indexOf("--limit") + 1]) : Infinity;
const config = sources[name] && { ...sources[name] };
if (config && args.includes("--where")) config.where = args[args.indexOf("--where") + 1]; // narrow a test load, e.g. --where "borough='MN'"
if (!config) {
  console.error(`Usage: node scripts/ingest.mjs <source> [--limit N] [--dry-run]\nSources: ${Object.keys(sources).join(", ")}`);
  process.exit(1);
}

// Footprints and PLUTO are too big for the JSON raw layer: they load into typed tables (schema city, see scripts/lib/city-load.mjs).
if (config.city) {
  await loadCity({ name, config, limit, dryRun: flag("--dry-run") });
  process.exit(0);
}

// Stable text for hashing: keys sorted, so column order never looks like a change.
const canonical = (value) =>
  JSON.stringify(value, (_k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v));
const hash = (text) => createHash("sha256").update(text).digest("hex").slice(0, 32);

// A source is a Socrata dataset (`dataset`), brings its own reader (config.provider, same three calls as
// socrata.mjs, used by nrhp_nyc), or declares its own `fetch`: an async generator that yields pages (arrays)
// of rows (used by wikidata_nyc). A source with `fetch` has no published row count, so the count check is
// skipped for it; apply_load still refuses an empty load or one under 90% of the live rows.
const { datasetInfo, pages, totalRows } = config.provider ?? socrata;
let info, expected;
const all = [];

// An optional source (nrhp_nyc) must not stop the monthly refresh when its download fails.
// Nothing has been written yet at this point, so the rows already in the database stay as they are.
function skipOptionalFetch(error) {
  if (!config.optional) throw error;
  const message = `${name}: download failed (${error.message}). Keeping the existing ${name} data.`;
  console.warn(message);
  if (process.env.GITHUB_ACTIONS === "true") console.log(`::warning::${message}`);
  process.exit(0);
}
const add = (raw) => {
  const kept = Object.fromEntries(Object.entries(raw).filter(([k]) => (config.keep ? config.keep.includes(k) : !(config.drop ?? []).includes(k))));
  const data = config.transform ? config.transform(raw, kept) : kept;
  all.push({ base: config.key(raw), data, row_hash: hash(canonical(data)) });
};
try {
  if (config.fetch) {
    info = { name: config.title, updatedAt: new Date().toISOString() };
    expected = null;
    console.log(`${name}: ${config.title}\n  ${config.origin}, license: ${config.license}`);
    for await (const batch of config.fetch({ log: (m) => console.log(`\n  ${m}`) })) {
      for (const raw of batch) { if (all.length < limit) add(raw); }
      process.stdout.write(`\r  fetched ${all.length.toLocaleString("en-US")}`);
      if (all.length >= limit) break;
    }
  } else {
    info = await datasetInfo(config.dataset);
    expected = await totalRows(config.dataset, config.where);
    console.log(`${name}: ${info.name}\n  dataset ${config.dataset}, ${expected.toLocaleString("en-US")} rows, updated ${info.updatedAt}, license: ${info.license ?? "NYC Open Data terms"}`);
    for await (const batch of pages(config.dataset, { where: config.where, limit })) {
      for (const raw of batch) add(raw);
      process.stdout.write(`\r  fetched ${all.length.toLocaleString("en-US")}`);
    }
  }
} catch (error) {
  skipOptionalFetch(error);
}
// Rows that share a key are numbered in a fixed order (by content hash), so keys are the same on every run.
const groups = new Map();
for (const row of all) (groups.get(row.base) ?? groups.set(row.base, []).get(row.base)).push(row);
const staged = [];
let shared = 0;
for (const [base, rows] of groups) {
  if (rows.length === 1) { staged.push({ key: base, data: rows[0].data, row_hash: rows[0].row_hash }); continue; }
  shared += rows.length;
  rows.sort((a, b) => a.row_hash.localeCompare(b.row_hash)).forEach((row, i) => staged.push({ key: `${base}#${i + 1}`, data: row.data, row_hash: row.row_hash }));
}
if (shared) console.log(`\n  ${shared} rows shared a key with another row and were numbered #1, #2...`);
console.log();
if (expected !== null && limit === Infinity && staged.length !== expected) {
  throw new Error(`Fetched ${staged.length} rows but the source reports ${expected}. Nothing was loaded.`);
}
if (flag("--dry-run")) {
  console.log(`Dry run: ${staged.length} rows would be staged. Nothing written.`);
  process.exit(0);
}

const { sql } = connect();
await sql("select raw.ensure_source($1)", [name]);
const [{ id }] = (await sql(
  "insert into raw.loads (source, dataset_id, dataset_version, source_updated_at, note) values ($1, $2, $3, $4, $5) returning id",
  [name, config.dataset ?? config.origin ?? null, info.updatedAt, info.updatedAt, limit === Infinity ? null : `partial test load (limit ${limit})`],
)).rows;

try {
  const chunk = 1000;
  for (let i = 0; i < staged.length; i += chunk) {
    const part = staged.slice(i, i + chunk);
    await sql(
      "insert into raw.stage (load_id, source, key, data, row_hash) select $1, $2, x.key, x.data, x.row_hash from jsonb_to_recordset($3::jsonb) as x(key text, data jsonb, row_hash text)",
      [id, name, JSON.stringify(part)],
    );
    process.stdout.write(`\r  staged ${Math.min(i + chunk, staged.length).toLocaleString("en-US")}`);
  }
  console.log();
  const minRatio = limit === Infinity ? 0.9 : 0;
  const { rows } = await sql("select * from raw.apply_load($1, $2)", [id, minRatio]);
  const r = rows[0];
  console.log(`Load ${r.id} ${r.status}: ${r.rows_added} added, ${r.rows_changed} changed, ${r.rows_removed} removed, ${r.rows_unchanged} unchanged`);
} catch (error) {
  await sql("delete from raw.stage where load_id = $1", [id]).catch(() => {});
  await sql("update raw.loads set status = 'failed', finished_at = now(), error = $2 where id = $1", [id, String(error.message).slice(0, 500)]).catch(() => {});
  console.error(`Load ${id} FAILED, previous data left in place: ${error.message}`);
  process.exit(1);
}
