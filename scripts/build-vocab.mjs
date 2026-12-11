#!/usr/bin/env node
// Rebuilds the normalized-name tables (catalog.vocab, vocab_alias, building_terms) from the researched
// records plus the reviewed alias files in db/vocab/. Derived data: safe to re-run, nothing is edited by hand.
//
//   NEON_DATABASE_URL=... node scripts/build-vocab.mjs [--dry-run] [--report path/to/report.txt]
//
// db/vocab/<kind>.tsv holds curated merges, one per line:  spelling<TAB>canonical name   (# starts a comment).
// The rules only merge spellings that differ in case, punctuation, spacing, accents or "&"/"and". Anything
// else (typos, different forms of a name) is listed in the report for a person to decide and add to the file.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connect } from "./lib/neon-sql.mjs";
import { distance, keyOf, parseDesigners, parsePlain, parseStyles } from "./lib/vocab.mjs";

const args = process.argv.slice(2);
const dry = args.includes("--dry-run");
const reportPath = args.includes("--report") ? args[args.indexOf("--report") + 1] : null;
const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "db", "vocab");
const kinds = ["designer", "style", "building_type", "use"];
const { sql, batch } = connect();

const curated = (kind) => {
  const file = join(dir, `${kind}.tsv`);
  const map = new Map();
  if (!existsSync(file)) return map;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    const [alias, canonical] = line.split("\t");
    if (!alias || !canonical) throw new Error(`${kind}.tsv: bad line "${line}" (need spelling<TAB>canonical)`);
    map.set(keyOf(alias), canonical.trim());
  }
  return map;
};

const { rows: buildings } = await sql(`
  select id, profile -> 'people' as people, profile -> 'architecture' -> 'styles' as styles,
         profile -> 'architecture' ->> 'building_type' as building_type, profile -> 'use' as use
  from catalog.buildings order by ordinal`);

// 1. Every mention, as recorded.
const mentions = [];
const strings = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]).filter((x) => typeof x === "string" && x.trim());
for (const b of buildings) {
  let pos = 0;
  for (const person of b.people ?? []) {
    for (const c of parseDesigners(person.name ?? "")) mentions.push({ building: b.id, kind: "designer", position: pos++, raw: person.name, ...c });
  }
  pos = 0;
  for (const s of strings(b.styles)) for (const c of parseStyles(s)) mentions.push({ building: b.id, kind: "style", position: pos++, raw: s, ...c });
  pos = 0;
  for (const s of strings(b.building_type)) for (const c of parsePlain(s)) mentions.push({ building: b.id, kind: "building_type", position: pos++, raw: s, ...c });
  pos = 0;
  for (const [role, list] of [["original", b.use?.original], ["current", b.use?.current]]) {
    for (const s of strings(list)) for (const c of parsePlain(s)) mentions.push({ building: b.id, kind: "use", position: pos++, raw: s, role, ...c });
  }
}

// 2. Group spellings that share a key (after the curated merges); the canonical name is the most common spelling.
const overrides = Object.fromEntries(kinds.map((k) => [k, curated(k)]));
const resolveName = (kind, name) => overrides[kind].get(keyOf(name)) ?? name;
const vocab = new Map(kinds.map((k) => [k, new Map()]));
const nameFields = (m) => (m.member ? ["name", "member"] : ["name"]);
for (const m of mentions) {
  for (const field of nameFields(m)) {
    const surface = resolveName(m.kind, m[field]);
    const g = vocab.get(m.kind);
    const k = keyOf(surface);
    if (!g.has(k)) g.set(k, { forms: new Map() });
    const forms = g.get(k).forms;
    forms.set(surface, (forms.get(surface) ?? 0) + 1);
  }
}
for (const g of vocab.values()) {
  for (const entry of g.values()) {
    const sorted = [...entry.forms].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    entry.canonical = sorted[0][0];
  }
}
const canonicalOf = (kind, name) => vocab.get(kind).get(keyOf(resolveName(kind, name)))?.canonical;
const usesOf = (entry) => [...entry.forms.values()].reduce((a, b) => a + b, 0);

// 3. The review list: things a rule must not decide.
const report = [];
const designers = [...vocab.get("designer")].map(([k, e]) => ({ k, name: e.canonical, uses: usesOf(e) }));
const near = [];
for (let i = 0; i < designers.length; i++) for (let j = i + 1; j < designers.length; j++) {
  const a = designers[i], b = designers[j];
  if (Math.abs(a.k.length - b.k.length) > 3 || Math.min(a.k.length, b.k.length) < 8) continue;
  const d = distance(a.k, b.k);
  if (d <= 2) near.push([a, b, d]);
}
report.push(`NEAR-DUPLICATE DESIGNERS (${near.length}): same entity, or different? Add a line to db/vocab/designer.tsv to merge.`);
for (const [a, b, d] of near) report.push(`  ${a.name} (${a.uses})  <>  ${b.name} (${b.uses})   distance ${d}`);
const odd = designers.filter((x) => /[()]|\bwith\b|\//i.test(x.name));
report.push(`\nDESIGNER NAMES THE RULES COULD NOT FULLY READ (${odd.length}):`);
for (const x of odd) report.push(`  ${x.name} (${x.uses})`);
for (const kind of ["style", "building_type", "use"]) {
  const list = [...vocab.get(kind).values()].map((e) => ({ name: e.canonical, uses: usesOf(e) }));
  report.push(`\n${kind.toUpperCase()}: ${list.length} distinct entries, ${list.filter((x) => x.uses === 1).length} used only once`);
  for (const x of list.sort((a, b) => b.uses - a.uses)) report.push(`  ${x.uses}\t${x.name}`);
}

for (const kind of kinds) {
  const mine = mentions.filter((m) => m.kind === kind);
  console.log(`${kind}: ${vocab.get(kind).size} entries from ${new Set(mine.map((m) => keyOf(m.raw))).size} recorded spellings, ${mine.length} mentions`);
}
if (reportPath) { writeFileSync(reportPath, report.join("\n") + "\n"); console.log(`Report written to ${reportPath}`); }
if (dry) { console.log("Dry run: database not changed."); process.exit(0); }

// 4. Write, in one transaction. Vocabulary ids are kept when the canonical name is unchanged.
const entries = [];
const aliasMap = new Map();
for (const [kind, g] of vocab) for (const e of g.values()) entries.push({ kind, canonical: e.canonical });
for (const m of mentions) {
  for (const field of nameFields(m)) {
    const key = keyOf(m[field]);
    aliasMap.set(`${m.kind}|${key}`, { kind: m.kind, key, canonical: canonicalOf(m.kind, m[field]), source: overrides[m.kind].has(key) ? "curated" : "rule" });
  }
}
const terms = mentions.map((m) => ({
  building_id: m.building, kind: m.kind, position: m.position, raw_value: m.raw,
  canonical: canonicalOf(m.kind, m.name), role: m.role ?? null, qualifier: m.qualifier ?? null,
  member: m.member ? canonicalOf(m.kind, m.member) : null,
}));
const lit = (value) => {
  const text = JSON.stringify(value);
  if (text.includes("$vocab$")) throw new Error("unexpected delimiter in data");
  return `$vocab$${text}$vocab$::jsonb`;
};
const entryJson = lit(entries);
await batch([
  "truncate catalog.building_terms",
  "truncate catalog.vocab_alias",
  `insert into catalog.vocab (kind, canonical) select kind, canonical from jsonb_to_recordset(${entryJson}) as x(kind text, canonical text) on conflict do nothing`,
  `delete from catalog.vocab v where not exists (select 1 from jsonb_to_recordset(${entryJson}) as x(kind text, canonical text) where x.kind = v.kind and x.canonical = v.canonical)`,
  `insert into catalog.vocab_alias (kind, alias_key, vocab_id, source)
     select x.kind, x.key, v.id, x.source from jsonb_to_recordset(${lit([...aliasMap.values()])}) as x(kind text, key text, canonical text, source text)
     join catalog.vocab v on v.kind = x.kind and v.canonical = x.canonical`,
  `insert into catalog.building_terms (building_id, kind, position, raw_value, vocab_id, role, qualifier, member_id)
     select x.building_id, x.kind, x.position, x.raw_value, v.id, x.role, x.qualifier, m.id
     from jsonb_to_recordset(${lit(terms)}) as x(building_id text, kind text, position int, raw_value text, canonical text, role text, qualifier text, member text)
     join catalog.vocab v on v.kind = x.kind and v.canonical = x.canonical
     left join catalog.vocab m on m.kind = x.kind and m.canonical = x.member`,
]);
const { rows } = await sql("select kind, count(*) entries from catalog.vocab group by 1 order by 1");
console.log("Written:", rows.map((r) => `${r.kind} ${r.entries}`).join(", "));
