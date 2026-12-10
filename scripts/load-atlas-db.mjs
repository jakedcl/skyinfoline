#!/usr/bin/env node
// Rebuilds the SkyInfoLine Postgres database (db/schema.sql) from the atlas/*.jsonl files.
// The JSONL files stay the source of truth; this copy exists so the data can be queried.
//
//   NEON_DATABASE_URL='postgresql://user:pass@host/db?sslmode=require' node scripts/load-atlas-db.mjs
//
// It talks to Neon over HTTPS (the SQL-over-HTTP endpoint), so it needs no Postgres driver and works
// from places that block port 5432. The connection string is read from the environment only.
// WARNING: it drops and recreates the `atlas` schema, so only use it on a database meant for this.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.NEON_DATABASE_URL;
if (!url) {
  console.error("Set NEON_DATABASE_URL (a Neon connection string).");
  process.exit(1);
}
const host = new URL(url.replace(/^postgres(ql)?:/, "https:")).host;

async function sql(query, params = []) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`https://${host}/sql`, {
      method: "POST",
      headers: { "Neon-Connection-String": url, "Content-Type": "application/json" },
      body: JSON.stringify({ query, params }),
    });
    if (res.ok) return res.json();
    const text = await res.text();
    if (res.status >= 500 || res.status === 429) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      continue;
    }
    throw new Error(`SQL failed (${res.status}): ${text.slice(0, 600)}\n${query.slice(0, 200)}`);
  }
  throw new Error("SQL failed after retries");
}

// Runs several statements in one transaction on one connection (so `set local search_path` sticks).
async function sqlBatch(statements) {
  const res = await fetch(`https://${host}/sql`, {
    method: "POST",
    headers: { "Neon-Connection-String": url, "Content-Type": "application/json" },
    body: JSON.stringify({ queries: statements.map((query) => ({ query, params: [] })) }),
  });
  if (!res.ok) throw new Error(`Schema batch failed (${res.status}): ${(await res.text()).slice(0, 800)}`);
  return res.json();
}

const readJsonl = (name) =>
  readFileSync(join(root, "atlas", name), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));

const year = (d) => {
  const m = /^(\d{4})/.exec(d?.start ?? "");
  return m ? Number(m[1]) : null;
};
const dateParts = (d) => ({
  start: d?.start ?? null,
  end: d?.end ?? null,
  precision: d?.precision ?? null,
  approximate: d?.approximate ?? null,
});

// Pull outside IDs out of the evidence locators.
function identifiers(building) {
  const out = new Map();
  const add = (scheme, value, source) => {
    if (value) out.set(`${scheme}|${value}`, { scheme, value: String(value), source_id: source });
  };
  for (const e of building.evidence ?? []) {
    const loc = e.locator ?? "";
    for (const m of loc.matchAll(/\bBIN[ :]*(\d{7})\b/gi)) add("bin", m[1], e.source_id);
    for (const m of loc.matchAll(/\bBBL[ :]*(\d{10})\b/gi)) add("bbl", m[1], e.source_id);
    for (const m of loc.matchAll(/\b(LP-\d{4,5}[A-Z]?)\b/g)) add("lpc_lp", m[1], e.source_id);
    if (e.source_id === "LPC-ARC" && /^\d+$/.test(loc)) add("lpc_arc", loc, e.source_id);
    if (e.source_id === "OTI-FOOT") {
      const m = /^(\d+)\b/.exec(loc);
      if (m) add("oti_footprint", m[1], e.source_id);
    }
    if (e.source_id === "SKY-TEN" && /^\d+$/.test(loc)) add("ten_tile", loc, e.source_id);
  }
  return [...out.values()];
}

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
      `insert into atlas.${table} (${cols}) select ${select} from jsonb_to_recordset($1::jsonb) as x(${defs})`,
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

// ---- schema
console.log("Creating schema...");
const ddl = readFileSync(join(root, "db", "schema.sql"), "utf8")
  .split("\n")
  .filter((l) => !l.trim().startsWith("--"))
  .join("\n");
const statements = ddl.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean);
await sqlBatch(statements.map((q) => (/^set search_path/i.test(q) ? q.replace(/^set /i, "set local ") : q)));

// ---- sources
const sources = readJsonl("source-registry.jsonl");
console.log("Loading...");
await insertRows("sources", [["source_id", "text"], ["title", "text"], ["owner", "text"], ["url", "text"], ["reuse", "text"]], sources);

// ---- buildings and their child tables
const buildings = [
  ...readJsonl("buildings.jsonl").map((b) => ({ b, kind: "building" })),
  ...readJsonl("context-entities.jsonl").map((b) => ({ b, kind: "context" })),
];
const rows = { buildings: [], names: [], addresses: [], ids: [], evidence: [], alternatives: [], events: [], people: [], rels: [] };
for (const { b, kind } of buildings) {
  const heights = b.measurements?.heights ?? [];
  const roof = heights.find((h) => h.type === "roof");
  const construction = b.dates?.construction ?? b.dates?.completion;
  rows.buildings.push({
    id: b.id,
    entity_kind: kind,
    name: b.canonical_name,
    borough: b.borough ?? null,
    neighborhood: b.neighborhood ?? null,
    status: b.status?.value ?? null,
    status_as_of: b.status?.as_of?.start ?? null,
    status_basis: b.status?.basis ?? null,
    era: b.era ?? null,
    built_year: year(construction),
    built_approximate: construction?.approximate ?? null,
    demolished_year: year(b.dates?.demolition),
    building_type: b.architecture?.building_type ?? null,
    styles: b.architecture?.styles ?? null,
    materials: b.architecture?.materials ?? null,
    original_use: b.use?.original ?? null,
    current_use: b.use?.current ?? null,
    roof_height_ft: roof?.value ?? null,
    significance_tier: b.significance?.tier ?? null,
    significance_tags: b.significance?.tags ?? null,
    significance_reason: b.significance?.reason ?? null,
    research_stage: b.research?.stage ?? null,
    lon: b.spatial?.point?.lon ?? null,
    lat: b.spatial?.point?.lat ?? null,
    point_method: b.spatial?.point?.method ?? null,
    point_accuracy_m: b.spatial?.point?.accuracy_m ?? null,
    fun_facts: b.fun_facts ?? null,
    profile: b,
  });
  rows.names.push({ building_id: b.id, name: b.canonical_name, kind: "canonical", valid_from: null, valid_to: null });
  for (const a of b.aliases ?? [])
    rows.names.push({ building_id: b.id, name: a.name, kind: a.kind ?? "alias", valid_from: a.valid_from ?? null, valid_to: a.valid_to ?? null });
  (b.addresses ?? []).forEach((a, i) =>
    rows.addresses.push({ building_id: b.id, position: i, text: a.text, kind: a.kind ?? null, valid_from: a.valid_from ?? null, valid_to: a.valid_to ?? null }),
  );
  for (const i of identifiers(b)) rows.ids.push({ building_id: b.id, ...i });
  for (const e of b.evidence ?? [])
    rows.evidence.push({ building_id: b.id, source_id: e.source_id, locator: e.locator ?? null, url: e.url ?? null, source_date: e.source_date ?? null, accessed_on: e.accessed_on ?? null, paths: e.paths ?? null });
  for (const a of b.alternatives ?? [])
    rows.alternatives.push({ building_id: b.id, path: a.path, value: a.value ?? null, source_id: a.source_id ?? null, locator: a.locator ?? null, reason: a.reason_for_preference ?? a.reason ?? null });
  (b.chronology ?? []).forEach((c, i) => {
    const d = dateParts(c.date);
    rows.events.push({ building_id: b.id, position: i, type: c.type ?? null, date_start: d.start, date_end: d.end, date_precision: d.precision, date_approximate: d.approximate, description: c.description ?? null });
  });
  (b.people ?? []).forEach((p, i) => rows.people.push({ building_id: b.id, position: i, name: p.name, role: p.role ?? null, date: p.date ?? null }));
  for (const r of b.relationships ?? [])
    rows.rels.push({ from_id: b.id, to_id: r.target_id, type: r.type, description: r.description ?? null, date: r.date ?? null });
}

await insertRows(
  "buildings",
  [
    ["id", "text"], ["entity_kind", "text"], ["name", "text"], ["borough", "text"], ["neighborhood", "text"],
    ["status", "text"], ["status_as_of", "text"], ["status_basis", "text"], ["era", "text"],
    ["built_year", "integer"], ["built_approximate", "boolean"], ["demolished_year", "integer"],
    ["building_type", "text"], ["styles", "text[]"], ["materials", "text[]"], ["original_use", "text[]"], ["current_use", "text[]"],
    ["roof_height_ft", "numeric"], ["significance_tier", "text"], ["significance_tags", "text[]"], ["significance_reason", "text"],
    ["research_stage", "text"], ["lon", "double precision", "null::double precision"], ["lat", "double precision", "null::double precision"],
    ["point_method", "text"], ["point_accuracy_m", "numeric"], ["fun_facts", "jsonb"], ["profile", "jsonb"],
  ].filter(([n]) => n !== "lon" && n !== "lat"),
  rows.buildings.map(({ lon, lat, ...rest }) => rest),
);
// Map points are set in a second step so the main insert stays simple.
await sql(
  `update atlas.buildings b set point = st_setsrid(st_makepoint(x.lon, x.lat), 4326)
   from jsonb_to_recordset($1::jsonb) as x(id text, lon double precision, lat double precision) where b.id = x.id`,
  [JSON.stringify(rows.buildings.filter((r) => r.lon != null && r.lat != null).map((r) => ({ id: r.id, lon: r.lon, lat: r.lat })))],
);
console.log("  buildings: map points set");

await insertRows("building_names", [["building_id", "text"], ["name", "text"], ["kind", "text"], ["valid_from", "text"], ["valid_to", "text"]], rows.names);
await insertRows("building_addresses", [["building_id", "text"], ["position", "integer"], ["text", "text"], ["kind", "text"], ["valid_from", "text"], ["valid_to", "text"]], rows.addresses);
await insertRows("building_identifiers", [["building_id", "text"], ["scheme", "text"], ["value", "text"], ["source_id", "text"]], rows.ids);
await insertRows("evidence", [["building_id", "text"], ["source_id", "text"], ["locator", "text"], ["url", "text"], ["source_date", "text"], ["accessed_on", "date"], ["paths", "text[]"]], rows.evidence);
await insertRows("alternatives", [["building_id", "text"], ["path", "text"], ["value", "jsonb"], ["source_id", "text"], ["locator", "text"], ["reason", "text"]], rows.alternatives);
await insertRows("building_events", [["building_id", "text"], ["position", "integer"], ["type", "text"], ["date_start", "text"], ["date_end", "text"], ["date_precision", "text"], ["date_approximate", "boolean"], ["description", "text"]], rows.events);
await insertRows("building_people", [["building_id", "text"], ["position", "integer"], ["name", "text"], ["role", "text"], ["date", "jsonb"]], rows.people);
await insertRows("building_relationships", [["from_id", "text"], ["to_id", "text"], ["type", "text"], ["description", "text"], ["date", "jsonb"]], rows.rels);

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
const holds = JSON.parse(readFileSync(join(root, "atlas", "holds.json"), "utf8"));
await insertRows("holds", [["building_id", "text"], ["name", "text"], ["reason", "text"]], Object.entries(holds).map(([id, h]) => ({ building_id: id, name: h.name ?? null, reason: h.reason })));
const viewpoints = readJsonl("viewpoints.jsonl").map((v) => ({ id: v.id, name: v.name ?? null, kind: v.kind ?? null, description: v.location_description ?? null, data: v }));
await insertRows("viewpoints", [["id", "text"], ["name", "text"], ["kind", "text"], ["description", "text"], ["data", "jsonb"]], viewpoints);

const { rows: counts } = await sql(
  `select 'buildings' t, count(*) n from atlas.buildings union all select 'photos', count(*) from atlas.photos union all select 'evidence', count(*) from atlas.evidence union all select 'identifiers', count(*) from atlas.building_identifiers`,
);
console.log("Done.", counts.map((r) => `${r.t}=${r.n}`).join(" "));
