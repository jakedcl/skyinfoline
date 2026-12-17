import type { AtlasPoint } from "./atlas";
import { pointMatchesFilters, type AtlasFilters } from "./atlas-filters";
import { boroughs, eraNames } from "./presentation";

export type FacetOption = { value: string; label: string; count: number };

// One pass per facet, independent of the number of choices. Ignore the
// facet's own selection so switching values never requires clearing first.
function counts(points: AtlasPoint[], filters: AtlasFilters, keys: (point: AtlasPoint) => string[]) {
  const totals = new Map<string, number>();
  for (const point of points) {
    const values = keys(point);
    if (!values.length) continue;
    const increment = pointMatchesFilters(point, filters) ? 1 : 0;
    for (const value of values) totals.set(value, (totals.get(value) ?? 0) + increment);
  }
  return totals;
}

function namedOptions(totals: Map<string, number>, names: Record<string, string>) {
  return Array.from(totals, ([value, count]) => ({ value, count, label: names[value] ?? value }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function boroughFacetOptions(points: AtlasPoint[], filters: AtlasFilters) {
  const totals = counts(points, { ...filters, borough: "" }, p => p.borough ? [p.borough] : []);
  return boroughs.map(value => ({ value, label: value, count: totals.get(value) ?? 0 }));
}

export function eraFacetOptions(points: AtlasPoint[], filters: AtlasFilters) {
  const totals = counts(points, { ...filters, era: "" }, p => p.era ? [p.era] : []);
  return Object.entries(eraNames).map(([value, label]) => ({ value, label, count: totals.get(value) ?? 0 }));
}

export function styleFacetOptions(points: AtlasPoint[], filters: AtlasFilters, names: Record<string, string>) {
  return namedOptions(counts(points, { ...filters, style: "", styleRec: "", styleSlug: "" }, p => p.styleKeys), names);
}

export function architectFacetOptions(points: AtlasPoint[], filters: AtlasFilters, names: Record<string, string>) {
  return namedOptions(counts(points, { ...filters, arch: "" }, p => p.architectKeys), names);
}

export function toggleFacetOptions(points: AtlasPoint[], filters: AtlasFilters) {
  const withoutLandmark = { ...filters, landmark: false };
  const withoutPhoto = { ...filters, photo: false, photoNo: false };
  let landmark = 0, photo = 0, total = 0;
  for (const point of points) {
    if (point.landmark && pointMatchesFilters(point, withoutLandmark)) landmark++;
    if (point.hasPhoto && pointMatchesFilters(point, withoutPhoto)) photo++;
    if (pointMatchesFilters(point, filters)) total++;
  }
  return { landmark, photo, total };
}
