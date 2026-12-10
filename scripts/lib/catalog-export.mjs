// Builds the catalog/*.jsonl and holds.json files from the database tables.
// Used by scripts/db-export.mjs (writes the files) and scripts/db-roundtrip.mjs (compares them).

const BUILDING_KEYS = [
  "id", "canonical_name", "aliases", "borough", "neighborhood", "addresses", "status", "dates", "era", "spatial",
  "measurements", "architecture", "use", "people", "chronology", "records_and_firsts", "cultural_history", "fun_facts",
  "visual_identifiers", "viewing", "relationships", "significance", "research", "evidence", "alternatives",
];
const VIEWPOINT_KEYS = [
  "schema_version", "table", "id", "context_entity_id", "name", "kind", "location", "location_description", "evidence", "observations",
];

// Puts known keys first, in the order the files have always used; any other keys follow alphabetically.
function ordered(obj, keys) {
  const out = {};
  for (const k of keys) if (k in obj) out[k] = obj[k];
  for (const k of Object.keys(obj).sort()) if (!(k in out)) out[k] = obj[k];
  return out;
}

const dateOrNull = (start, end, precision, approximate) =>
  start == null && end == null && precision == null && approximate == null ? null : { start, end, precision, approximate };

async function pages(sql, query, size = 400) {
  const rows = [];
  for (let offset = 0; ; offset += size) {
    const { rows: page } = await sql(`${query} limit ${size} offset ${offset}`);
    rows.push(...page);
    if (page.length < size) return rows;
  }
}

const jsonl = (rows) => rows.map((r) => JSON.stringify(r)).join("\n") + "\n";

export async function buildCatalogFiles(sql) {
  const files = {};

  const buildings = await pages(sql, "select profile from catalog.buildings where entity_kind = 'building' order by ordinal");
  files["buildings.jsonl"] = jsonl(buildings.map((r) => ordered(r.profile, BUILDING_KEYS)));
  const context = await pages(sql, "select profile from catalog.buildings where entity_kind = 'context' order by ordinal");
  files["context-entities.jsonl"] = jsonl(context.map((r) => ordered(r.profile, BUILDING_KEYS)));

  const sources = await pages(sql, "select source_id, title, owner, url, reuse from catalog.sources order by source_id");
  files["source-registry.jsonl"] = jsonl(sources);

  // Photos stay grouped by building (in the order each building's first photo was added), and by position inside a building.
  const photos = await pages(
    sql,
    `select p.building_id, p.source_url, p.title, p.creator, p.credit, p.rights, p.license_url,
            p.depicted_start, p.depicted_end, p.depicted_precision, p.depicted_approximate,
            p.path, p.width, p.height, p.alt, p.caption, p.changes
       from catalog.photos p join (select building_id, min(id) as first_id from catalog.photos group by building_id) g using (building_id)
      order by g.first_id, p.position`,
  );
  files["building-photos.jsonl"] = jsonl(
    photos.map((p) => ({
      entity_id: p.building_id, url: p.source_url, title: p.title, creator: p.creator, credit: p.credit, rights: p.rights,
      license_url: p.license_url, depicted_date: dateOrNull(p.depicted_start, p.depicted_end, p.depicted_precision, p.depicted_approximate),
      path: p.path, width: p.width, height: p.height, alt: p.alt, caption: p.caption, changes: p.changes,
    })),
  );

  const history = await pages(
    sql,
    `select building_id, status, event, date_start, date_end, date_precision, date_approximate, date_role, is_catalog_summary, basis, evidence
       from catalog.status_history order by id`,
  );
  files["status-history.jsonl"] = jsonl(
    history.map((s) => ({
      entity_id: s.building_id, status: s.status, event: s.event,
      date: dateOrNull(s.date_start, s.date_end, s.date_precision, s.date_approximate),
      date_role: s.date_role, is_catalog_summary: s.is_catalog_summary, basis: s.basis, evidence: s.evidence,
    })),
  );

  const geoms = await pages(
    sql,
    "select building_id, role, condition, st_asgeojson(geom, 15)::jsonb as geometry, evidence from catalog.geometries order by id",
    200,
  );
  files["building-geometry.jsonl"] = jsonl(
    geoms.map((g) => ({ entity_id: g.building_id, role: g.role, condition: g.condition, geometry: g.geometry, evidence: g.evidence })),
  );

  const viewpoints = await pages(sql, "select data from catalog.viewpoints order by id");
  files["viewpoints.jsonl"] = jsonl(viewpoints.map((v) => ordered(v.data, VIEWPOINT_KEYS)));

  const holds = await pages(sql, "select building_id, name, reason from catalog.holds order by building_id");
  files["holds.json"] = JSON.stringify(Object.fromEntries(holds.map((h) => [h.building_id, { name: h.name, reason: h.reason }])), null, 2) + "\n";

  return files;
}
