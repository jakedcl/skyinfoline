import type { AtlasPoint } from "./atlas";
import { boroughs, eraNames } from "./presentation";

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
};

export function atlasSlugFromKey(key: string) {
  return key.replace(/\s+/g, "-");
}

export function atlasKeyFromSlug(slug: string) {
  return slug.replace(/-/g, " ");
}

function readArchParam(params: URLSearchParams) {
  const arch = params.get("arch")?.trim() ?? "";
  if (arch) return arch.slice(0, 120);
  const architectSlug = params.get("architect")?.trim() ?? "";
  if (architectSlug) return atlasKeyFromSlug(architectSlug).slice(0, 120);
  return "";
}

function readPhotoParam(params: URLSearchParams) {
  const value = params.get("photo");
  return value === "1" || value === "yes";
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
      filters.photo,
  );
}

export function parseAtlasFilters(params: URLSearchParams): AtlasFilters {
  const borough = params.get("borough") ?? "";
  const era = params.get("era") ?? "";
  const style = params.get("style") ?? params.get("styleKey") ?? "";
  return {
    borough: boroughs.includes(borough as (typeof boroughs)[number]) ? borough : "",
    era: Object.hasOwn(eraNames, era) ? era : "",
    style: style.trim().slice(0, 120),
    styleRec: (params.get("styleRec") ?? "").trim().slice(0, 120),
    styleSlug: (params.get("styleSlug") ?? "").trim().slice(0, 120),
    arch: readArchParam(params),
    landmark: params.get("lm") === "1",
    photo: readPhotoParam(params),
  };
}

export function writeAtlasFilters(params: URLSearchParams, filters: AtlasFilters) {
  for (const key of ["borough", "era", "style", "styleRec", "styleSlug", "arch", "lm", "photo", "architect"]) {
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
}

export function pointMatchesFilters(point: AtlasPoint, filters: AtlasFilters) {
  if (filters.borough && point.borough !== filters.borough) return false;
  if (filters.era && point.era !== filters.era) return false;
  if (filters.styleRec && !point.recordedStyles.includes(filters.styleRec)) return false;
  if (filters.styleSlug && atlasSlugFromKey(point.primaryStyleKey ?? "") !== filters.styleSlug) return false;
  if (filters.style && !point.styleKeys.includes(filters.style)) return false;
  if (filters.arch && point.architectKey !== filters.arch) return false;
  if (filters.landmark && !point.landmark) return false;
  if (filters.photo && !point.hasPhoto) return false;
  return true;
}

export function filterLabel(filters: AtlasFilters, names: {
  style?: string;
  architect?: string;
}) {
  const parts: string[] = [];
  if (filters.borough) parts.push(filters.borough);
  if (filters.era && eraNames[filters.era]) parts.push(eraNames[filters.era]);
  if (filters.styleRec) parts.push(filters.styleRec);
  else if (filters.styleSlug && names.style) parts.push(names.style);
  else if (filters.style && names.style) parts.push(names.style);
  if (filters.arch && names.architect) parts.push(names.architect);
  if (filters.landmark) parts.push("Landmark");
  if (filters.photo) parts.push("Has photo");
  return parts.join(" · ");
}