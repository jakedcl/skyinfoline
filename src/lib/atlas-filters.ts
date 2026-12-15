import type { AtlasPoint } from "./atlas";
import { boroughs, eraNames } from "./presentation";

export type AtlasFilters = {
  borough: string;
  era: string;
  style: string;
  arch: string;
  landmark: boolean;
  photo: boolean;
};

export const EMPTY_ATLAS_FILTERS: AtlasFilters = {
  borough: "",
  era: "",
  style: "",
  arch: "",
  landmark: false,
  photo: false,
};

export function filtersActive(filters: AtlasFilters) {
  return Boolean(
    filters.borough ||
      filters.era ||
      filters.style ||
      filters.arch ||
      filters.landmark ||
      filters.photo,
  );
}

export function parseAtlasFilters(params: URLSearchParams): AtlasFilters {
  const borough = params.get("borough") ?? "";
  const era = params.get("era") ?? "";
  const style = params.get("style") ?? params.get("styleKey") ?? "";
  const arch = params.get("arch") ?? "";
  return {
    borough: boroughs.includes(borough as (typeof boroughs)[number]) ? borough : "",
    era: Object.hasOwn(eraNames, era) ? era : "",
    style: style.trim().slice(0, 120),
    arch: arch.trim().slice(0, 120),
    landmark: params.get("lm") === "1",
    photo: params.get("photo") === "1",
  };
}

export function writeAtlasFilters(params: URLSearchParams, filters: AtlasFilters) {
  for (const key of ["borough", "era", "style", "arch", "lm", "photo"]) params.delete(key);
  if (filters.borough) params.set("borough", filters.borough);
  if (filters.era) params.set("era", filters.era);
  if (filters.style) params.set("style", filters.style);
  if (filters.arch) params.set("arch", filters.arch);
  if (filters.landmark) params.set("lm", "1");
  if (filters.photo) params.set("photo", "1");
}

export function pointMatchesFilters(point: AtlasPoint, filters: AtlasFilters) {
  if (filters.borough && point.borough !== filters.borough) return false;
  if (filters.era && point.era !== filters.era) return false;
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
  if (filters.style && names.style) parts.push(names.style);
  if (filters.arch && names.architect) parts.push(names.architect);
  if (filters.landmark) parts.push("Landmark");
  if (filters.photo) parts.push("Has photo");
  return parts.join(" · ");
}