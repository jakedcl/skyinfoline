// Loads footprints or PLUTO into the typed city layer (schema city, migration 0013). Used by scripts/ingest.mjs.
// Same flow as the generic loader: read the dataset, number rows that share a key, check the count against the
// source's own count, stage in batches, then city.apply_load() validates and applies everything in one transaction.
import { createHash } from "node:crypto";
import { connect } from "./neon-sql.mjs";
import * as socrata from "./socrata.mjs";

const fmt = (n) => n.toLocaleString("en-US");
// 8-byte hash of the typed values (first 8 bytes of SHA-256, signed). Compared only with the same row's old hash.
const hash64 = (values) => BigInt.asIntN(64, createHash("sha256").update(JSON.stringify(values)).digest().readBigUInt64BE(0));

export async function loadCity({ name, config, limit = Infinity, dryRun = false }) {
  const city = config.city;
  const cols = city.columns.map(([c]) => c);
  const info = await socrata.datasetInfo(config.dataset);
  const expected = await socrata.totalRows(config.dataset, config.where);
  console.log(`${name}: ${info.name}\n  dataset ${config.dataset}, ${fmt(expected)} rows, updated ${info.updatedAt}, license: ${info.license ?? "NYC Open Data terms"}`);

  // Read: each row becomes a compact array of typed values (in column order) with its hash.
  const all = [];
  for await (const batch of socrata.pages(config.dataset, { where: config.where, select: config.select, limit })) {
    for (const raw of batch) {
      const typed = city.row(raw);
      const values = cols.map((c) => typed[c] ?? null);
      const keyValue = city.keyColumn === "bbl" ? typed.bbl : config.key(raw);
      if (keyValue === null || keyValue === undefined) throw new Error(`A ${name} row has no usable key (${JSON.stringify(config.key(raw))}). Nothing was loaded.`);
      all.push({ base: String(keyValue), values, hash: hash64(values) });
    }
    process.stdout.write(`\r  fetched ${fmt(all.length)}`);
  }
  // Rows that share a key are numbered in a fixed order (by hash), so keys are the same on every run.
  const groups = new Map();
  for (const row of all) { const g = groups.get(row.base); if (g) g.push(row); else groups.set(row.base, [row]); }
  const rows = [];
  let shared = 0;
  for (const [base, g] of groups) {
    if (g.length === 1) { rows.push({ key: base, ...g[0] }); continue; }
    if (!city.numberedKeys) throw new Error(`${name}: key ${base} appears ${g.length} times. Nothing was loaded.`);
    shared += g.length;
    g.sort((a, b) => (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0)).forEach((row, i) => rows.push({ key: `${base}#${i + 1}`, ...row }));
  }
  groups.clear();
  all.length = 0;
  if (shared) console.log(`\n  ${shared} rows shared a key with another row and were numbered #1, #2...`);
  console.log();
  if (limit === Infinity && rows.length !== expected) throw new Error(`Fetched ${rows.length} rows but the source reports ${expected}. Nothing was loaded.`);
  if (dryRun) { console.log(`Dry run: ${fmt(rows.length)} rows would be staged. Nothing written.`); return; }

  const { sql } = connect();
  // Words that become small codes (the footprint status), resolved once each.
  const codeMaps = {};
  for (const [col, fn] of Object.entries(city.codes ?? {})) {
    const i = cols.indexOf(col);
    const map = new Map();
    for (const word of new Set(rows.map((r) => r.values[i]).filter((v) => v !== null))) map.set(word, Number((await sql(`select ${fn}($1) as c`, [word])).rows[0].c));
    codeMaps[i] = map;
  }
  const [{ id }] = (await sql(
    "insert into raw.loads (source, dataset_id, dataset_version, source_updated_at, rows_expected, note) values ($1, $2, $3, $4, $5, $6) returning id",
    [name, config.dataset, info.updatedAt, info.updatedAt, limit === Infinity ? expected : null, limit === Infinity ? null : `partial test load (limit ${limit})`],
  )).rows;

  // key column first, then data columns, then the hash: one JSON array per row, unpacked by position.
  const stageCols = [city.keyColumn === "bbl" ? null : "key", ...cols].filter(Boolean);
  const keyIsBbl = city.keyColumn === "bbl";
  const types = city.columns.map(([, t]) => t);
  const select = [
    ...(keyIsBbl ? [] : [`(e->>0)::text`]),
    ...cols.map((_, i) => `(e->>${i + (keyIsBbl ? 0 : 1)})::${types[i]}`),
    `(e->>${cols.length + (keyIsBbl ? 0 : 1)})::bigint`,
  ];
  const insertSql = `insert into city.${city.stage} (load_id, ${stageCols.join(", ")}, row_hash) select $1, ${select.join(", ")} from jsonb_array_elements($2::jsonb) e`;
  try {
    const chunk = 5000;
    let done = 0;
    const parts = [];
    for (let i = 0; i < rows.length; i += chunk) parts.push(rows.slice(i, i + chunk));
    let next = 0;
    const worker = async () => {
      while (next < parts.length) {
        const part = parts[next++];
        const payload = part.map((r) => [...(keyIsBbl ? [] : [r.key]), ...r.values.map((v, i) => (codeMaps[i] ? codeMaps[i].get(v) ?? null : v)), String(r.hash)]);
        await sql(insertSql, [id, JSON.stringify(payload)]);
        done += part.length;
        process.stdout.write(`\r  staged ${fmt(done)}`);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    console.log();
    const minRatio = limit === Infinity ? 0.9 : 0;
    const r = (await sql("select * from city.apply_load($1, $2, $3)", [id, name, minRatio])).rows[0];
    console.log(`Load ${r.id} ${r.status}: ${fmt(Number(r.rows_added))} added, ${fmt(Number(r.rows_changed))} changed, ${fmt(Number(r.rows_removed))} removed, ${fmt(Number(r.rows_unchanged))} unchanged`);
  } catch (error) {
    await sql("select city.discard_load($1, $2)", [id, String(error.message)]).catch(() => {});
    console.error(`Load ${id} FAILED, previous data left in place: ${error.message}`);
    process.exit(1);
  }
}
