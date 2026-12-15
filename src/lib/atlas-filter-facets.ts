import type { AtlasPoint } from "./atlas";
import type { AtlasFilters } from "./atlas-filters";
import { pointMatchesFilters } from "./atlas-filters";
import { boroughs, eraNames } from "./presentation";

export type FacetOption = { value: string; label: string; count: number };

function matchesExcept(
  point: AtlasPoint,
  filters: AtlasFilters,
  skip: keyof AtlasFilters,
) {
  const trial = { ...filters };
  if (skip === "landmark") trial.landmark = false;
  else if (skip === "photo") trial.photo = false;
  else if (skip === "photoNo") trial.photoNo = false;
  else if (skip === "style") {
    trial.style = "";
    trial.styleRec = "";
    trial.styleSlug = "";
  } else trial[skip] = "";
  return pointMatchesFilters(point, trial);
}

function countFacet(points: AtlasPoint[], filters: AtlasFilters, skip: keyof AtlasFilters, test: (point: AtlasPoint) => boolean) {
  let count = 0;
  for (const point of points) {
    if (!matchesExcept(point, filters, skip)) continue;
    if (test(point)) count++;
  }
  return count;
}

export function boroughFacetOptions(points: AtlasPoint[], filters: AtlasFilters): FacetOption[] {
  return boroughs.map((borough) => ({
    value: borough,
    label: borough,
    count: countFacet(points, filters, "borough", (point) => point.borough === borough),
  }));
}

export function eraFacetOptions(points: AtlasPoint[], filters: AtlasFilters): FacetOption[] {
  return Object.entries(eraNames).map(([value, label]) => ({
    value,
    label,
    count: countFacet(points, filters, "era", (point) => point.era === value),
  }));
}

export function styleFacetOptions(
  points: AtlasPoint[],
  filters: AtlasFilters,
  styleNames: Record<string, string>,
): FacetOption[] {
  const keys = new Set<string>();
  for (const point of points) for (const key of point.styleKeys) keys.add(key);
  return [...keys]
    .sort((a, b) => (styleNames[a] ?? a).localeCompare(styleNames[b] ?? b))
    .map((value) => ({
      value,
      label: styleNames[value] ?? value,
      count: countFacet(points, filters, "style", (point) => point.styleKeys.includes(value)),
    }));
}

export function architectFacetOptions(
  points: AtlasPoint[],
  filters: AtlasFilters,
  architectNames: Record<string, string>,
): FacetOption[] {
  const keys = new Set<string>();
  for (const point of points) if (point.architectKey) keys.add(point.architectKey);
  return [...keys]
    .sort((a, b) => (architectNames[a] ?? a).localeCompare(architectNames[b] ?? b))
    .map((value) => ({
      value,
      label: architectNames[value] ?? value,
      count: countFacet(points, filters, "arch", (point) => point.architectKey === value),
    }));
}

export function toggleFacetOptions(points: AtlasPoint[], filters: AtlasFilters) {
  return {
    landmark: countFacet(points, filters, "landmark", (point) => point.landmark),
    photo: countFacet(points, filters, "photo", (point) => point.hasPhoto),
    total: points.filter((point) => pointMatchesFilters(point, filters)).length,
  };
}