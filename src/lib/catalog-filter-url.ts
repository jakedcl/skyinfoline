import { atlasKeyFromSlug } from "./atlas-slugs";
import { typeGroups } from "./building-types";
import { boroughs, eraNames, statusGroupNames, statusGroups } from "./presentation";
import { encodeFilterQuery } from "./filter-query";

// Shared filter vocabulary. The map, browse and explore keep their existing URL dialects:
// e.g. style is a facet key on the map but a primary-style slug on Browse.
export type CatalogFilters = {
  q: string;
  type: string;
  district: string;
  borough: string;
  status: string;
  era: string;
  style: string;
  architect: string;
  designation: string;
  photo: string;
  match?: string;
};
export type BuildingsIndexFilters = Omit<CatalogFilters, "match">;
export type SearchFilters = Pick<CatalogFilters, "q" | "borough" | "status" | "era" | "type" | "designation" | "match">;
export type AtlasFilters = Pick<CatalogFilters, "borough" | "type" | "district" | "era" | "style" | "q"> & {
  /** Exact `architecture.styles` label (style reference pages). */
  styleRec: string;
  /** Hyphen slug of `primaryStyleKey` (buildings index). */
  styleSlug: string;
  arch: string;
  landmark: boolean;
  photo: boolean;
  photoNo: boolean;
  /** Buildings index status group key. */
  status: keyof typeof statusGroups | "";
  /** Historic district or NRHP (landmark uses `landmark`). */
  designation: "district" | "nrhp" | "";
};

export const EMPTY_ATLAS_FILTERS: AtlasFilters = {
  borough: "",
  type: "",
  district: "",
  era: "",
  style: "",
  styleRec: "",
  styleSlug: "",
  arch: "",
  landmark: false,
  photo: false,
  photoNo: false,
  q: "",
  status: "",
  designation: "",
};

export const designationNames: Record<string, string> = {
  landmark: "Individual or interior landmark",
  district: "In a historic district",
  nrhp: "National Register of Historic Places",
};

type Params = Record<string, string | string[] | undefined>;

export function readFilterParam(params: Params, key: string, maxLength: number) {
  const value = params[key];
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function readSharedFields(read: (key: string) => string, types: readonly string[]) {
  const type = read("type"), borough = read("borough"), status = read("status"), era = read("era");
  return {
    type: types.includes(type) ? type : "",
    borough: boroughs.some((value) => value === borough) ? borough : "",
    status: Object.hasOwn(statusGroupNames, status) ? status : "",
    era: Object.hasOwn(eraNames, era) ? era : "",
  };
}

export function readListFilters(params: Params): BuildingsIndexFilters {
  const read = (key: string) => readFilterParam(params, key, 120);
  const shared = readSharedFields(read, typeGroups);
  const filters: BuildingsIndexFilters = {
    q: read("q"),
    type: shared.type,
    district: read("district"),
    borough: shared.borough,
    status: shared.status,
    era: shared.era,
    style: read("style"),
    architect: read("architect"),
    designation: Object.hasOwn(designationNames, read("designation")) ? read("designation") : "",
    photo: read("photo") === "yes" || read("photo") === "no" ? read("photo") : "",
  };
  return filters;
}

export function readExploreFilters(params: Params, availableTypes: readonly string[]): SearchFilters {
  const read = (key: string) => readFilterParam(params, key, 160);
  const shared = readSharedFields(read, availableTypes);
  const designation = read("designation");
  const filters = {
    q: read("q"),
    borough: shared.borough,
    status: shared.status,
    era: shared.era,
    type: shared.type,
    designation: Object.hasOwn(designationNames, designation) ? designation : "",
    match: read("match") === "words" ? "words" : "",
  };
  return filters;
}

const STATUS_GROUP_KEYS = Object.keys(statusGroups) as (keyof typeof statusGroups)[];

function readArchParam(params: URLSearchParams) {
  const arch = params.get("arch")?.trim() ?? "";
  if (arch) return arch.slice(0, 120);
  const architectSlug = params.get("architect")?.trim() ?? "";
  if (architectSlug) return atlasKeyFromSlug(architectSlug).slice(0, 120);
  return "";
}

function readPhotoParams(params: URLSearchParams) {
  const value = params.get("photo");
  if (value === "1" || value === "yes") return { photo: true, photoNo: false };
  if (value === "0" || value === "no") return { photo: false, photoNo: true };
  return { photo: false, photoNo: false };
}

function readStatusParam(params: URLSearchParams): AtlasFilters["status"] {
  const value = params.get("status") ?? "";
  return STATUS_GROUP_KEYS.includes(value as keyof typeof statusGroups)
    ? (value as keyof typeof statusGroups)
    : "";
}

function readDesignationParam(params: URLSearchParams) {
  const value = params.get("designation") ?? "";
  if (value === "district" || value === "nrhp") return value;
  return "" as const;
}

export function parseAtlasFilters(params: URLSearchParams): AtlasFilters {
  const shared = readSharedFields((key) => params.get(key) ?? "", typeGroups);
  const style = params.get("style") ?? params.get("styleKey") ?? "";
  const photo = readPhotoParams(params);
  const rawDesignation = params.get("designation") ?? "";
  const landmark = params.get("lm") === "1" || rawDesignation === "landmark";
  return {
    type: shared.type,
    district: (params.get("district") ?? "").trim().slice(0, 120),
    borough: shared.borough,
    era: shared.era,
    style: style.trim().slice(0, 120),
    styleRec: (params.get("styleRec") ?? "").trim().slice(0, 120),
    styleSlug: (params.get("styleSlug") ?? "").trim().slice(0, 120),
    arch: readArchParam(params),
    landmark,
    photo: photo.photo,
    photoNo: photo.photoNo,
    q: (params.get("q") ?? "").trim().slice(0, 200),
    status: readStatusParam(params),
    designation: readDesignationParam(params),
  };
}

export function writeAtlasFilters(params: URLSearchParams, filters: AtlasFilters) {
  for (const key of [
    "type", "district", "borough", "era", "style", "styleRec", "styleSlug", "arch", "lm", "photo",
    "architect", "q", "status", "designation",
  ]) {
    params.delete(key);
  }
  if (filters.type) params.set("type", filters.type);
  if (filters.district) params.set("district", filters.district);
  if (filters.borough) params.set("borough", filters.borough);
  if (filters.era) params.set("era", filters.era);
  if (filters.style) params.set("style", filters.style);
  if (filters.styleRec) params.set("styleRec", filters.styleRec);
  if (filters.styleSlug) params.set("styleSlug", filters.styleSlug);
  if (filters.arch) params.set("arch", filters.arch);
  if (filters.landmark) params.set("lm", "1");
  if (filters.photo) params.set("photo", "1");
  if (filters.photoNo) params.set("photo", "0");
  if (filters.q) params.set("q", filters.q);
  if (filters.status) params.set("status", filters.status);
  if (filters.designation) params.set("designation", filters.designation);
}

// Preserve the original Browse-to-map parameter names and order.
export function writeBuildingsMapFilters(filters: BuildingsIndexFilters) {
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
  return encodeFilterQuery(params);
}
