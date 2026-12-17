import type { Map as MapLibreMap } from "maplibre-gl";

export function syncAtlasFilterDimming(
  map: MapLibreMap,
  pointIds: string[],
  matchingIds: Set<string>,
  filtersActive: boolean,
) {
  for (const id of pointIds) {
    const dimmed = filtersActive && !matchingIds.has(id);
    try {
      if (map.getSource("catalog")) {
        map.setFeatureState({ source: "catalog", id }, { dimmed });
      }
    } catch {
      // Source or feature may not be mounted yet.
    }
  }
}