import type { Map as MapLibreMap } from "maplibre-gl";
import { ATLAS_COLUMNS_SOURCE } from "./atlas-columns";
import { ATLAS_FOOTPRINT_SOURCE } from "./atlas-map-footprints";

export function syncAtlasFilterDimming(
  map: MapLibreMap,
  pointIds: string[],
  matchingIds: Set<string>,
  filtersActive: boolean,
) {
  for (const id of pointIds) {
    const dimmed = filtersActive && !matchingIds.has(id);
    try {
      if (map.getSource(ATLAS_COLUMNS_SOURCE)) {
        map.setFeatureState({ source: ATLAS_COLUMNS_SOURCE, id }, { dimmed });
      }
      if (map.getSource("catalog")) {
        map.setFeatureState({ source: "catalog", id }, { dimmed });
      }
      if (map.getSource(ATLAS_FOOTPRINT_SOURCE)) {
        map.setFeatureState({ source: ATLAS_FOOTPRINT_SOURCE, id }, { dimmed });
      }
    } catch {
      // Source or feature may not be mounted yet.
    }
  }
}