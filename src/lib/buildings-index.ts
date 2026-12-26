import { atlasKeyFromSlug, atlasSlugFromKey } from "./atlas-slugs";
import { typeGroup, typeGroups } from "./building-types";
import { designationsFor, designationNames, fameOf, getBuilding, getBuildingPhotos, publicBuildings } from "./catalog";
import {
  completionLabel,
  completionYear,
  landmarkNumber,
  mapHomePath,
  primaryStyleLabel,
  recordedArchitect,
  roofHeightFeet,
} from "./atlas-reference";
import { atlasSearch, atlasPoints } from "./atlas";
import { boroughs, eraNames, statusGroupNames, statusGroups } from "./presentation";
import { normalize } from "./search-text";
import { keyOf } from "./vocab-normalize";
import type { Building } from "./types";
import { historicDistrict, officialFactsFor } from "./official-facts";

import type { BuildingsIndexFilters, BuildingsIndexSort } from "./buildings-index-url";
import {
  BUILDINGS_INDEX_PAGE_SIZE,
  buildingsIndexPath as buildIndexPath,
  buildingsSortOptions,
} from "./buildings-index-url";

export type { BuildingsIndexFilters, BuildingsIndexSort } from "./buildings-index-url";
export { BUILDINGS_INDEX_PAGE_SIZE, buildingsSortOptions } from "./buildings-index-url";

export type BuildingsIndexRow = {
  id: string;
  name: string;
  completed: string | null;
  completedYear: number | null;
  heightFt: number;
  style: string | null;
  architect: string | null;
  landmark: string | null;
  photos: number;
  borough: string;
  mapped: boolean;
  type: string | null;
  district: string | null;
};

const names = new Intl.Collator("en-US", { numeric: true });

let rowCache: BuildingsIndexRow[] | undefined;

export function allBuildingsIndexRows(): BuildingsIndexRow[] {
  if (rowCache) return rowCache;
  const mapped = new Set(atlasPoints().points.map(point => point.id));
  rowCache = publicBuildings.map(record => rowFromBuilding(record, mapped.has(record.id)));
  return rowCache;
}

function rowFromBuilding(record: Building, mapped: boolean): BuildingsIndexRow {
  return {
    id: record.id,
    mapped,
    type: typeGroup(record.architecture?.building_type),
    district: historicDistrict(officialFactsFor(record.id)),
    name: record.canonical_name,
    completed: completionLabel(record),
    completedYear: completionYear(record),
    heightFt: roofHeightFeet(record),
    style: primaryStyleLabel(record),
    architect: recordedArchitect(record),
    landmark: landmarkNumber(record),
    photos: getBuildingPhotos(record.id).length,
    borough: record.borough,
  };
}

let architectIds: Map<string, Set<string>> | undefined;
function buildingsForArchitect(slug: string) {
  if (!architectIds) {
    architectIds = new Map(atlasSearch().architects.map(row => [atlasSlugFromKey(row.key), new Set(row.buildingIds)]));
  }
  return architectIds.get(slug);
}

function matchesFilters(row: BuildingsIndexRow, record: Building, filters: BuildingsIndexFilters) {
  const query = filters.q;
  if (query) {
    // Every word has to turn up somewhere in the names and addresses, in any order.
    const text = [
      record.canonical_name, ...(record.aliases ?? []).map(alias => alias.name), ...(record.addresses ?? []).map(address => address.text),
    ].map(normalize).join(" ");
    if (!query.split(" ").every(word => text.includes(word))) return false;
  }
  if (filters.type && filters.type !== row.type) return false;
  if (filters.district && filters.district !== row.district) return false;
  if (filters.borough && filters.borough !== row.borough) return false;
  if (filters.era && filters.era !== record.era) return false;

  const statusFilter = statusGroups[filters.status as keyof typeof statusGroups] as readonly string[] | undefined;
  if (statusFilter && !statusFilter.includes(record.status?.value ?? "unknown")) return false;

  if (filters.designation && !designationsFor(row.id).has(filters.designation)) return false;

  if (filters.photo === "yes" && row.photos < 1) return false;
  if (filters.photo === "no" && row.photos > 0) return false;

  if (filters.style) {
    const key = row.style && keyOf(row.style);
    if (atlasSlugFromKey(key ?? "") !== filters.style) return false;
  }

  if (filters.architect && !buildingsForArchitect(filters.architect)?.has(row.id)) return false;

  return true;
}

export function filterBuildingsIndexRows(filters: BuildingsIndexFilters) {
  const normalized = { ...filters, q: normalize(filters.q) };
  return allBuildingsIndexRows().filter((row) => {
    const record = getBuilding(row.id);
    return record && matchesFilters(row, record, normalized);
  });
}

export function sortBuildingsIndexRows(rows: BuildingsIndexRow[], sort: BuildingsIndexSort, order: "asc" | "desc") {
  const dir = order === "desc" ? -1 : 1;
  const sorted = [...rows];
  sorted.sort((a, b) => {
    const compareStrings = (left: string | null, right: string | null) =>
      names.compare(left ?? "", right ?? "") * dir;

    switch (sort) {
      case "completed": {
        const ya = a.completedYear ?? (order === "asc" ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY);
        const yb = b.completedYear ?? (order === "asc" ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY);
        return (ya - yb) * dir || names.compare(a.name, b.name);
      }
      case "height":
        return (a.heightFt - b.heightFt) * dir || names.compare(a.name, b.name);
      case "style":
        return compareStrings(a.style, b.style) || names.compare(a.name, b.name);
      case "architect":
        return compareStrings(a.architect, b.architect) || names.compare(a.name, b.name);
      case "landmark":
        return compareStrings(a.landmark, b.landmark) || names.compare(a.name, b.name);
      case "photos":
        return (a.photos - b.photos) * dir || names.compare(a.name, b.name);
      case "famous":
        return (fameOf(a.id) - fameOf(b.id)) * dir || names.compare(a.name, b.name);
      case "name":
      default:
        return names.compare(a.name, b.name) * dir || a.id.localeCompare(b.id) * dir;
    }
  });
  return sorted;
}

export function buildingsIndexPath(filters: Parameters<typeof buildIndexPath>[0]) {
  return buildIndexPath(filters);
}

export function mapHomePathFromBuildingsFilters(filters: BuildingsIndexFilters) {
  const params: Record<string, string> = {};
  if (filters.q) params.q = filters.q;
  if (filters.type) params.type = filters.type;
  if (filters.district) params.district = filters.district;
  if (filters.borough) params.borough = filters.borough;
  if (filters.era) params.era = filters.era;
  if (filters.status) params.status = filters.status;
  if (filters.designation === "landmark") params.lm = "1";
  else if (filters.designation) params.designation = filters.designation;
  if (filters.style) params.styleSlug = filters.style;
  if (filters.architect) params.arch = atlasKeyFromSlug(filters.architect);
  if (filters.photo === "yes") params.photo = "1";
  if (filters.photo === "no") params.photo = "0";
  return mapHomePath(params);
}

function categoryOptions(active: BuildingsIndexFilters, key: "type" | "district") {
  const counts = new Map<string, number>();
  for (const row of filterBuildingsIndexRows({ ...active, [key]: "" })) {
    const name = row[key];
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  if (active[key] && !counts.has(active[key])) counts.set(active[key], 0);
  return Array.from(counts, ([name, count]) => ({ name, count })).sort((a, b) => names.compare(a.name, b.name));
}

export function buildingsFilterFacets(active: BuildingsIndexFilters) {
  const boroughCounts = new Map<string, number>();
  const eraCounts = new Map<string, number>();
  const statusCounts = new Map<string, number>();
  const designationCounts = new Map<string, number>();
  const photoCounts = { yes: 0, no: 0 };

  const boroughRows = filterBuildingsIndexRows({ ...active, borough: "" });
  for (const row of boroughRows) {
    boroughCounts.set(row.borough, (boroughCounts.get(row.borough) ?? 0) + 1);
  }

  const base = filterBuildingsIndexRows({ ...active, era: "" });
  for (const row of base) {
    const record = getBuilding(row.id);
    if (record?.era) eraCounts.set(record.era, (eraCounts.get(record.era) ?? 0) + 1);
  }

  for (const row of filterBuildingsIndexRows({ ...active, status: "" })) {
    const record = getBuilding(row.id);
    const group = Object.entries(statusGroups).find(([, values]) =>
      (values as readonly string[]).includes(record?.status?.value ?? "unknown"),
    )?.[0];
    if (group) statusCounts.set(group, (statusCounts.get(group) ?? 0) + 1);
  }

  for (const row of filterBuildingsIndexRows({ ...active, designation: "" })) {
    for (const key of designationsFor(row.id)) {
      designationCounts.set(key, (designationCounts.get(key) ?? 0) + 1);
    }
  }

  for (const row of filterBuildingsIndexRows({ ...active, photo: "" })) {
    if (row.photos > 0) photoCounts.yes += 1;
    else photoCounts.no += 1;
  }

  return {
    total: boroughRows.length,
    type: categoryOptions(active, "type"),
    district: categoryOptions(active, "district"),
    boroughs: boroughs.map((name) => ({ name, count: boroughCounts.get(name) ?? 0 })).filter((item) => item.count > 0),
    eras: Object.entries(eraNames).map(([key, name]) => ({ key, name, count: eraCounts.get(key) ?? 0 })).filter((item) => item.count > 0),
    statuses: Object.entries(statusGroupNames).map(([key, name]) => ({ key, name, count: statusCounts.get(key) ?? 0 })).filter((item) => item.count > 0),
    designations: Object.entries(designationNames).map(([key, name]) => ({ key, name, count: designationCounts.get(key) ?? 0 })).filter((item) => item.count > 0),
    photos: photoCounts,
    styles: styleIndexFacet(active),
    architects: architectIndexFacet(active),
  };
}

function architectIndexFacet(active: BuildingsIndexFilters) {
  const ids = new Set(filterBuildingsIndexRows({ ...active, architect: "" }).map(row => row.id));
  return atlasSearch().architects.map(row => ({
    slug: atlasSlugFromKey(row.key), name: row.name, count: row.buildingIds.filter(id => ids.has(id)).length,
  })).filter(row => row.count > 0);
}

// Count the same primary style used by matchesFilters.
function styleIndexFacet(active: BuildingsIndexFilters) {
  const counts = new Map<string, number>();
  for (const row of filterBuildingsIndexRows({ ...active, style: "" })) {
    const key = row.style && keyOf(row.style);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const index = atlasSearch();
  const names = new Map(index.styles.map(row => [row.key, row.name]));
  return Array.from(counts, ([key, count]) => ({
    slug: atlasSlugFromKey(key), name: names.get(key) ?? key, count,
  })).sort((a, b) => a.name.localeCompare(b.name, "en-US"));
}

export function readBuildingsIndexParams(params: Record<string, string | string[] | undefined>) {
  const read = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value.trim().slice(0, 120) : "";
  };
  const sort = read("sort") as BuildingsIndexSort;
  const validSort = buildingsSortOptions.some((option) => option.value === sort) ? sort : "famous";
  const order: "asc" | "desc" = read("order") === "desc" || (validSort === "famous" && read("order") !== "asc") ? "desc" : "asc";
  const pageRaw = Number.parseInt(read("page"), 10);
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const filters: BuildingsIndexFilters = {
    q: read("q"),
    type: typeGroups.includes(read("type")) ? read("type") : "",
    district: read("district"),
    borough: boroughs.some((b) => b === read("borough")) ? read("borough") : "",
    status: Object.hasOwn(statusGroupNames, read("status")) ? read("status") : "",
    era: Object.hasOwn(eraNames, read("era")) ? read("era") : "",
    style: read("style"),
    architect: read("architect"),
    designation: Object.hasOwn(designationNames, read("designation")) ? read("designation") : "",
    photo: read("photo") === "yes" || read("photo") === "no" ? read("photo") : "",
  };
  return { filters, sort: validSort, order, page };
}

export function paginateBuildingsIndexRows(rows: BuildingsIndexRow[], page: number) {
  const totalPages = Math.max(1, Math.ceil(rows.length / BUILDINGS_INDEX_PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * BUILDINGS_INDEX_PAGE_SIZE;
  return {
    rows: rows.slice(start, start + BUILDINGS_INDEX_PAGE_SIZE),
    page: safePage,
    totalPages,
  };
}