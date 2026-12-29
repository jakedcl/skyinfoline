import { atlasSlugFromKey } from "./atlas-slugs";
import { typeGroup } from "./building-types";
import type { AtlasPoint } from "./atlas";
import { matchSearchText, normalize } from "./search-text";
import type { AtlasFilters } from "./catalog-filter-url";

export { EMPTY_ATLAS_FILTERS, parseAtlasFilters, writeAtlasFilters, type AtlasFilters } from "./catalog-filter-url";

export function filtersActive(filters: AtlasFilters) {
  return Boolean(
    filters.borough || filters.type || filters.district ||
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

function pointMatchesQ(point: AtlasPoint, q: string) {
  if (!q) return true;
  const query = normalize(q);
  if (!query) return true;
  const text = point.searchParts.join(" ");
  return matchSearchText("substring-words", query, text);
}

export function pointMatchesFilters(point: AtlasPoint, filters: AtlasFilters) {
  if (!pointMatchesQ(point, filters.q)) return false;
  if (filters.type && typeGroup(point.type) !== filters.type) return false;
  if (filters.district && point.district !== filters.district) return false;
  if (filters.borough && point.borough !== filters.borough) return false;
  if (filters.era && point.era !== filters.era) return false;
  if (filters.status && point.statusGroup !== filters.status) return false;
  if (filters.styleRec && !point.recordedStyles.includes(filters.styleRec)) return false;
  if (filters.styleSlug && atlasSlugFromKey(point.primaryStyleKey ?? "") !== filters.styleSlug) return false;
  if (filters.style && !point.styleKeys.includes(filters.style)) return false;
  if (filters.arch && !point.architectKeys.includes(filters.arch)) return false;
  if (filters.landmark && !point.landmark) return false;
  if (filters.designation === "district" && !point.designationDistrict) return false;
  if (filters.designation === "nrhp" && !point.designationNrhp) return false;
  if (filters.photo && !point.hasPhoto) return false;
  if (filters.photoNo && point.hasPhoto) return false;
  return true;
}
