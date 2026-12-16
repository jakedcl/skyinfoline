import type { Map as MapLibreMap } from "maplibre-gl";
import { ATLAS_COLUMNS_SOURCE } from "./atlas-columns";
import { ATLAS_FOOTPRINT_SOURCE } from "./atlas-map-footprints";

function setDimmedForId(map: MapLibreMap, id: string, dimmed: boolean) {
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

export function syncAtlasFilterDimming(
  map: MapLibreMap,
  pointIds: string[],
  matchingIds: Set<string>,
  filtersActive: boolean,
) {
  for (const id of pointIds) {
    const dimmed = filtersActive && !matchingIds.has(id);
    setDimmedForId(map, id, dimmed);
  }
}

/** Dim only the listed ids (e.g. footprints that just entered the viewport while a filter is on). */
export function syncAtlasFilterDimmingForIds(
  map: MapLibreMap,
  pointIds: string[],
  matchingIds: Set<string>,
) {
  for (const id of pointIds) {
    setDimmedForId(map, id, !matchingIds.has(id));
  }
}