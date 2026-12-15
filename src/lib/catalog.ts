import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { typeGroup, typeGroups } from "./building-types";
import { commonNameFor, officialFactsFor } from "./official-facts";
import { boroughs, designationNames, displayAddress, eraNames, showDate, statusGroupNames, statusGroups } from "./presentation";
import type { SearchFilters } from "./search-types";
import { fuzzyMatch, normalize, normalizeAddress } from "./search-text";
import type {
  CatalogGeometry, CatalogMarkers, CatalogOutlines, Building, BuildingPhoto, BuildingSummary, Evidence, Source, StatusEvent, Viewpoint,
} from "./types";

// Where the data comes from: the snapshot pulled from the database at build time (.catalog/, see
// scripts/pull-catalog.mjs) when there is one, otherwise the committed files in catalog/.
const dataDir = existsSync(path.join(process.cwd(), ".catalog", "buildings.jsonl")) ? ".catalog" : "catalog";

function readRows<T>(file: string): T[] {
  const text = readFileSync(path.join(process.cwd(), dataDir, file), "utf8");
  return text.split("\n").filter(Boolean).map((line) => JSON.parse(line) as T);
}

function indexBy<T>(items: T[], key: (item: T) => string) {
  const grouped = new Map<string, T[]>();
  for (const item of items) {
    const id = key(item);
    const entries = grouped.get(id);
    if (entries) entries.push(item);
    else grouped.set(id, [item]);
  }
  return grouped;
}

const heldIdentityFlags = new Set(["possible_overlapping_lpc_identity", "lpc_action_scope_unresolved"]);
const catalog = readRows<Building>("buildings.jsonl");
const context = readRows<Building>("context-entities.jsonl");
const sources = new Map(readRows<Source>("source-registry.jsonl").map((source) => [source.source_id, source]));
const statusHistory = indexBy(readRows<StatusEvent>("status-history.jsonl"), (event) => event.entity_id);
const buildingPhotos = indexBy(readRows<BuildingPhoto>("building-photos.jsonl"), (photo) => photo.entity_id);
let outlineIndex: Map<string, CatalogGeometry[]> | undefined;

const listedBuildings = catalog.filter((record) =>
  record.borough &&
  record.significance?.reason &&
  record.evidence.some((claim) => sources.has(claim.source_id)) &&
  !record.research.flags?.some((flag) => heldIdentityFlags.has(flag)),
);

// Buildings added from public data by rule can repeat a researched building that sits on a second city footprint
// (same name, a few hundred metres at most). Those repeats are left out of the site until someone reviews them.
const isPromoted = (record: Building) => Boolean(record.research.flags?.includes("promoted_public_data"));
const researchedByName = indexBy(listedBuildings.filter((record) => !isPromoted(record)), (record) => normalize(record.canonical_name));
const near = (a: Building, b: Building) => {
  const p = a.spatial?.point, q = b.spatial?.point;
  if (!p || !q) return true;
  return Math.hypot((p.lat - q.lat) * 111_000, (p.lon - q.lon) * 84_000) < 400;
};
export const hiddenRepeats = new Set(listedBuildings.filter((record) =>
  isPromoted(record) && (researchedByName.get(normalize(record.canonical_name)) ?? []).some((other) => near(record, other)),
).map((record) => record.id));

export const publicBuildings = listedBuildings.filter((record) => !hiddenRepeats.has(record.id));

const buildingsById = new Map(publicBuildings.map((record) => [record.id, record]));
const linkTargets = new Map([...context, ...publicBuildings].map((record) => [record.id, record]));

if (new Set([...catalog, ...context].map((record) => record.id)).size !== catalog.length + context.length) {
  throw new Error("The catalog contains a duplicate canonical ID.");
}

const names = new Intl.Collator("en-US", { numeric: true });

export function getBuilding(id: string) {
  return buildingsById.get(id);
}

export function getBuildingPhotos(id: string) {
  return buildingPhotos.get(id) ?? [];
}

function relatedAddress(building: Building) {
  const relationship = building.relationships?.find((item) => item.type === "replaced_by" && item.description);
  if (!relationship?.description) return null;
  const target = buildingsById.get(relationship.target_id);
  return target?.addresses?.find((address) =>
    normalize(relationship.description!).includes(normalize(address.text)),
  )?.text ?? null;
}

export function buildingSummary(building: Building, matchedAlias?: string): BuildingSummary {
  const address = building.addresses?.[0]?.text ?? relatedAddress(building);
  const date = building.dates?.opening ?? building.dates?.completion ?? building.dates?.construction;
  return {
    id: building.id,
    name: building.canonical_name,
    borough: building.borough,
    address: address ? displayAddress(address) : null,
    status: building.status?.value ?? "unknown",
    year: showDate(date),
    type: building.architecture?.building_type ?? null,
    alias: matchedAlias ?? null,
  };
}

const searchable = publicBuildings.map((record) => ({
  record,
  name: normalize(record.canonical_name),
  aliases: [...(record.aliases ?? []).map((alias) => alias.name), commonNameFor(record.id, [record.canonical_name])]
    .filter((name): name is string => Boolean(name)).map((name) => ({ label: name, text: normalize(name) })),
  addresses: (record.addresses ?? []).map((address) => normalizeAddress(address.text)),
  relatedAddress: normalizeAddress(relatedAddress(record) ?? ""),
  designations: designationsFor(record.id),
  // Architect and style as recorded in public records, so a search for "McKim" or "Art Deco" finds them.
  recorded: normalize(officialFactsFor(record.id)
    .filter((fact) => (fact.field === "architect_as_recorded" || fact.field === "style") && typeof fact.value === "string")
    .map((fact) => fact.value as string).join(" ")),
}));

type Searchable = typeof searchable[number];

function score(entry: Searchable, query: string, addressQuery: string) {
  if (!query) return { rank: 1, alias: undefined };
  const alias = entry.aliases.find((value) => value.text === query);
  if (entry.name === query || alias) return { rank: 7, alias: alias?.label };
  if (entry.addresses.includes(addressQuery)) return { rank: 6, alias: undefined };
  if (entry.relatedAddress === addressQuery) return { rank: 5, alias: undefined };
  const prefix = entry.aliases.find((value) => value.text.startsWith(query));
  if (entry.name.startsWith(query) || prefix || entry.addresses.some((value) => value.startsWith(addressQuery))) {
    return { rank: 4, alias: prefix?.label };
  }
  const substring = entry.aliases.find((value) => value.text.includes(query));
  if (entry.name.includes(query) || substring || entry.addresses.some((value) => value.includes(addressQuery))) {
    return { rank: 3, alias: substring?.label };
  }
  if (entry.recorded && entry.recorded.includes(query)) return { rank: 2, alias: undefined };
  const haystack = [entry.name, ...entry.aliases.map((value) => value.text), ...entry.addresses].join(" ");
  const tokens = addressQuery.split(" ");
  return { rank: tokens.every((token) => haystack.includes(token)) ? 2 : 0, alias: undefined };
}

const tierPoints: Record<string, number> = { iconic: 6, significant: 2.5, locally_significant: 0 };
const stagePoints: Record<string, number> = { profiled: 1, curated_candidate: 0.5, source_indexed: 0 };

// How much people are likely to want this building: how many Wikipedia language editions cover it (the strongest
// signal), our own research tier, landmark and National Register status, height, and whether we have a photo.
function computeFame(record: Building) {
  const facts = officialFactsFor(record.id);
  const value = (field: string) => facts.find((fact) => fact.field === field)?.value;
  const sitelinks = Number(value("wikidata_sitelinks") ?? 0) || 0;
  const roof = Number(value("roof_height_ft") ?? 0) || 0;
  const landmark = facts.some((fact) => fact.field === "lpc_designation" && (fact.value as { type?: string })?.type !== "Historic District");
  const nrhp = facts.some((fact) => fact.field === "nrhp_listing");
  return 3 * Math.log1p(sitelinks) + (tierPoints[record.significance?.tier] ?? 0) + (stagePoints[record.research.stage] ?? 0) +
    (landmark ? 1.5 : 0) + (nrhp ? 1 : 0) + Math.min(2, roof / 400) + (buildingPhotos.has(record.id) ? 1 : 0);
}
const fameById = new Map(publicBuildings.map((record) => [record.id, computeFame(record)]));
export const fameOf = (id: string) => fameById.get(id) ?? 0;

function compareBuildings(a: Building, b: Building) {
  return fameOf(b.id) - fameOf(a.id) || names.compare(a.canonical_name, b.canonical_name);
}


export type { SearchFilters } from "./search-types";

export const catalogBuildingCount = publicBuildings.length;

export function buildingHasPhoto(id: string) {
  return buildingPhotos.has(id);
}

export function leadPhotoPath(id: string) {
  return buildingPhotos.get(id)?.[0]?.path ?? null;
}

function stylesForRecord(record: Building) {
  const fromArch = record.architecture?.styles ?? [];
  const fromFacts = officialFactsFor(record.id)
    .filter((fact) => fact.field === "style" && typeof fact.value === "string")
    .map((fact) => fact.value as string);
  return [...new Set([...fromArch, ...fromFacts])];
}

function architectsForRecord(record: Building) {
  const people = (record.people ?? [])
    .filter((person) => person.role.includes("architect") || person.role.includes("builder"))
    .map((person) => person.name);
  const recorded = officialFactsFor(record.id)
    .filter((fact) => fact.field === "architect_as_recorded" && typeof fact.value === "string")
    .map((fact) => fact.value as string);
  return [...new Set([...people, ...recorded])];
}

function passesFilters(entry: Searchable, filters: SearchFilters, options?: { omit?: keyof SearchFilters }) {
  const { record } = entry;
  const statusFilter = statusGroups[filters.status as keyof typeof statusGroups] as readonly string[] | undefined;
  if (options?.omit !== "borough" && filters.borough && filters.borough !== record.borough) return false;
  if (options?.omit !== "era" && filters.era && filters.era !== record.era) return false;
  if (options?.omit !== "designation" && filters.designation && !entry.designations.has(filters.designation)) return false;
  if (options?.omit !== "type" && filters.type && filters.type !== typeGroup(record.architecture?.building_type)) return false;
  if (options?.omit !== "status" && statusFilter && !statusFilter.includes(record.status?.value ?? "unknown")) return false;
  if (options?.omit !== "photos" && filters.photos === "1" && !buildingPhotos.has(record.id)) return false;
  if (options?.omit !== "style" && filters.style) {
    const wanted = normalize(filters.style);
    if (!stylesForRecord(record).some((style) => normalize(style) === wanted)) return false;
  }
  if (options?.omit !== "architect" && filters.architect) {
    const wanted = normalize(filters.architect);
    if (!architectsForRecord(record).some((name) => normalize(name) === wanted)) return false;
  }
  return true;
}

const styleCounts = new Map<string, number>();
const architectCounts = new Map<string, number>();
for (const record of publicBuildings) {
  for (const style of stylesForRecord(record)) {
    styleCounts.set(style, (styleCounts.get(style) ?? 0) + 1);
  }
  for (const architect of architectsForRecord(record)) {
    architectCounts.set(architect, (architectCounts.get(architect) ?? 0) + 1);
  }
}

export const popularStyles = [...styleCounts.entries()]
  .sort((a, b) => b[1] - a[1] || names.compare(a[0], b[0]))
  .map(([name, count]) => ({ name, count }));

export const popularArchitects = [...architectCounts.entries()]
  .sort((a, b) => b[1] - a[1] || names.compare(a[0], b[0]))
  .map(([name, count]) => ({ name, count }));

function matchingEntries(filters: SearchFilters, omit?: keyof SearchFilters) {
  return searchable.filter((entry) => passesFilters(entry, filters, omit ? { omit } : undefined));
}

export function filterFacetCounts(filters: SearchFilters) {
  const base = matchingEntries(filters);
  return {
    boroughs: boroughs.map((id) => ({
      id,
      label: id,
      count: matchingEntries(filters, "borough").filter((entry) => entry.record.borough === id).length,
    })),
    eras: Object.entries(eraNames).map(([id, label]) => ({
      id,
      label,
      count: matchingEntries(filters, "era").filter((entry) => entry.record.era === id).length,
    })),
    styles: popularStyles.slice(0, 24).map(({ name }) => ({
      id: name,
      label: name,
      count: matchingEntries(filters, "style").filter((entry) =>
        stylesForRecord(entry.record).some((style) => normalize(style) === normalize(name)),
      ).length,
    })),
    designations: Object.entries(designationNames).map(([id, label]) => ({
      id,
      label,
      count: matchingEntries(filters, "designation").filter((entry) => entry.designations.has(id)).length,
    })),
    statuses: Object.entries(statusGroupNames).map(([id, label]) => ({
      id,
      label,
      count: matchingEntries(filters, "status").filter((entry) => {
        const group = statusGroups[id as keyof typeof statusGroups] as readonly string[] | undefined;
        return group?.includes(entry.record.status?.value ?? "unknown");
      }).length,
    })),
    types: availableTypes.map((id) => ({
      id,
      label: id,
      count: matchingEntries(filters, "type").filter((entry) =>
        typeGroup(entry.record.architecture?.building_type) === id,
      ).length,
    })),
    photos: {
      with: base.filter((entry) => buildingPhotos.has(entry.record.id)).length,
      without: base.filter((entry) => !buildingPhotos.has(entry.record.id)).length,
    },
  };
}

function distanceMeters(a: Building, b: Building) {
  const p = a.spatial?.point;
  const q = b.spatial?.point;
  if (!p || !q) return Number.POSITIVE_INFINITY;
  return Math.hypot((p.lat - q.lat) * 111_000, (p.lon - q.lon) * 84_000);
}

function rankByPhotoThenFame(records: Building[]) {
  return [...records].sort((a, b) => {
    const photoDelta = Number(buildingPhotos.has(b.id)) - Number(buildingPhotos.has(a.id));
    return photoDelta || compareBuildings(a, b);
  });
}

export function nearbyBuildings(record: Building, limit = 8) {
  return publicBuildings
    .filter((other) => other.id !== record.id)
    .map((other) => ({ record: other, meters: distanceMeters(record, other) }))
    .filter((item) => Number.isFinite(item.meters))
    .sort((a, b) => a.meters - b.meters)
    .slice(0, limit);
}

export function buildingsWithStyle(style: string, limit = 12) {
  const wanted = normalize(style);
  return rankByPhotoThenFame(
    publicBuildings.filter((record) => stylesForRecord(record).some((value) => normalize(value) === wanted)),
  ).slice(0, limit);
}

export function buildingsByArchitect(architect: string, limit = 12) {
  const wanted = normalize(architect);
  return rankByPhotoThenFame(
    publicBuildings.filter((record) => architectsForRecord(record).some((value) => normalize(value) === wanted)),
  ).slice(0, limit);
}

export function primaryStyleFor(record: Building) {
  return stylesForRecord(record)[0] ?? null;
}

export function primaryArchitectFor(record: Building) {
  return architectsForRecord(record)[0] ?? null;
}

export type CommandSearchResult = {
  buildings: BuildingSummary[];
  architects: { name: string; count: number }[];
};

export function commandSearch(query: string, limit = 8): CommandSearchResult {
  const matches = searchBuildings({
    q: query, borough: "", status: "", era: "", type: "", designation: "", style: "", photos: "", architect: "",
  });
  const buildings = searchResults(matches.slice(0, limit));
  const normalized = normalize(query);
  const architects = !normalized ? [] : popularArchitects
    .filter((item) => normalize(item.name).includes(normalized))
    .slice(0, 6);
  return { buildings, architects };
}

export function photoFeaturedBuildings(limit = 12) {
  return publicBuildings
    .filter((record) => buildingPhotos.has(record.id))
    .sort(compareBuildings)
    .slice(0, limit)
    .map((record) => ({ ...buildingSummary(record), photoPath: leadPhotoPath(record.id) }));
}

export function photoBuildingsForEra(era: string, limit = 6) {
  return publicBuildings
    .filter((record) => record.era === era && buildingPhotos.has(record.id))
    .sort(compareBuildings)
    .slice(0, limit)
    .map((record) => ({ ...buildingSummary(record), photoPath: leadPhotoPath(record.id)! }));
}

export function photoBuildingsForStyle(style: string, limit = 6) {
  const wanted = normalize(style);
  return publicBuildings
    .filter((record) =>
      buildingPhotos.has(record.id) && stylesForRecord(record).some((value) => normalize(value) === wanted),
    )
    .sort(compareBuildings)
    .slice(0, limit)
    .map((record) => ({ ...buildingSummary(record), photoPath: leadPhotoPath(record.id)! }));
}

export function enrichSummaries(summaries: BuildingSummary[]) {
  return summaries.map((building) => ({
    ...building,
    photoPath: leadPhotoPath(building.id),
  }));
}

// Which official designations a building carries, from public-record facts (empty in local builds without them).
function designationsFor(id: string) {
  const facts = officialFactsFor(id);
  const found = new Set<string>();
  for (const fact of facts) {
    if (fact.field === "lpc_designation" && (fact.value as { type?: string })?.type !== "Historic District") found.add("landmark");
    if (fact.field === "lpc_historic_district" || fact.field === "historic_district") found.add("district");
    if (fact.field === "nrhp_listing") found.add("nrhp");
  }
  return found;
}

const usedTypes = new Set(publicBuildings.map((building) => typeGroup(building.architecture?.building_type)));
export const availableTypes = typeGroups.filter((group) => usedTypes.has(group));

export function searchBuildings(filters: SearchFilters) {
  const query = normalize(filters.q);
  const addressQuery = normalizeAddress(filters.q);

  const filtered = searchable.filter((entry) => passesFilters(entry, filters, undefined));
  let matches = filtered.flatMap((entry) => {
    const match = score(entry, query, addressQuery);
    return match.rank ? [{ record: entry.record, ...match }] : [];
  });
  // Only when nothing matches as typed, look again allowing for a misspelled word.
  if (!matches.length && query) {
    matches = filtered.flatMap((entry) => {
      const labels = [entry.name, ...entry.aliases.map((value) => value.text)];
      return labels.some((label) => fuzzyMatch(query, label.split(" ")))
        ? [{ record: entry.record, rank: 1, alias: undefined }] : [];
    });
  }
  return matches.sort((a, b) => b.rank - a.rank || compareBuildings(a.record, b.record));
}

export function searchResults(matches: ReturnType<typeof searchBuildings>) {
  return matches.map(({ record, alias }) => buildingSummary(record, alias));
}

function mappedRoofHeightFeet(record: Building): number {
  const roof = record.measurements?.heights?.find((height) =>
    height.type === "roof" && height.unit === "ft" && height.condition === "observed" &&
    height.reference === "lowest_building_ground" && height.value > 0,
  );
  return roof?.value ?? 0;
}

export function markersFor(records: Building[]): CatalogMarkers {
  return {
    type: "FeatureCollection",
    features: records.flatMap((record) => {
      const { point } = getLocation(record);
      if (!point || !Number.isFinite(point.lon) || !Number.isFinite(point.lat)) return [];
      return [{
        type: "Feature",
        id: record.id,
        geometry: { type: "Point", coordinates: [point.lon, point.lat] },
        properties: {
          id: record.id,
          name: record.canonical_name,
          status: record.status?.value ?? "unknown",
          tier: record.significance.tier,
          h: mappedRoofHeightFeet(record),
        },
      }];
    }),
  };
}

function shapesFor(id: string) {
  outlineIndex ??= indexBy(readRows<CatalogGeometry>("building-geometry.jsonl"), (shape) => shape.entity_id);
  const shapes = outlineIndex.get(id)?.filter((item) => item.role === "mapped_outline") ?? [];
  const current = shapes.filter((item) => item.condition === "current_source");
  return current.length ? current : shapes;
}

export function getLocation(record: Building) {
  const shapes = shapesFor(record.id);
  const isArchived = shapes[0]?.condition === "historic_source";
  const point = record.spatial?.point ?? (isArchived ? pointFromArchive(shapes[0]) : null);
  return { point, isArchived, evidence: shapes.flatMap((shape) => shape.evidence) };
}

function pointFromArchive(outline: CatalogGeometry) {
  const vertices = outline.geometry.type === "MultiPolygon"
    ? outline.geometry.coordinates.flat(2)
    : outline.geometry.coordinates.flat();
  if (!vertices.length) return null;
  const longitudes = vertices.map(([lon]) => lon);
  const latitudes = vertices.map(([, lat]) => lat);
  return {
    lon: (Math.min(...longitudes) + Math.max(...longitudes)) / 2,
    lat: (Math.min(...latitudes) + Math.max(...latitudes)) / 2,
    method: "archived_outline_center",
    accuracy_m: null,
  };
}

export function getOutlines(id: string): CatalogOutlines | undefined {
  const shapes = shapesFor(id);
  if (!shapes.length) return undefined;
  return {
    type: "FeatureCollection",
    features: shapes.map((shape) => ({ type: "Feature", geometry: shape.geometry, properties: {} })),
  };
}

export function relatedBuildings(record: Building) {
  return (record.relationships ?? []).flatMap((relation, index) => {
    const target = linkTargets.get(relation.target_id);
    if (!target) return [];
    return [{ relation, target, index, link: buildingsById.has(target.id) }];
  });
}

export function getStatusEvents(id: string) {
  return (statusHistory.get(id) ?? []).filter((event) => !event.is_catalog_summary);
}

export function sourceLink(sourceId: string, url?: string | null) {
  const source = sources.get(sourceId);
  const address = url ?? source?.url;
  if (!address || !/^https?:\/\//i.test(address)) return null;
  return { href: address, label: source?.title ?? sourceId, owner: source?.owner };
}

export function citationsFor(record: Building, field: string) {
  return record.evidence.filter((claim) =>
    claim.paths?.some((claimPath) =>
      claimPath === field || claimPath.startsWith(field + "/") || field.startsWith(claimPath + "/"),
    ),
  );
}

export function uniqueReferences(evidence: Evidence[]) {
  const links = new Map<string, NonNullable<ReturnType<typeof sourceLink>> & { locators: string[] }>();

  for (const claim of evidence) {
    const link = sourceLink(claim.source_id, claim.url);
    if (!link) continue;
    const existing = links.get(link.href);
    if (!existing) links.set(link.href, { ...link, locators: claim.locator ? [claim.locator] : [] });
    else if (claim.locator && !existing.locators.includes(claim.locator)) existing.locators.push(claim.locator);
  }

  return [...links.values()];
}

const featuredNames = [
  "56 Leonard Street", "Pennsylvania Station, original headhouse",
  "120th Police Precinct Station House", "Pieter Claesen Wyckoff House",
  "TWA Flight Center headhouse", "Yankee Stadium, original",
];

export const featuredBuildings = featuredNames.flatMap((name) => {
  const record = publicBuildings.find((building) => building.canonical_name === name);
  return record ? [buildingSummary(record)] : [];
});

export const boroughCounts = new Map(
  [...indexBy(publicBuildings, (record) => record.borough)].map(([borough, records]) => [borough, records.length]),
);

const viewpoints = readRows<Viewpoint>("viewpoints.jsonl");

for (const viewpoint of viewpoints) {
  for (const observation of viewpoint.observations) {
    for (const target of observation.targets) {
      if (!buildingsById.has(target.entity_id)) {
        throw new Error(`Viewpoint ${viewpoint.id} tags ${target.entity_id}, which is not a published building.`);
      }
    }
  }
}

// The skyline pilot uses the first photo observation that has tagged buildings.
export function getSkyline() {
  for (const viewpoint of viewpoints) {
    for (const observation of viewpoint.observations) {
      const targets = observation.targets.flatMap((target) => {
        const building = buildingsById.get(target.entity_id);
        if (!building || !target.image_box) return [];
        return [{ ...target, image_box: target.image_box, building: buildingSummary(building) }];
      });
      if (targets.length && observation.media) return { viewpoint, observation, media: observation.media, targets };
    }
  }
  return undefined;
}

export function sourceRegistryWithCounts() {
  const counts = new Map<string, number>();
  for (const record of publicBuildings) {
    for (const id of new Set(record.evidence.map((claim) => claim.source_id))) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...sources.values()].map((source) => ({ ...source, buildings: counts.get(source.source_id) ?? 0 }));
}
