import type { AtlasPoint } from "./atlas";
import { pointMatchesFilters, type AtlasFilters } from "./atlas-filters";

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

export function styleFacetOptions(points: AtlasPoint[], filters: AtlasFilters, names: Record<string, string>) {
  return namedOptions(counts(points, { ...filters, style: "", styleRec: "", styleSlug: "" }, p => p.styleKeys), names);
}

export function architectFacetOptions(points: AtlasPoint[], filters: AtlasFilters, names: Record<string, string>) {
  return namedOptions(counts(points, { ...filters, arch: "" }, p => p.architectKeys), names);
}
