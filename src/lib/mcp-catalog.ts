// Read-only queries behind the MCP server. Server-only: reads the catalog snapshot
// through catalog.ts. No MCP, zod, or React imports.

import { existsSync } from "node:fs";
import path from "node:path";
import { atlasSearch, distanceMeters } from "./atlas";
import { buildBuildingReference, mapHomeHref } from "./building-reference";
import { typeGroups } from "./building-types";
import {
  designationsFor, fameOf, getBuilding, getBuildingPhotos, getLocation, getOutlines,
  publicBuildings, searchBuildings, summarize,
} from "./catalog";
import { designationNames } from "./catalog-filter-url";
import {
  boroughs, buildingPath, displayAddress, eraNames, showDate, statusGroups, statusLabel,
} from "./presentation";
import { tokenizeNormalized } from "./search-text";
import { siteOrigin } from "./site-metadata";
import type { Building, BuildingPhoto } from "./types";
import viewingSpotsJson from "./viewing-spots.json";

export const MCP_LIMITS = {
  textMaxChars: 120,          // any free-text input (query, architect, style, landmark, id)
  searchDefault: 10, searchMax: 25,
  offsetMax: 5000,
  nearDefaultRadiusM: 400, nearMaxRadiusM: 2000,
  nearDefault: 20, nearMax: 50,
  gapsDefault: 25, gapsMax: 100,
  timelineMax: 40, photosMax: 12, sourcesMax: 40, factsMax: 40, listMax: 20, // caps inside get_building
} as const;

export const SITE_ORIGIN = siteOrigin; // re-export siteOrigin from src/lib/site-metadata.ts

/** Thrown for bad input (unknown borough, radius too big, etc). B turns it into an MCP tool error (isError: true). */
export class McpInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "McpInputError";
  }
}

export type StatusGroup = "standing" | "lost" | "projects" | "other";      // keys of statusGroups in src/lib/presentation.ts
export type Designation = "landmark" | "district" | "nrhp";               // keys of designationNames
export type GapKind = "year" | "photo" | "map_point" | "map_outline";

export type PhotoCredit = {
  image_url: string;          // BuildingPhoto.path (R2, https://skyinfoline-photos.dcldev.com/...)
  source_page_url: string;    // BuildingPhoto.url (e.g. the Wikimedia Commons file page)
  title: string;
  alt: string;
  caption: string;
  creator: string | null;
  credit: string | null;
  license: string;            // BuildingPhoto.rights, verbatim (e.g. "CC BY-SA 4.0", "Public domain")
  license_url: string | null;
  depicted: string | null;    // showDate(depicted_date)
  changes: string | null;
  width: number;
  height: number;
  attribution: string;        // ready-to-print line: "<title> — <creator> (<credit>), <license>[, <license_url>]"; never empty
};

export type BuildingCard = {
  id: string;                 // stable nyc-<uuid>
  name: string;
  url: string;                // SITE_ORIGIN + buildingPath(id)
  borough: string;
  neighborhood: string | null;
  address: string | null;     // summarize().address
  status: string;             // raw status value, e.g. "standing", "demolished"
  status_label: string;       // statusLabel(status)
  year: string | null;        // summarize().year (opening ?? completion ?? construction)
  type: string | null;        // architecture.building_type as recorded
  architect: string | null;   // first person name in record.people, else null
  styles: string[];           // architecture.styles ?? []
  lat: number | null;         // getLocation(record).point
  lng: number | null;
  photo: PhotoCredit | null;  // first photo, with full credit
  matched_alias?: string;     // only when the query matched an alias
};

export type SearchInput = {
  query?: string;             // name / alias / address, ranked by searchBuildings() in src/lib/catalog.ts
  architect?: string;         // word-start match against atlasSearch().architects (same rule as searchAtlasIndex)
  style?: string;             // word-start match against atlasSearch().styles
  era?: string;               // eraNames key (e.g. "setback_and_art_deco") OR its label, case-insensitive
  borough?: string;           // one of boroughs, case-insensitive
  type?: string;              // one of typeGroups (src/lib/building-types.ts), case-insensitive
  status?: StatusGroup;
  designation?: Designation;
  limit?: number;             // default 10, max 25
  offset?: number;            // default 0, max 5000
};
export type SearchOutput = {
  total: number; offset: number; returned: number;
  results: BuildingCard[];
  facets_used: Record<string, string>;  // normalized filters actually applied
  note?: string;              // e.g. "No exact match; showing spelling-tolerant matches."
};
export type BuildingDetail = BuildingCard & {
  aliases: string[];
  addresses: string[];                              // displayAddress() of every address
  era: { key: string; label: string } | null;
  dates: { kind: string; date: string }[];          // every non-null entry of record.dates, showDate() text
  people: { name: string; role: string }[];         // record.people (capped listMax)
  materials: string[];
  heights: { type: string; value: number; unit: string }[];
  floors: number | null;
  designations: Designation[];                      // designationsFor(id)
  landmark_designation: string | null;              // BuildingReference.landmarkDesignation
  significance: { tier: string; reason: string };
  facts: { label: string; value: string; source_nums: number[] }[];   // BuildingReference.infobox (capped factsMax)
  timeline: { date: string | null; text: string }[];                  // BuildingReference.timeline (capped timelineMax)
  records_and_firsts: string[]; fun_facts: string[]; viewing_tips: string[];  // capped listMax each
  photos: PhotoCredit[];                            // ALL credits up to photosMax; photo_count gives the true total
  photo_count: number;
  sources: { num: number; label: string; owner: string | null; url: string; locators: string[] }[]; // BuildingReference.numbered
  map_url: string | null;                           // SITE_ORIGIN + mapHomeHref(id, point)
  missing: string[];                                // BuildingReference.missing
  truncated: string[];                              // names of fields that hit a cap
};
export type NearInput = { lat: number; lng: number; radius_m?: number; limit?: number };  // NYC bbox check: lat 40.4–41.0, lng -74.3 – -73.6
export type NearOutput = {
  center: { lat: number; lng: number }; radius_m: number; total: number; returned: number;
  results: (BuildingCard & { distance_m: number; bearing_deg: number })[];   // sorted by distance, rounded to whole metres/degrees
};
export type ViewingSpot = { label: string; lat: number; lng: number; distance_m: number; bearing_deg: number; visible_pct: number; look_up_deg: number };
export type ViewingSpotsOutput = {
  available: string[];                                // every landmark name in viewing-spots.json
  results: { landmark: string; building_id: string | null; building_url: string | null; subject: string; lat: number; lng: number; spots: ViewingSpot[] }[];
  method: string;                                     // one sentence: scored from 3D massing, % of the subject visible, see /views
  page_url: string;                                   // SITE_ORIGIN + "/views"
};
export type GapsInput = { missing?: GapKind[]; borough?: string; status?: StatusGroup; limit?: number; offset?: number };
export type GapsOutput = {
  counts: Record<GapKind, number>;                    // over ALL public buildings matching borough/status, not just the page
  public_total: number;
  total: number; offset: number; returned: number;    // buildings missing ALL of the requested kinds (default: any kind)
  results: { id: string; name: string; url: string; borough: string; missing: GapKind[] }[];  // ordered by fameOf() desc
};
export type CatalogInfo = {
  name: "SkyInfoLine"; site: string; buildings_public: number; with_point: number; with_photo: number;
  snapshot: "database" | "committed_export";          // .catalog/buildings.jsonl present => "database"
  generated_note: string;                              // "Data is a build-time snapshot; it changes on the next deploy."
  photo_license_note: string;                          // "Photos keep their own licenses; always show the attribution field."
};

const STATUS_GROUPS = Object.keys(statusGroups) as StatusGroup[];
const DESIGNATIONS = Object.keys(designationNames) as Designation[];
const GAP_KINDS: GapKind[] = ["year", "photo", "map_point", "map_outline"];
const NYC_LAT = { min: 40.4, max: 41.0 };
const NYC_LNG = { min: -74.3, max: -73.6 };
const EMPTY_FILTERS = { q: "", borough: "", status: "", era: "", type: "", designation: "", match: "" };
const VIEWING_METHOD = "These spots were scored from 3D massing: visible_pct is how much of the subject is in view compared with no other buildings around it, and look_up_deg is the angle up to its highest visible part. Trees and hills are not included. /views works out spots for any building.";
const names = new Intl.Collator("en-US", { numeric: true });

const emptyToUndef = (value: string | undefined) => {
  if (value == null) return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
};

function requireText(value: string | undefined, field: string) {
  const trimmed = emptyToUndef(value);
  if (trimmed && trimmed.length > MCP_LIMITS.textMaxChars) {
    throw new McpInputError(`${field} must be at most ${MCP_LIMITS.textMaxChars} characters.`);
  }
  return trimmed;
}

function clampLimit(value: number | undefined, fallback: number, max: number) {
  if (value == null || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(1, Math.trunc(value)));
}

function clampOffset(value: number | undefined) {
  if (value == null || !Number.isFinite(value)) return 0;
  return Math.min(MCP_LIMITS.offsetMax, Math.max(0, Math.trunc(value)));
}

function allowedList(values: readonly string[]) {
  return values.join(", ");
}

function resolveBorough(value: string | undefined) {
  const trimmed = emptyToUndef(value);
  if (!trimmed) return undefined;
  const match = boroughs.find((borough) => borough.toLowerCase() === trimmed.toLowerCase());
  if (!match) throw new McpInputError(`Unknown borough "${trimmed}". Allowed: ${allowedList(boroughs)}.`);
  return match;
}

function resolveEra(value: string | undefined) {
  const trimmed = emptyToUndef(value);
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  for (const [key, label] of Object.entries(eraNames)) {
    if (key.toLowerCase() === lower || label.toLowerCase() === lower) return key;
  }
  const allowed = Object.entries(eraNames).map(([key, label]) => `${key} (${label})`);
  throw new McpInputError(`Unknown era "${trimmed}". Allowed: ${allowedList(allowed)}.`);
}

function resolveType(value: string | undefined) {
  const trimmed = emptyToUndef(value);
  if (!trimmed) return undefined;
  const match = typeGroups.find((group) => group.toLowerCase() === trimmed.toLowerCase());
  if (!match) throw new McpInputError(`Unknown type "${trimmed}". Allowed: ${allowedList(typeGroups)}.`);
  return match;
}

function resolveStatus(value: string | undefined) {
  const trimmed = emptyToUndef(value);
  if (!trimmed) return undefined;
  const match = STATUS_GROUPS.find((group) => group === trimmed);
  if (!match) throw new McpInputError(`Unknown status "${trimmed}". Allowed: ${allowedList(STATUS_GROUPS)}.`);
  return match;
}

function resolveDesignation(value: string | undefined) {
  const trimmed = emptyToUndef(value);
  if (!trimmed) return undefined;
  const match = DESIGNATIONS.find((item) => item === trimmed);
  if (!match) throw new McpInputError(`Unknown designation "${trimmed}". Allowed: ${allowedList(DESIGNATIONS)}.`);
  return match;
}

function photoCredit(photo: BuildingPhoto): PhotoCredit | null {
  const license = photo.rights?.trim() ?? "";
  if (!license) return null;
  const title = photo.title?.trim() || "Untitled photo";
  const creator = photo.creator?.trim() || null;
  const credit = photo.credit?.trim() || null;
  const licenseUrl = photo.license_url?.trim() || null;
  const who = creator ?? "Unknown creator";
  const attribution = credit
    ? `${title} — ${who} (${credit}), ${license}${licenseUrl ? `, ${licenseUrl}` : ""}`
    : `${title} — ${who}, ${license}${licenseUrl ? `, ${licenseUrl}` : ""}`;
  if (!attribution) return null;
  return {
    image_url: photo.path,
    source_page_url: photo.url,
    title,
    alt: photo.alt ?? "",
    caption: photo.caption ?? "",
    creator,
    credit,
    license,
    license_url: licenseUrl,
    depicted: showDate(photo.depicted_date),
    changes: photo.changes,
    width: photo.width,
    height: photo.height,
    attribution,
  };
}

function creditedPhotos(id: string) {
  return getBuildingPhotos(id).flatMap((photo) => {
    const credit = photoCredit(photo);
    return credit ? [credit] : [];
  });
}

function publicRecord(id: string) {
  return getBuilding(id);
}

function toCard(record: Building, matchedAlias?: string): BuildingCard | null {
  if (!publicRecord(record.id)) return null;
  const summary = summarize(record, matchedAlias);
  const point = getLocation(record).point;
  const photos = creditedPhotos(record.id);
  const card: BuildingCard = {
    id: record.id,
    name: record.canonical_name,
    url: SITE_ORIGIN + buildingPath(record.id),
    borough: record.borough,
    neighborhood: record.neighborhood,
    address: summary.address,
    status: summary.status,
    status_label: statusLabel(summary.status),
    year: summary.year,
    type: summary.type,
    architect: record.people?.find((person) => person.name?.trim())?.name ?? null,
    styles: record.architecture?.styles ?? [],
    lat: point && Number.isFinite(point.lat) ? point.lat : null,
    lng: point && Number.isFinite(point.lon) ? point.lon : null,
    photo: photos[0] ?? null,
  };
  if (matchedAlias) card.matched_alias = matchedAlias;
  return card;
}

function namedRowMatch(query: string, rows: { query: string; buildingIds: string[] }[]) {
  const tokens = tokenizeNormalized(query);
  if (!tokens.length) return null;
  const ids = new Set<string>();
  for (const row of rows) {
    if (tokens.every((token) => row.query.startsWith(token) || row.query.includes(" " + token))) {
      for (const id of row.buildingIds) ids.add(id);
    }
  }
  return ids;
}

function compareFameName(a: Building, b: Building) {
  return fameOf(b.id) - fameOf(a.id) || names.compare(a.canonical_name, b.canonical_name);
}

function capList<T>(items: T[], max: number, field: string, truncated: string[]) {
  if (items.length > max) truncated.push(field);
  return items.slice(0, max);
}

function extractBuildingId(ref: string) {
  const stripped = ref.replace(/[?#].*$/, "").trim();
  const fromPath = stripped.match(/\/buildings\/(nyc-[0-9a-fA-F-]+)/);
  if (fromPath) return fromPath[1];
  if (/^nyc-[0-9a-fA-F-]+$/.test(stripped)) return stripped;
  return null;
}

function exactNameMatch(query: string) {
  const matches = searchBuildings({ ...EMPTY_FILTERS, q: query });
  return matches.find((match) => match.rank === 7) ?? null;
}

function initialBearingDeg(from: { lat: number; lon: number }, to: { lat: number; lon: number }) {
  const toRad = (deg: number) => deg * (Math.PI / 180);
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLon = toRad(to.lon - from.lon);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

function roundBearing(deg: number) {
  const rounded = Math.round(deg) % 360;
  return rounded < 0 ? rounded + 360 : rounded;
}

type ParsedSpot = ViewingSpot;
type ParsedLandmark = {
  name: string;
  subject: string;
  lat: number;
  lng: number;
  spots: ParsedSpot[];
  building_id: string | null;
};

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function parseSpot(value: unknown): ParsedSpot | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (typeof row.label !== "string" || !row.label.trim()) return null;
  if (!finiteNumber(row.lat) || !finiteNumber(row.lng)) return null;
  if (!finiteNumber(row.metres) || !finiteNumber(row.bearing)) return null;
  if (!finiteNumber(row.visible) || !finiteNumber(row.rise)) return null;
  return {
    label: row.label,
    lat: row.lat,
    lng: row.lng,
    distance_m: Math.round(row.metres),
    bearing_deg: roundBearing(row.bearing),
    visible_pct: row.visible,
    look_up_deg: row.rise,
  };
}

function mapLandmarkName(name: string) {
  const match = exactNameMatch(name);
  return match && publicRecord(match.record.id) ? match.record.id : null;
}

let landmarkCache: ParsedLandmark[] | undefined;
function landmarks(): ParsedLandmark[] {
  if (landmarkCache) return landmarkCache;
  const rows = Array.isArray(viewingSpotsJson) ? viewingSpotsJson : [];
  const parsed: ParsedLandmark[] = [];
  for (const value of rows) {
    if (!value || typeof value !== "object") continue;
    const row = value as Record<string, unknown>;
    if (typeof row.name !== "string" || !row.name.trim()) continue;
    if (!finiteNumber(row.lat) || !finiteNumber(row.lng)) continue;
    const spots = Array.isArray(row.spots) ? row.spots.flatMap((spot) => {
      const parsedSpot = parseSpot(spot);
      return parsedSpot ? [parsedSpot] : [];
    }) : [];
    parsed.push({
      name: row.name,
      subject: typeof row.subject === "string" ? row.subject : "",
      lat: row.lat,
      lng: row.lng,
      spots,
      building_id: mapLandmarkName(row.name),
    });
  }
  landmarkCache = parsed;
  return parsed;
}

function missingKinds(record: Building): GapKind[] {
  const missing: GapKind[] = [];
  if (summarize(record).year == null) missing.push("year");
  if (!getBuildingPhotos(record.id).length) missing.push("photo");
  if (!getLocation(record).point) missing.push("map_point");
  if (getOutlines(record.id) === undefined) missing.push("map_outline");
  return missing;
}

let catalogInfoCache: CatalogInfo | undefined;

export function searchCatalog(input: SearchInput): SearchOutput {
  const query = requireText(input.query, "query");
  const architect = requireText(input.architect, "architect");
  const style = requireText(input.style, "style");
  const era = resolveEra(input.era);
  const borough = resolveBorough(input.borough);
  const type = resolveType(input.type);
  const status = resolveStatus(input.status);
  const designation = resolveDesignation(input.designation);
  if (!query && !architect && !style && !era && !borough && !type && !status && !designation) {
    throw new McpInputError("Give a query or at least one filter");
  }

  const limit = clampLimit(input.limit, MCP_LIMITS.searchDefault, MCP_LIMITS.searchMax);
  const offset = clampOffset(input.offset);
  const facets_used: Record<string, string> = {};
  if (query) facets_used.query = query;
  if (architect) facets_used.architect = architect;
  if (style) facets_used.style = style;
  if (era) facets_used.era = era;
  if (borough) facets_used.borough = borough;
  if (type) facets_used.type = type;
  if (status) facets_used.status = status;
  if (designation) facets_used.designation = designation;

  const matches = searchBuildings({
    q: query ?? "",
    borough: borough ?? "",
    status: status ?? "",
    era: era ?? "",
    type: type ?? "",
    designation: designation ?? "",
    match: "",
  });

  const architectIds = architect ? namedRowMatch(architect, atlasSearch().architects) : null;
  const styleIds = style ? namedRowMatch(style, atlasSearch().styles) : null;
  let filtered = matches.filter((match) => {
    if (!publicRecord(match.record.id)) return false;
    if (architectIds && !architectIds.has(match.record.id)) return false;
    if (styleIds && !styleIds.has(match.record.id)) return false;
    return true;
  });

  if (!query) {
    filtered = [...filtered].sort((a, b) => compareFameName(a.record, b.record));
  }

  const page = filtered.slice(offset, offset + limit);
  const results = page.flatMap((match) => {
    const card = toCard(match.record, match.alias);
    return card ? [card] : [];
  });

  const output: SearchOutput = {
    total: filtered.length,
    offset,
    returned: results.length,
    results,
    facets_used,
  };
  if (query && filtered.length && filtered.every((match) => match.rank === 1)) {
    output.note = "No exact match; showing spelling-tolerant matches.";
  }
  return output;
}

export function getBuildingDetail(ref: string): BuildingDetail | null {
  if (typeof ref !== "string") throw new McpInputError("Give a building id, URL, or exact name.");
  const trimmed = requireText(ref, "id");
  if (!trimmed) throw new McpInputError("Give a building id, URL, or exact name.");

  const extracted = extractBuildingId(trimmed);
  let record = extracted ? publicRecord(extracted) : undefined;
  let matchedAlias: string | undefined;
  if (!record) {
    const exact = exactNameMatch(trimmed.replace(/[?#].*$/, "").trim());
    if (exact && publicRecord(exact.record.id)) {
      record = exact.record;
      matchedAlias = exact.alias;
    }
  }
  if (!record) return null;

  const card = toCard(record, matchedAlias);
  const reference = buildBuildingReference(record.id);
  if (!card || !reference) return null;

  const truncated: string[] = [];
  const photos = creditedPhotos(record.id);
  const point = getLocation(record).point;
  const mapHref = mapHomeHref(record.id, point && Number.isFinite(point.lat) && Number.isFinite(point.lon)
    ? { lat: point.lat, lon: point.lon }
    : null);
  const dates = Object.entries(record.dates ?? {}).flatMap(([kind, value]) => {
    const date = showDate(value);
    return date ? [{ kind, date }] : [];
  });
  const people = (record.people ?? []).flatMap((person) =>
    person.name?.trim() ? [{ name: person.name, role: person.role ?? "" }] : [],
  );
  const heights = (record.measurements?.heights ?? []).flatMap((height) =>
    Number.isFinite(height.value) ? [{ type: height.type, value: height.value, unit: height.unit }] : [],
  );
  const facts = reference.infobox.map((field) => ({
    label: field.label,
    value: field.value,
    source_nums: field.sourceNums,
  }));
  const timeline = reference.timeline.map((event) => ({ date: event.date, text: event.text }));
  const sources = reference.numbered.map((source) => ({
    num: source.num,
    label: source.label,
    owner: source.owner ?? null,
    url: source.href,
    locators: source.locators,
  }));
  const aliases = (record.aliases ?? []).map((alias) => alias.name).filter(Boolean);
  const addresses = (record.addresses ?? []).map((address) => displayAddress(address.text));
  const era = record.era
    ? { key: record.era, label: eraNames[record.era] ?? record.era }
    : null;
  const designations = [...designationsFor(record.id)].filter((item): item is Designation =>
    DESIGNATIONS.includes(item as Designation),
  );

  return {
    ...card,
    aliases,
    addresses,
    era,
    dates,
    people: capList(people, MCP_LIMITS.listMax, "people", truncated),
    materials: record.architecture?.materials ?? [],
    heights,
    floors: record.measurements?.floor_counts?.[0]?.value ?? null,
    designations,
    landmark_designation: reference.landmarkDesignation,
    significance: { tier: record.significance.tier, reason: record.significance.reason },
    facts: capList(facts, MCP_LIMITS.factsMax, "facts", truncated),
    timeline: capList(timeline, MCP_LIMITS.timelineMax, "timeline", truncated),
    records_and_firsts: capList(record.records_and_firsts ?? [], MCP_LIMITS.listMax, "records_and_firsts", truncated),
    fun_facts: capList(record.fun_facts ?? [], MCP_LIMITS.listMax, "fun_facts", truncated),
    viewing_tips: capList(record.viewing ?? [], MCP_LIMITS.listMax, "viewing_tips", truncated),
    photos: capList(photos, MCP_LIMITS.photosMax, "photos", truncated),
    photo_count: photos.length,
    sources: capList(sources, MCP_LIMITS.sourcesMax, "sources", truncated),
    map_url: mapHref ? SITE_ORIGIN + mapHref : null,
    missing: reference.missing,
    truncated,
  };
}

export function buildingsNear(input: NearInput): NearOutput {
  const { lat, lng } = input;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new McpInputError("lat and lng must be finite numbers.");
  }
  if (lat < NYC_LAT.min || lat > NYC_LAT.max || lng < NYC_LNG.min || lng > NYC_LNG.max) {
    throw new McpInputError("lat must be between 40.4 and 41.0, and lng between -74.3 and -73.6.");
  }
  const radius = input.radius_m == null ? MCP_LIMITS.nearDefaultRadiusM : input.radius_m;
  if (!Number.isFinite(radius) || radius <= 0) {
    throw new McpInputError("radius_m must be a positive number of metres.");
  }
  if (radius > MCP_LIMITS.nearMaxRadiusM) {
    throw new McpInputError(`radius_m must be at most ${MCP_LIMITS.nearMaxRadiusM}.`);
  }
  const limit = clampLimit(input.limit, MCP_LIMITS.nearDefault, MCP_LIMITS.nearMax);
  const center = { lat, lon: lng };

  const hits = publicBuildings.flatMap((record) => {
    if (!publicRecord(record.id)) return [];
    const point = getLocation(record).point;
    if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lon)) return [];
    const distance = distanceMeters(center, { lat: point.lat, lon: point.lon });
    if (distance > radius) return [];
    const card = toCard(record);
    if (!card) return [];
    return [{
      card,
      distance,
      fame: fameOf(record.id),
      bearing: initialBearingDeg(center, { lat: point.lat, lon: point.lon }),
    }];
  }).sort((a, b) => a.distance - b.distance || b.fame - a.fame || names.compare(a.card.name, b.card.name));

  const results = hits.slice(0, limit).map((hit) => ({
    ...hit.card,
    distance_m: Math.round(hit.distance),
    bearing_deg: roundBearing(hit.bearing),
  }));
  return {
    center: { lat, lng },
    radius_m: radius,
    total: hits.length,
    returned: results.length,
    results,
  };
}

export function viewingSpots(input: { landmark?: string }): ViewingSpotsOutput {
  const landmark = requireText(input.landmark, "landmark");
  const rows = landmarks();
  const available = rows.map((row) => row.name);
  let selected = rows;
  if (landmark) {
    const asId = extractBuildingId(landmark) ?? (/^nyc-/.test(landmark) ? landmark : null);
    const lower = landmark.toLowerCase();
    selected = rows.filter((row) =>
      row.name.toLowerCase().includes(lower) || (asId != null && row.building_id === asId),
    );
  }
  return {
    available,
    results: selected.map((row) => ({
      landmark: row.name,
      building_id: row.building_id,
      building_url: row.building_id ? SITE_ORIGIN + buildingPath(row.building_id) : null,
      subject: row.subject,
      lat: row.lat,
      lng: row.lng,
      spots: row.spots,
    })),
    method: VIEWING_METHOD,
    page_url: SITE_ORIGIN + "/views",
  };
}

export function catalogGaps(input: GapsInput): GapsOutput {
  const borough = resolveBorough(input.borough);
  const status = resolveStatus(input.status);
  const limit = clampLimit(input.limit, MCP_LIMITS.gapsDefault, MCP_LIMITS.gapsMax);
  const offset = clampOffset(input.offset);
  let requested: GapKind[] | undefined;
  if (input.missing != null) {
    if (!Array.isArray(input.missing)) throw new McpInputError(`missing must be a list of: ${allowedList(GAP_KINDS)}.`);
    requested = [];
    for (const kind of input.missing) {
      if (!GAP_KINDS.includes(kind)) {
        throw new McpInputError(`Unknown gap kind "${String(kind)}". Allowed: ${allowedList(GAP_KINDS)}.`);
      }
      if (!requested.includes(kind)) requested.push(kind);
    }
    if (!requested.length) requested = undefined;
  }

  const pool = publicBuildings.filter((record) => {
    if (!publicRecord(record.id)) return false;
    if (borough && record.borough !== borough) return false;
    if (status) {
      const group = statusGroups[status] as readonly string[];
      if (!group.includes(record.status?.value ?? "unknown")) return false;
    }
    return true;
  });

  const counts: Record<GapKind, number> = { year: 0, photo: 0, map_point: 0, map_outline: 0 };
  const scored = pool.map((record) => {
    const missing = missingKinds(record);
    for (const kind of missing) counts[kind] += 1;
    return { record, missing };
  });

  const matched = scored.filter(({ missing }) => {
    if (!requested) return missing.length > 0;
    return requested.every((kind) => missing.includes(kind));
  }).sort((a, b) => compareFameName(a.record, b.record));

  const page = matched.slice(offset, offset + limit);
  return {
    counts,
    public_total: pool.length,
    total: matched.length,
    offset,
    returned: page.length,
    results: page.map(({ record, missing }) => ({
      id: record.id,
      name: record.canonical_name,
      url: SITE_ORIGIN + buildingPath(record.id),
      borough: record.borough,
      missing,
    })),
  };
}

export function catalogInfo(): CatalogInfo {
  if (catalogInfoCache) return catalogInfoCache;
  let with_point = 0;
  let with_photo = 0;
  for (const record of publicBuildings) {
    if (getLocation(record).point) with_point += 1;
    if (getBuildingPhotos(record.id).length) with_photo += 1;
  }
  catalogInfoCache = {
    name: "SkyInfoLine",
    site: SITE_ORIGIN,
    buildings_public: publicBuildings.length,
    with_point,
    with_photo,
    snapshot: existsSync(path.join(process.cwd(), ".catalog", "buildings.jsonl")) ? "database" : "committed_export",
    generated_note: "Data is a build-time snapshot; it changes on the next deploy.",
    photo_license_note: "Photos keep their own licenses; always show the attribution field.",
  };
  return catalogInfoCache;
}
