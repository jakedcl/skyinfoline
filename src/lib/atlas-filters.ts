import type { AtlasPoint } from "./atlas";
import { boroughs, eraNames, statusGroupNames, statusGroups } from "./presentation";
import { normalize } from "./search-text";

export type AtlasFilters = {
  borough: string;
  era: string;
  /** Facet style key (spaces), matches `point.styleKeys`. */
  style: string;
  /** Exact `architecture.styles` label (style reference pages). */
  styleRec: string;
  /** Hyphen slug of `primaryStyleKey` (buildings index). */
  styleSlug: string;
  arch: string;
  landmark: boolean;
  photo: boolean;
  photoNo: boolean;
  /** Buildings index text search (substring on name / aliases). */
  q: string;
  /** Buildings index status group key. */
  status: keyof typeof statusGroups | "";
  /** Historic district or NRHP (landmark uses `landmark`). */
  designation: "district" | "nrhp" | "";
};

export const EMPTY_ATLAS_FILTERS: AtlasFilters = {
  borough: "",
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

export function atlasSlugFromKey(key: string) {
  return key.replace(/\s+/g, "-");
}

export function atlasKeyFromSlug(slug: string) {
  return slug.replace(/-/g, " ");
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

export function filtersActive(filters: AtlasFilters) {
  return Boolean(
    filters.borough ||
      filters.era ||
      filters.style ||
      filters.styleRec ||
      filters.styleSlug ||
      filters.arch ||
      filters.landmark ||
      filters.photo ||
      filters.photoNo ||
      filters.q ||
      filters.status ||
      filters.designation,
  );
}

export function parseAtlasFilters(params: URLSearchParams): AtlasFilters {
  const borough = params.get("borough") ?? "";
  const era = params.get("era") ?? "";
  const style = params.get("style") ?? params.get("styleKey") ?? "";
  const photo = readPhotoParams(params);
  const rawDesignation = params.get("designation") ?? "";
  const landmark = params.get("lm") === "1" || rawDesignation === "landmark";
  return {
    borough: boroughs.includes(borough as (typeof boroughs)[number]) ? borough : "",
    era: Object.hasOwn(eraNames, era) ? era : "",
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
    "borough", "era", "style", "styleRec", "styleSlug", "arch", "lm", "photo",
    "architect", "q", "status", "designation",
  ]) {
    params.delete(key);
  }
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

function pointMatchesQ(point: AtlasPoint, q: string) {
  const query = normalize(q);
  if (!query) return true;
  return point.searchParts.some((part) => part.includes(query));
}

export function pointMatchesFilters(point: AtlasPoint, filters: AtlasFilters) {
  if (!pointMatchesQ(point, filters.q)) return false;
  if (filters.borough && point.borough !== filters.borough) return false;
  if (filters.era && point.era !== filters.era) return false;
  if (filters.status && point.statusGroup !== filters.status) return false;
  if (filters.styleRec && !point.recordedStyles.includes(filters.styleRec)) return false;
  if (filters.styleSlug && atlasSlugFromKey(point.primaryStyleKey ?? "") !== filters.styleSlug) return false;
  if (filters.style && !point.styleKeys.includes(filters.style)) return false;
  if (filters.arch && point.architectKey !== filters.arch) return false;
  if (filters.landmark && !point.landmark) return false;
  if (filters.designation === "district" && !point.designationDistrict) return false;
  if (filters.designation === "nrhp" && !point.designationNrhp) return false;
  if (filters.photo && !point.hasPhoto) return false;
  if (filters.photoNo && point.hasPhoto) return false;
  return true;
}

export function filterLabel(filters: AtlasFilters, names: {
  style?: string;
  architect?: string;
}) {
  const parts: string[] = [];
  if (filters.q) parts.push(`Search: ${filters.q}`);
  if (filters.borough) parts.push(filters.borough);
  if (filters.era && eraNames[filters.era]) parts.push(eraNames[filters.era]);
  if (filters.status && statusGroupNames[filters.status]) parts.push(statusGroupNames[filters.status]);
  if (filters.styleRec) parts.push(filters.styleRec);
  else if (filters.styleSlug && names.style) parts.push(names.style);
  else if (filters.style && names.style) parts.push(names.style);
  if (filters.arch && names.architect) parts.push(names.architect);
  if (filters.landmark) parts.push("Landmark");
  if (filters.designation === "district") parts.push("Historic district");
  if (filters.designation === "nrhp") parts.push("National Register");
  if (filters.photo) parts.push("Has photo");
  if (filters.photoNo) parts.push("No photo");
  return parts.join(" · ");
}