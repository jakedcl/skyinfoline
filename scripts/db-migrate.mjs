#!/usr/bin/env node
// Applies the numbered SQL files in db/migrations/ to the database, in order, once each.
//
//   NEON_DATABASE_URL=... node scripts/db-migrate.mjs            apply anything new
//   NEON_DATABASE_URL=... node scripts/db-migrate.mjs --status   list applied / pending, change nothing
//   NEON_DATABASE_URL=... node scripts/db-migrate.mjs --baseline 0001
//        mark migration 0001 as already applied without running it (only for a database that was
//        created from that file before this runner existed)
//
// Each migration runs in one transaction: it fully applies or not at all. Applied files are recorded
// with a checksum, and the runner stops if an applied file was edited afterwards. To change the
// database, add a new migration file; never edit an old one.
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { connect, splitSql } from "./lib/neon-sql.mjs";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
const { sql, batch } = connect();
const args = process.argv.slice(2);

const files = readdirSync(dir).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
const read = (f) => readFileSync(join(dir, f), "utf8");
const checksum = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);

await sql("create schema if not exists catalog");
await sql(
  `create table if not exists catalog.schema_migrations (
     version text primary key, name text not null, checksum text not null, applied_at timestamptz not null default now())`,
);
const { rows } = await sql("select version, name, checksum from catalog.schema_migrations order by version");
const applied = new Map(rows.map((r) => [r.version, r]));

for (const f of files) {
  const version = f.slice(0, 4);
  const a = applied.get(version);
  if (a && a.checksum !== checksum(read(f))) {
    console.error(`Migration ${f} was changed after it was applied (checksum differs). Add a new migration instead.`);
    process.exit(1);
  }
}

if (args.includes("--status")) {
  for (const f of files) console.log(`${applied.has(f.slice(0, 4)) ? "applied " : "pending "} ${f}`);
  process.exit(0);
}

const baselineIdx = args.indexOf("--baseline");
if (baselineIdx !== -1) {
  const version = args[baselineIdx + 1];
  const f = files.find((x) => x.startsWith(version + "_"));
  if (!f) throw new Error(`No migration starting with ${version}`);
  await sql(
    "insert into catalog.schema_migrations (version, name, checksum) values ($1, $2, $3) on conflict do nothing",
    [version, f, checksum(read(f))],
  );
  console.log(`Recorded ${f} as applied (not run).`);
  process.exit(0);
}

let ran = 0;
for (const f of files) {
  const version = f.slice(0, 4);
  if (applied.has(version)) continue;
  const text = read(f);
  const statements = splitSql(text);
  console.log(`Applying ${f} (${statements.length} statements)...`);
  await batch([
    "set local search_path = catalog, public",
    ...statements,
    `insert into catalog.schema_migrations (version, name, checksum) values ('${version}', '${f}', '${checksum(text)}')`,
  ]);
  ran++;
}
console.log(ran ? `Applied ${ran} migration(s).` : "Database is up to date.");
