import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// Public-record facts attached to buildings (landmark status, tax-lot facts, style, ...). Written at build time
// from the database (scripts/pull-catalog.mjs); absent in local builds from the committed files.
export type OfficialFact = { field: string; source: string; scope: string; value: unknown };

const file = path.join(process.cwd(), ".catalog", "official-facts.json");
const byBuilding: Record<string, OfficialFact[]> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};

export const officialFactsFor = (id: string): OfficialFact[] => byBuilding[id] ?? [];

// LPC also puts designation categories in its district field. Fall back
// to PLUTO when LPC supplies a category instead of a district name.
export function historicDistrict(facts: OfficialFact[]) {
  for (const field of ["lpc_historic_district", "historic_district"]) {
    const value = facts.find((fact) => fact.field === field)?.value;
    if (typeof value === "string" && value.trim() && !/^(individual|scenic|interior) landmark$/i.test(value.trim())) {
      return value.trim();
    }
  }
  return null;
}

const LAND_USE: Record<string, string> = {
  "01": "One and two family residential", "02": "Multi-family walk-up residential", "03": "Multi-family elevator residential",
  "04": "Mixed residential and commercial", "05": "Commercial and office", "06": "Industrial and manufacturing",
  "07": "Transportation and utility", "08": "Public facilities and institutions", "09": "Open space and recreation",
  "10": "Parking", "11": "Vacant land",
};

export type PublicRecordRow = { label: string; text: string; href?: string; note?: string };

// Turns raw facts into labelled rows. Values already shown from our own research (floors) are not repeated.
export function publicRecordRows(facts: OfficialFact[], opts: { hasOwnFloors: boolean }): PublicRecordRow[] {
  const first = (field: string) => facts.find((fact) => fact.field === field)?.value;
  const rows: PublicRecordRow[] = [];
  const lp = first("lpc_designation") as { name?: string; type?: string; lp_number?: string; designated?: string } | undefined;
  const report = first("designation_report_url");
  if (lp?.type && lp.type !== "Historic District") {
    const when = lp.designated ? ` (designated ${lp.designated.slice(0, 4)})` : "";
    rows.push({ label: "Landmark status", text: `${lp.type}${lp.lp_number ? `, ${lp.lp_number}` : ""}${when}`, href: typeof report === "string" ? report.replace(/^http:/, "https:") : undefined, note: report ? "Designation report" : undefined });
  }
  const nr = first("nrhp_listing") as { listed?: string; url?: string; ref_number?: string } | undefined;
  if (nr) rows.push({ label: "National Register of Historic Places", text: `Listed${nr.listed ? ` ${nr.listed.slice(0, 4)}` : ""}${nr.ref_number ? `, reference ${nr.ref_number}` : ""}`, href: nr.url });
  const district = historicDistrict(facts);
  if (typeof district === "string") rows.push({ label: "Historic district", text: district });
  const style = first("style"); if (typeof style === "string") rows.push({ label: "Style (as recorded by LPC)", text: style });
  const material = first("primary_material"); if (typeof material === "string") rows.push({ label: "Primary material (LPC)", text: material });
  const use = first("original_use"); if (typeof use === "string") rows.push({ label: "Original use (LPC)", text: use });
  const arch = first("architect_as_recorded"); if (typeof arch === "string" && arch.trim()) rows.push({ label: "Architect (as recorded by LPC)", text: arch });
  const built = first("construction_date") as { text?: string } | undefined;
  if (built?.text) rows.push({ label: "Construction date (LPC)", text: built.text });
  const floors = first("floors");
  if (!opts.hasOwnFloors && typeof floors === "number" && floors > 0) rows.push({ label: "Floors", text: String(floors), note: "tax lot record" });
  const landUse = first("land_use"); if (typeof landUse === "string" && LAND_USE[landUse.padStart(2, "0")]) rows.push({ label: "Land use", text: LAND_USE[landUse.padStart(2, "0")], note: "tax lot record" });
  const cls = first("building_class"); if (typeof cls === "string" && cls.trim()) rows.push({ label: "City building class", text: cls, note: "tax lot record" });
  const zone = first("zoning"); if (typeof zone === "string" && zone.trim()) rows.push({ label: "Zoning", text: zone, note: "tax lot record" });
  const area = first("lot_area_sqft"); if (typeof area === "number" && area > 0) rows.push({ label: "Lot area", text: `${area.toLocaleString("en-US")} sq ft`, note: "tax lot record" });
  const bArea = first("building_area_sqft"); if (typeof bArea === "number" && bArea > 1) rows.push({ label: "Building floor area", text: `${bArea.toLocaleString("en-US")} sq ft`, note: "tax lot record" });
  const onLot = first("buildings_on_lot"); if (typeof onLot === "number" && onLot > 1) rows.push({ label: "Buildings on the lot", text: String(onLot), note: "tax lot record" });
  const units = first("residential_units"); if (typeof units === "number" && units > 0) rows.push({ label: "Residential units", text: units.toLocaleString("en-US"), note: "tax lot record" });
  const qid = first("wikidata_qid"); if (typeof qid === "string") rows.push({ label: "Wikidata", text: qid, href: `https://www.wikidata.org/wiki/${qid}` });
  return rows;
}

// The common name from Wikidata ("40 Wall Street"), when it differs from every name we already show.
export function commonNameFor(id: string, shown: string[]): string | null {
  const label = officialFactsFor(id).find((fact) => fact.field === "wikidata_label")?.value;
  if (typeof label !== "string" || !label.trim()) return null;
  const key = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return shown.some((name) => key(name) === key(label)) ? null : label;
}
