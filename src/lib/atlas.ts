import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  getBuildingPhotos, getLocation, hiddenRepeats, publicBuildings, summarize,
} from "./catalog";
import { officialFactsFor } from "./official-facts";
import { statusGroups } from "./presentation";
import { normalize, normalizeAddress } from "./search-text";
import type { Building } from "./types";
import { keyOf, parseDesigners, parseStyles, type DesignerCredit } from "./vocab-normalize";

export type AtlasPoint = {
  id: string;
  lng: number;
  lat: number;
  roofFt: number;
  hasPhoto: boolean;
  borough: string | null;
  era: string | null;
  /** Normalized keys from parsed styles and LPC recorded style (map style facet). */
  styleKeys: string[];
  /** First `architecture.styles` entry as recorded (style index pages). */
  recordedStyles: string[];
  /** keyOf the primary displayed style label (buildings index style filter). */
  primaryStyleKey: string | null;
  architectKey: string | null;
  landmark: boolean;
  designationDistrict: boolean;
  designationNrhp: boolean;
  /** Buildings index status group: standing | lost | projects | other. */
  statusGroup: keyof typeof statusGroups | "other";
  /** Normalized name and aliases for buildings-index `q` substring search. */
  searchParts: string[];
  name: string;
  status: string;
  tier: string;
  address: string | null;
  year: string | null;
  type: string | null;
  alias: string | null;
  photoUrl: string | null;
};

export type AtlasCounts = {
  buildings: number;
  withCoordinates: number;
  withPhotos: number;
};

export type AtlasSearchBuilding = {
  id: string;
  name: string;
  /** Normalized name and aliases for word-start palette search (addresses excluded). */
  nameQuery: string;
  query: string;
};

export type AtlasSearchNamed = {
  key: string;
  name: string;
  query: string;
  buildingIds: string[];
};

export type AtlasStyleYearLink = {
  year: number | null;
  prev: string | null;
  next: string | null;
};

export type AtlasSearchPublicPayload = {
  meta: AtlasCounts;
  buildings: AtlasSearchBuilding[];
  architects: AtlasSearchNamed[];
  styles: AtlasSearchNamed[];
};

export type AtlasGroupings = {
  architect: Record<string, string[]>;
  style: Record<string, string[]>;
  era: Record<string, string[]>;
};

export type AtlasDerived = {
  nearby: Record<string, string[]>;
  groupings: AtlasGroupings;
  styleYear: Record<string, Record<string, AtlasStyleYearLink>>;
};

export type AtlasPointsPayload = {
  meta: AtlasCounts;
  points: AtlasPoint[];
};

const dataDir = existsSync(path.join(process.cwd(), ".catalog", "buildings.jsonl")) ? ".catalog" : "catalog";

function loadArchitectAliases(): Map<string, string> {
  const file = path.join(process.cwd(), dataDir, "architect-aliases.json");
  const fallback = path.join(process.cwd(), "catalog", "architect-aliases.json");
  const text = readFileSync(existsSync(file) ? file : fallback, "utf8");
  const json = JSON.parse(text) as { entries: { alias: string; canonical: string }[] };
  const map = new Map<string, string>();
  for (const { alias, canonical } of json.entries) map.set(keyOf(alias), canonical);
  return map;
}

const architectAliases = loadArchitectAliases();

function resolveArchitectName(name: string) {
  return architectAliases.get(keyOf(name)) ?? name;
}

function architectKeyForName(name: string) {
  const canonical = resolveArchitectName(name);
  const key = keyOf(canonical);
  return key || null;
}

function roundCoord(value: number) {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function roofHeightFeet(record: Building): number {
  const roof = record.measurements?.heights?.find((height) =>
    height.type === "roof" && height.unit === "ft" && height.condition === "observed" &&
    height.reference === "lowest_building_ground" && height.value > 0,
  );
  return roof?.value ?? 0;
}

function isLandmark(id: string) {
  return officialFactsFor(id).some((fact) =>
    fact.field === "lpc_designation" && (fact.value as { type?: string })?.type !== "Historic District",
  );
}

function designationFlags(id: string) {
  let district = false;
  let nrhp = false;
  for (const fact of officialFactsFor(id)) {
    if (fact.field === "lpc_historic_district" || fact.field === "historic_district") district = true;
    if (fact.field === "nrhp_listing") nrhp = true;
  }
  return { district, nrhp };
}

function statusGroupFor(record: Building): keyof typeof statusGroups | "other" {
  const status = record.status?.value ?? "unknown";
  for (const [group, values] of Object.entries(statusGroups)) {
    if ((values as readonly string[]).includes(status)) return group as keyof typeof statusGroups;
  }
  return "other";
}

function searchPartsFor(record: Building): string[] {
  const parts = [normalize(record.canonical_name)];
  for (const alias of record.aliases ?? []) parts.push(normalize(alias.name));
  return parts;
}

function yearFor(record: Building): number | null {
  const date = record.dates?.opening ?? record.dates?.completion ?? record.dates?.construction;
  if (!date?.start) return null;
  const year = Number.parseInt(date.start.slice(0, 4), 10);
  return Number.isFinite(year) ? year : null;
}

function creditCountsAsArchitect(role: string | null) {
  if (!role) return true;
  if (role === "builder" || role === "contractor" || role === "engineer" || role === "landscape architect") return false;
  return true;
}

function architectCredits(record: Building): DesignerCredit[] {
  const credits: DesignerCredit[] = [];
  for (const person of record.people ?? []) {
    if (!person.name?.trim()) continue;
    for (const credit of parseDesigners(person.name)) {
      const role = credit.role ?? person.role ?? null;
      if (!creditCountsAsArchitect(role)) continue;
      credits.push({ ...credit, role: "architect" });
    }
  }
  const recorded = officialFactsFor(record.id).find((fact) => fact.field === "architect_as_recorded")?.value;
  if (typeof recorded === "string" && recorded.trim()) {
    for (const credit of parseDesigners(recorded)) {
      if (!creditCountsAsArchitect(credit.role)) continue;
      credits.push({ ...credit, role: "architect" });
    }
  }
  return credits;
}

function primaryArchitectKey(record: Building): string | null {
  const credit = architectCredits(record)[0];
  return credit ? architectKeyForName(credit.name) : null;
}

function recordedStylesFor(record: Building): string[] {
  return record.architecture?.styles ?? [];
}

function primaryStyleKeyFor(record: Building): string | null {
  const raw = record.architecture?.styles?.[0];
  if (!raw) return null;
  const parsed = parseStyles(raw)[0];
  if (!parsed) return null;
  const key = keyOf(parsed.name);
  return key || null;
}

function styleKeysFor(record: Building): string[] {
  const keys = new Set<string>();
  const addRaw = (raw: string) => {
    for (const style of parseStyles(raw)) {
      const key = keyOf(style.name);
      if (key) keys.add(key);
    }
  };
  for (const raw of record.architecture?.styles ?? []) addRaw(raw);
  const recorded = officialFactsFor(record.id).find((fact) => fact.field === "style")?.value;
  if (typeof recorded === "string") addRaw(recorded);
  return [...keys];
}

function styleNameForKey(key: string, records: Building[]) {
  for (const record of records) {
    for (const raw of record.architecture?.styles ?? []) {
      for (const style of parseStyles(raw)) {
        if (keyOf(style.name) === key) return style.name;
      }
    }
    const recorded = officialFactsFor(record.id).find((fact) => fact.field === "style")?.value;
    if (typeof recorded === "string") {
      for (const style of parseStyles(recorded)) {
        if (keyOf(style.name) === key) return style.name;
      }
    }
  }
  return key;
}

export function distanceMeters(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
) {
  const earth = 6_371_000;
  const toRad = (deg: number) => deg * (Math.PI / 180);
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * earth * Math.asin(Math.sqrt(h));
}

type Located = { record: Building; lng: number; lat: number };

function locatedBuildings(): Located[] {
  const located: Located[] = [];
  for (const record of publicBuildings) {
    if (hiddenRepeats.has(record.id)) continue;
    const { point } = getLocation(record);
    if (!point || !Number.isFinite(point.lon) || !Number.isFinite(point.lat)) continue;
    located.push({ record, lng: point.lon, lat: point.lat });
  }
  return located;
}

function buildNearby(located: Located[]) {
  const nearby: Record<string, string[]> = {};
  for (const origin of located) {
    const ranked = located
      .filter((other) => other.record.id !== origin.record.id)
      .map((other) => ({
        id: other.record.id,
        d: distanceMeters(
          { lat: origin.lat, lon: origin.lng },
          { lat: other.lat, lon: other.lng },
        ),
      }))
      .sort((a, b) => a.d - b.d || a.id.localeCompare(b.id))
      .slice(0, 8)
      .map((item) => item.id);
    nearby[origin.record.id] = ranked;
  }
  return nearby;
}

function buildStyleYear(records: Building[]) {
  const byStyle = new Map<string, { id: string; year: number | null; name: string }[]>();
  for (const record of records) {
    const year = yearFor(record);
    for (const key of styleKeysFor(record)) {
      const list = byStyle.get(key) ?? [];
      list.push({ id: record.id, year, name: record.canonical_name });
      byStyle.set(key, list);
    }
  }
  const styleYear: Record<string, Record<string, AtlasStyleYearLink>> = {};
  const names = new Intl.Collator("en-US", { numeric: true });
  for (const [styleKey, list] of byStyle) {
    list.sort((a, b) => {
      const ya = a.year ?? Number.POSITIVE_INFINITY;
      const yb = b.year ?? Number.POSITIVE_INFINITY;
      return ya - yb || names.compare(a.name, b.name) || a.id.localeCompare(b.id);
    });
    const chain: Record<string, AtlasStyleYearLink> = {};
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      chain[item.id] = {
        year: item.year,
        prev: i > 0 ? list[i - 1].id : null,
        next: i < list.length - 1 ? list[i + 1].id : null,
      };
    }
    styleYear[styleKey] = chain;
  }
  return styleYear;
}

function buildGroupings(records: Building[]) {
  const architect = new Map<string, string[]>();
  const style = new Map<string, string[]>();
  const era = new Map<string, string[]>();
  for (const record of records) {
    const archKey = primaryArchitectKey(record);
    if (archKey) {
      const list = architect.get(archKey) ?? [];
      list.push(record.id);
      architect.set(archKey, list);
    }
    for (const styleKey of styleKeysFor(record)) {
      const list = style.get(styleKey) ?? [];
      list.push(record.id);
      style.set(styleKey, list);
    }
    if (record.era) {
      const list = era.get(record.era) ?? [];
      list.push(record.id);
      era.set(record.era, list);
    }
  }
  const sortIds = (ids: string[]) => [...ids].sort((a, b) => a.localeCompare(b));
  return {
    architect: Object.fromEntries([...architect].map(([k, v]) => [k, sortIds(v)])),
    style: Object.fromEntries([...style].map(([k, v]) => [k, sortIds(v)])),
    era: Object.fromEntries([...era].map(([k, v]) => [k, sortIds(v)])),
  };
}

function architectRole(value: string | null | undefined) {
  if (!value) return true;
  return value.includes("architect") || value === "designer";
}

function buildSearchIndex(records: Building[], groupings: ReturnType<typeof buildGroupings>) {
  const buildings: AtlasSearchBuilding[] = records.map((record) => {
    const nameParts = [
      record.canonical_name,
      ...(record.aliases ?? []).map((alias) => alias.name),
    ];
    const allParts = [
      ...nameParts,
      ...((record.addresses ?? []).map((address) => address.text)),
    ];
    return {
      id: record.id,
      name: record.canonical_name,
      nameQuery: normalize(nameParts.join(" ")),
      query: normalize(allParts.join(" ")) + " " + normalizeAddress(allParts.join(" ")),
    };
  });

  const architectRows = new Map<string, AtlasSearchNamed>();
  const addArchitect = (key: string, name: string, buildingId: string) => {
    const existing = architectRows.get(key);
    if (existing) {
      if (!existing.buildingIds.includes(buildingId)) existing.buildingIds.push(buildingId);
      return;
    }
    architectRows.set(key, {
      key,
      name,
      query: normalize(name),
      buildingIds: [buildingId],
    });
  };

  for (const record of records) {
    const credits = architectCredits(record);
    for (const credit of credits) {
      const key = architectKeyForName(credit.name);
      if (!key) continue;
      addArchitect(key, resolveArchitectName(credit.name), record.id);
    }
    for (const person of record.people ?? []) {
      if (!architectRole(person.role)) continue;
      const raw = person.name?.trim();
      if (raw?.includes(";")) addArchitect(`raw:${normalize(raw)}`, raw, record.id);
    }
  }

  for (const [key, buildingIds] of Object.entries(groupings.architect)) {
    if (architectRows.has(key)) {
      const row = architectRows.get(key)!;
      for (const id of buildingIds) {
        if (!row.buildingIds.includes(id)) row.buildingIds.push(id);
      }
      continue;
    }
    let label = key;
    for (const record of records) {
      const credit = architectCredits(record).find((c) => architectKeyForName(c.name) === key);
      if (credit) { label = resolveArchitectName(credit.name); break; }
    }
    architectRows.set(key, { key, name: label, query: normalize(label), buildingIds: [...buildingIds] });
  }

  const architects: AtlasSearchNamed[] = [...architectRows.values()]
    .map((row) => ({ ...row, buildingIds: [...row.buildingIds].sort((a, b) => a.localeCompare(b)) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const styles: AtlasSearchNamed[] = Object.entries(groupings.style).map(([key, buildingIds]) => ({
    key,
    name: styleNameForKey(key, records),
    query: normalize(styleNameForKey(key, records)),
    buildingIds,
  })).sort((a, b) => a.name.localeCompare(b.name));

  return { buildings, architects, styles };
}

let cached: { points: AtlasPointsPayload; search: AtlasSearchPublicPayload; derived: AtlasDerived } | undefined;

export function buildAtlas() {
  if (cached) return cached;

  const records = publicBuildings.filter((record) => !hiddenRepeats.has(record.id));
  const located = locatedBuildings();
  const withPhotos = records.filter((record) => getBuildingPhotos(record.id).length > 0).length;

  const counts: AtlasCounts = {
    buildings: records.length,
    withCoordinates: located.length,
    withPhotos,
  };

  const points: AtlasPoint[] = located.map(({ record, lng, lat }) => {
    const designations = designationFlags(record.id);
    const summary = summarize(record);
    const photos = getBuildingPhotos(record.id);
    return {
      id: record.id,
      lng: roundCoord(lng),
      lat: roundCoord(lat),
      roofFt: roofHeightFeet(record),
      hasPhoto: photos.length > 0,
      borough: record.borough,
      era: record.era,
      styleKeys: styleKeysFor(record),
      recordedStyles: recordedStylesFor(record),
      primaryStyleKey: primaryStyleKeyFor(record),
      architectKey: primaryArchitectKey(record),
      landmark: isLandmark(record.id),
      designationDistrict: designations.district,
      designationNrhp: designations.nrhp,
      statusGroup: statusGroupFor(record),
      searchParts: searchPartsFor(record),
      name: summary.name,
      status: summary.status,
      tier: record.significance.tier,
      address: summary.address,
      year: summary.year,
      type: summary.type,
      alias: summary.alias,
      photoUrl: photos[0]?.path ?? null,
    };
  });

  const pointIds = new Set(points.map((p) => p.id));
  if (pointIds.size !== points.length) throw new Error("Atlas points contain a duplicate building id.");

  const groupings = buildGroupings(records);
  const index = buildSearchIndex(records, groupings);
  const derived: AtlasDerived = {
    nearby: buildNearby(located),
    groupings,
    styleYear: buildStyleYear(records),
  };

  for (const id of Object.keys(derived.nearby)) {
    if (derived.nearby[id].includes(id)) throw new Error(`Atlas nearby for ${id} includes the building itself.`);
  }

  cached = {
    points: { meta: counts, points },
    search: { meta: counts, ...index },
    derived,
  };
  return cached;
}

export function atlasPoints(): AtlasPointsPayload {
  return buildAtlas().points;
}

/** Palette-oriented search index only (no nearby, groupings, or style-year chains). */
export function atlasSearch(): AtlasSearchPublicPayload {
  return buildAtlas().search;
}

/** Map and panel helpers kept server-side; not exposed on `/data/search.json`. */
export function atlasDerived(): AtlasDerived {
  return buildAtlas().derived;
}