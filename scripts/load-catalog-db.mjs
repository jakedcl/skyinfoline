// Reloads the catalog tables in the SkyInfoLine Postgres database from the catalog/*.jsonl files.
// Until the site switches to the database (docs/ROADMAP.md, Phase 3) the JSONL files stay the source of truth.
//
//   NEON_DATABASE_URL='postgresql://user:pass@host/db?sslmode=require' node scripts/load-catalog-db.mjs
//
// Run `node scripts/db-migrate.mjs` first: this script only loads data, it never changes the
// structure. It empties the catalog tables and refills them (the workflow tables such as tasks,
// candidates and proposed_claims are NOT touched). The connection string is read from the
// environment only.
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { connect } from "./lib/neon-sql.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { sql } = connect();

const readJsonl = (name) =>
  readFileSync(join(root, "catalog", name), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));

const dateParts = (d) => ({
  start: d?.start ?? null,
  end: d?.end ?? null,
  precision: d?.precision ?? null,
  approximate: d?.approximate ?? null,
});

async function insertRows(table, columnsSpec, rows, chunkBytes = 1_500_000) {
  if (!rows.length) return;
  const cols = columnsSpec.map(([n]) => `"${n}"`).join(", ");
  const defs = columnsSpec.map(([n, t]) => `"${n}" ${t}`).join(", ");
  const select = columnsSpec.map(([n, , expr]) => expr ?? `"${n}"`).join(", ");
  let chunk = [];
  let size = 0;
  const flush = async () => {
    if (!chunk.length) return;
    await sql(
      `insert into catalog.${table} (${cols}) select ${select} from jsonb_to_recordset($1::jsonb) as x(${defs})`,
      [JSON.stringify(chunk)],
    );
    chunk = [];
    size = 0;
  };
  for (const row of rows) {
    const len = JSON.stringify(row).length;
    if (size + len > chunkBytes) await flush();
    chunk.push(row);
    size += len;
  }
  await flush();
  console.log(`  ${table}: ${rows.length}`);
}

// ---- start: check migrations ran, record the load, empty the catalog tables
const mig = await sql("select to_regclass('catalog.schema_migrations') as t");
if (!mig.rows[0].t) throw new Error("No catalog schema. Run: node scripts/db-migrate.mjs");
let commit = null;
try { commit = execSync("git rev-parse --short HEAD", { cwd: root }).toString().trim(); } catch {}
const { rows: [run] } = await sql("insert into catalog.load_runs (git_commit) values ($1) returning id", [commit]);
console.log(`Load #${run.id} (commit ${commit ?? "unknown"}). Emptying catalog tables...`);
await sql(
  `truncate catalog.sources, catalog.buildings, catalog.building_names, catalog.building_addresses, catalog.building_identifiers,
            catalog.evidence, catalog.alternatives, catalog.building_events, catalog.building_people, catalog.building_relationships,
            catalog.status_history, catalog.geometries, catalog.photos, catalog.holds, catalog.viewpoints restart identity cascade`,
);

// ---- sources
const sources = readJsonl("source-registry.jsonl");
console.log("Loading...");
await insertRows("sources", [["source_id", "text"], ["title", "text"], ["owner", "text"], ["url", "text"], ["reuse", "text"]], sources);

// ---- buildings: only the full record is loaded. The columns and the names, addresses, identifiers,
// evidence, alternatives, events, people and relationships tables are derived from it in SQL
// (catalog.refresh_all, defined in migration 0005), so there is one place that logic lives.
const buildings = [
  ...readJsonl("buildings.jsonl").map((b) => ({ id: b.id, entity_kind: "building", name: b.canonical_name, profile: b })),
  ...readJsonl("context-entities.jsonl").map((b) => ({ id: b.id, entity_kind: "context", name: b.canonical_name, profile: b })),
];
if (new Set(buildings.map((b) => b.id)).size !== buildings.length) throw new Error("Duplicate building id in the catalog files.");
await insertRows("buildings", [["id", "text"], ["entity_kind", "text"], ["name", "text"], ["profile", "jsonb"]], buildings);
const { rows: [derived] } = await sql("select catalog.refresh_all() as n");
console.log(`  derived tables rebuilt for ${derived.n} buildings`);

// ---- status history
const history = readJsonl("status-history.jsonl").map((s) => {
  const d = dateParts(s.date);
  return { building_id: s.entity_id, status: s.status, event: s.event ?? null, date_start: d.start, date_end: d.end, date_precision: d.precision, date_approximate: d.approximate, date_role: s.date_role ?? null, is_catalog_summary: s.is_catalog_summary ?? null, basis: s.basis ?? null, evidence: s.evidence ?? null };
});
await insertRows(
  "status_history",
  [["building_id", "text"], ["status", "text"], ["event", "text"], ["date_start", "text"], ["date_end", "text"], ["date_precision", "text"], ["date_approximate", "boolean"], ["date_role", "text"], ["is_catalog_summary", "boolean"], ["basis", "text"], ["evidence", "jsonb"]],
  history,
);

// ---- geometries
const geoms = readJsonl("building-geometry.jsonl").map((g) => ({ building_id: g.entity_id, role: g.role ?? null, condition: g.condition ?? null, geometry: g.geometry, evidence: g.evidence ?? null }));
await insertRows(
  "geometries",
  [["building_id", "text"], ["role", "text"], ["condition", "text"], ["geom", "jsonb", "st_setsrid(st_geomfromgeojson(geom::text), 4326)"], ["evidence", "jsonb"]],
  geoms.map(({ geometry, ...rest }) => ({ ...rest, geom: geometry })),
);

// ---- photos (file order within a building is the display order)
const photoRows = [];
const counters = new Map();
for (const p of readJsonl("building-photos.jsonl")) {
  const position = counters.get(p.entity_id) ?? 0;
  counters.set(p.entity_id, position + 1);
  const kind = /1940s/.test(p.credit) ? "tax_1940s" : /1980s/.test(p.credit) ? "tax_1980s" : "modern";
  const d = dateParts(p.depicted_date);
  photoRows.push({
    building_id: p.entity_id, position, kind, source_url: p.url, title: p.title ?? null, creator: p.creator ?? null, credit: p.credit ?? null,
    rights: p.rights ?? null, license_url: p.license_url ?? null, depicted_start: d.start, depicted_end: d.end, depicted_precision: d.precision,
    depicted_approximate: d.approximate, path: p.path, width: p.width ?? null, height: p.height ?? null, alt: p.alt ?? null, caption: p.caption ?? null, changes: p.changes ?? null,
  });
}
await insertRows(
  "photos",
  [["building_id", "text"], ["position", "integer"], ["kind", "text"], ["source_url", "text"], ["title", "text"], ["creator", "text"], ["credit", "text"], ["rights", "text"], ["license_url", "text"], ["depicted_start", "text"], ["depicted_end", "text"], ["depicted_precision", "text"], ["depicted_approximate", "boolean"], ["path", "text"], ["width", "integer"], ["height", "integer"], ["alt", "text"], ["caption", "text"], ["changes", "text"]],
  photoRows,
);

// ---- holds and viewpoints
const holds = JSON.parse(readFileSync(join(root, "catalog", "holds.json"), "utf8"));
await insertRows("holds", [["building_id", "text"], ["name", "text"], ["reason", "text"]], Object.entries(holds).map(([id, h]) => ({ building_id: id, name: h.name ?? null, reason: h.reason })));
const viewpoints = readJsonl("viewpoints.jsonl").map((v) => ({ id: v.id, name: v.name ?? null, kind: v.kind ?? null, description: v.location_description ?? null, data: v }));
await insertRows("viewpoints", [["id", "text"], ["name", "text"], ["kind", "text"], ["description", "text"], ["data", "jsonb"]], viewpoints);

const { rows: counts } = await sql(
  `select 'buildings' t, count(*) n from catalog.buildings union all select 'photos', count(*) from catalog.photos
   union all select 'evidence', count(*) from catalog.evidence union all select 'identifiers', count(*) from catalog.building_identifiers`,
);
await sql("update catalog.load_runs set finished_at = now(), counts = $2::jsonb where id = $1", [
  run.id,
  JSON.stringify(Object.fromEntries(counts.map((r) => [r.t, Number(r.n)]))),
]);
console.log("Done.", counts.map((r) => `${r.t}=${r.n}`).join(" "));
