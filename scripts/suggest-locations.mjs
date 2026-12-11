#!/usr/bin/env node
// Suggests a location for researched buildings that are standing but have no map point, by looking up their
// recorded address in NYC GeoSearch (the City's free geocoder). It only writes a review list; it changes nothing.
//
//   NEON_DATABASE_URL=... node scripts/suggest-locations.mjs [output.tsv]
//
// GeoSearch's own confidence and match type are not useful here (it reports 0.8 / "fallback" even for good
// matches), so a suggestion is "strong" only when the house number it returns is one of the recorded house
// numbers, the street matches, the lot is in the right borough, the BIN is a building in the loaded footprint
// data, and no other catalog building or suggestion uses that BIN. Everything else is "check": a person decides.
import { writeFileSync } from "node:fs";
import { connect } from "./lib/neon-sql.mjs";

const out = process.argv[2] ?? "location-suggestions.tsv";
const { sql } = connect();
const boroughDigit = { Manhattan: "1", Bronx: "2", Brooklyn: "3", Queens: "4", "Staten Island": "5" };

const { rows } = await sql(`
  select b.id, b.name, b.borough,
         (select a.text from catalog.building_addresses a where a.building_id = b.id and a.valid_to is null
           order by a.position limit 1) as address,
         (select value from catalog.building_identifiers i where i.building_id = b.id and i.scheme = 'bin' limit 1) as bin
  from catalog.buildings b
  where b.entity_kind = 'building' and b.status = 'standing' and b.point is null
  order by b.borough, b.name`);

// House numbers in a recorded address, including every number in a range such as "7-15" (odd or even side).
function houseNumbers(address) {
  const m = address.match(/^\s*(\d+)(?:\s*-\s*(\d+))?/);
  const out = new Set();
  if (!m) return out;
  const lo = Number(m[1]), hi = m[2] ? Number(m[2]) : lo;
  for (let n = lo; n <= Math.min(hi, lo + 40); n++) out.add(String(n));
  return out;
}
const ordinals = { first: "1", second: "2", third: "3", fourth: "4", fifth: "5", sixth: "6", seventh: "7", eighth: "8", ninth: "9", tenth: "10" };
const words = { avenue: "av", ave: "av", av: "av", street: "st", st: "st", broadway: "bway", "b'way": "bway", west: "w", east: "e", north: "n", no: "n", south: "s", place: "pl", road: "rd" };
function streetKey(text) {
  return text.toLowerCase().trim().split(/\s+/)
    .map((w) => ordinals[w] ?? words[w] ?? w.replace(/(\d+)(st|nd|rd|th)$/, "$1")).join(" ").replace(/\bde ?kalb\b/, "dekalb").trim();
}

const results = [];
for (const b of rows) {
  const row = { id: b.id, name: b.name, borough: b.borough, address: b.address ?? "", known_bin: b.bin ?? "" };
  if (!b.address) { results.push({ ...row, verdict: "check", reason: "no recorded address" }); continue; }
  const q = new URLSearchParams({ text: `${b.address}, ${b.borough}`, size: "1" });
  const res = await fetch(`https://geosearch.planninglabs.nyc/v2/search?${q}`);
  const f = res.ok ? (await res.json()).features?.[0] : null;
  if (!f) { results.push({ ...row, verdict: "check", reason: "no GeoSearch result" }); continue; }
  const pad = f.properties.addendum?.pad ?? {};
  const [lon, lat] = f.geometry.coordinates;
  const sameBorough = pad.bbl?.startsWith(boroughDigit[b.borough] ?? "?");
  const footprint = pad.bin ? (await sql("select 1 from raw.rows where source = 'footprints' and key = $1 and removed_in_load is null", [pad.bin])).rows.length > 0 : false;
  const reasons = [];
  const nums = houseNumbers(b.address);
  if (!nums.has(String(f.properties.housenumber))) reasons.push(`house number ${f.properties.housenumber} is not in the recorded address`);
  if (streetKey(b.address.replace(/^\s*[\d-]+\s+/, "")) !== streetKey(f.properties.street ?? "")) reasons.push("street differs");
  if (!sameBorough) reasons.push("BBL is in another borough");
  if (!footprint) reasons.push("BIN not in loaded footprints");
  if (b.bin && pad.bin && b.bin !== pad.bin) reasons.push(`recorded BIN ${b.bin} differs`);
  if (pad.bin) {
    const other = (await sql("select building_id from catalog.building_identifiers where scheme = 'bin' and value = $1 and building_id <> $2", [pad.bin, b.id])).rows;
    if (other.length) reasons.push(`BIN already belongs to ${other.map((o) => o.building_id).join(", ")}`);
  }
  results.push({
    ...row, verdict: reasons.length ? "check" : "strong", reason: reasons.join("; ") || "address and BIN agree",
    label: f.properties.label, lon, lat, bin: pad.bin ?? "", bbl: pad.bbl ?? "",
  });
  await new Promise((r) => setTimeout(r, 250));
}

// Two buildings pointed at one BIN (for example the two halves of a row) cannot both be right without review.
const byBin = Object.groupBy(results.filter((r) => r.bin), (r) => r.bin);
for (const r of results) if (r.bin && byBin[r.bin].length > 1) {
  r.verdict = "check";
  r.reason = [r.reason === "address and BIN agree" ? "" : r.reason, "same BIN suggested for another building"].filter(Boolean).join("; ");
}

const cols = ["verdict", "name", "borough", "address", "label", "bin", "bbl", "lon", "lat", "known_bin", "reason", "id"];
writeFileSync(out, [cols.join("\t"), ...results.map((r) => cols.map((c) => String(r[c] ?? "")).join("\t"))].join("\n") + "\n");
const strong = results.filter((r) => r.verdict === "strong").length;
console.log(`${results.length} standing buildings without a map point: ${strong} strong suggestions, ${results.length - strong} to check. Written to ${out}`);
