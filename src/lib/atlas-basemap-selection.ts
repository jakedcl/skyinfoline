import type { Map as MapLibreMap } from "maplibre-gl";
import type { Polygon, MultiPolygon, Position } from "geojson";
import type { AtlasPoint } from "./atlas";
import { CONTEXT_BUILDINGS_LAYER_ID } from "./map-basemap-3d";
import { NYC_BUILDINGS_SOURCE } from "./nyc-buildings-tiles";
import {
  attachNycBuildingMapHandlers,
  clearNycBuildingBidState,
  findBidForCatalogId,
  runWhenNycBuildingTilesReady,
  setNycBuildingBidState,
  type BuildingBid,
} from "./nyc-buildings-selection";
import {
  attachContextBuildingMapHandlers as attachLegacyContextBuildingMapHandlers,
  clearBasemapBuildingState,
  planBasemapSelection,
  runWhenOpenMapTilesReady,
  setBasemapBuildingState,
  sharedBasemapFootprint,
  type BasemapSelectionPlan,
  type TileFeatureId,
} from "./legacy-openmaptiles-basemap-selection";

export type { BasemapSelectionPlan, TileFeatureId, BuildingBid };

export function usesNycBuildingExtrusions(map: MapLibreMap): boolean {
  const layer = map.getLayer(CONTEXT_BUILDINGS_LAYER_ID);
  if (!layer || !("source" in layer)) return false;
  return layer.source === NYC_BUILDINGS_SOURCE;
}

export {
  planBasemapSelection,
  sharedBasemapFootprint,
  setBasemapBuildingState,
  clearBasemapBuildingState,
};

export function clearBuildingHighlightState(
  map: MapLibreMap,
  selected: (TileFeatureId | BuildingBid)[],
  hovered: (TileFeatureId | BuildingBid)[],
) {
  if (usesNycBuildingExtrusions(map)) {
    clearNycBuildingBidState(map, selected as BuildingBid[], "selected");
    clearNycBuildingBidState(map, hovered as BuildingBid[], "hovered");
    return;
  }
  clearBasemapBuildingState(map, selected as TileFeatureId[], "selected");
  clearBasemapBuildingState(map, hovered as TileFeatureId[], "hovered");
}

export function applyBuildingHighlightState(
  map: MapLibreMap,
  ids: (TileFeatureId | BuildingBid)[],
  key: "selected" | "hovered",
  value: boolean,
) {
  if (usesNycBuildingExtrusions(map)) {
    for (const bid of ids as BuildingBid[]) {
      setNycBuildingBidState(map, bid, key, value);
    }
    return;
  }
  setBasemapBuildingState(map, ids as TileFeatureId[], key, value);
}

export function resolveCatalogBuildingBid(
  map: MapLibreMap,
  catalogId: string,
  lngLat: Position,
): BuildingBid | null {
  return findBidForCatalogId(map, catalogId, [lngLat[0], lngLat[1]]);
}

export function attachContextBuildingMapHandlers(
  map: MapLibreMap,
  options: {
    getPoints: () => AtlasPoint[];
    onSelectCatalog: (id: string) => void;
    onHighlightBidOnly?: (bid: BuildingBid) => void;
    onHoverCatalog: (id: string | null) => void;
    isNarrow: () => boolean;
  },
): () => void {
  if (usesNycBuildingExtrusions(map)) {
    return attachNycBuildingMapHandlers(map, {
      onSelectCatalog: options.onSelectCatalog,
      onHighlightBidOnly: (bid) => {
        if (options.onHighlightBidOnly) options.onHighlightBidOnly(bid);
      },
      onHoverCatalog: options.onHoverCatalog,
      isNarrow: options.isNarrow,
    });
  }
  return attachLegacyContextBuildingMapHandlers(map, {
    getPoints: options.getPoints,
    onSelectCatalog: options.onSelectCatalog,
    onHoverCatalog: options.onHoverCatalog,
    isNarrow: options.isNarrow,
  });
}

export function runWhenBuildingTilesReady(
  map: MapLibreMap,
  generation: number,
  getGeneration: () => number,
  run: () => void,
) {
  if (usesNycBuildingExtrusions(map)) {
    return runWhenNycBuildingTilesReady(map, generation, getGeneration, run);
  }
  return runWhenOpenMapTilesReady(map, generation, getGeneration, run);
}

export function catalogOutlineForSelection(
  _outline: Polygon | MultiPolygon | null,
): Polygon | MultiPolygon | null {
  return _outline;
}