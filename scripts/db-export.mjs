#!/usr/bin/env node
// Writes the catalog/*.jsonl files and holds.json from the database.
//   NEON_DATABASE_URL=... node scripts/db-export.mjs [outputDirectory]     (default: catalog/)
// profile-enrichments.json is an input to the research importer and is not part of the export.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connect } from "./lib/neon-sql.mjs";
import { buildCatalogFiles } from "./lib/catalog-export.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(process.argv[2] ?? join(root, "catalog"));
const { sql } = connect();

const files = await buildCatalogFiles(sql);
mkdirSync(out, { recursive: true });
for (const [name, text] of Object.entries(files)) {
  writeFileSync(join(out, name), text);
  console.log(`  ${name}: ${text.split("\n").filter(Boolean).length} lines`);
}
console.log(`Exported to ${out}`);
