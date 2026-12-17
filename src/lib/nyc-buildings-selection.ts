import type {
  Map as MapLibreMap,
  MapGeoJSONFeature,
  MapMouseEvent,
  MapSourceDataEvent,
} from "maplibre-gl";
import { CONTEXT_BUILDINGS_LAYER_ID } from "./map-basemap-3d";
import {
  NYC_BUILDINGS_SOURCE,
  NYC_BUILDINGS_SOURCE_LAYER,
} from "./nyc-buildings-tiles";

export type BuildingBid = string;

const PIN_CLICK_LAYERS = ["pin-dot", "pin-halo", "pin-ring"] as const;

export function bidFromBuildingFeature(feature: {
  id?: string | number;
  properties?: Record<string, unknown>;
}): BuildingBid | null {
  const fromProps = feature.properties?.bid;
  if (typeof fromProps === "string" && fromProps.length > 0) return fromProps;
  const { id } = feature;
  if (typeof id === "string" && id.length > 0) return id;
  if (typeof id === "number" && Number.isFinite(id)) return String(id);
  return null;
}

export function catalogIdFromBuildingProperties(
  properties: Record<string, unknown> | null | undefined,
): string | null {
  const cid = properties?.cid;
  return typeof cid === "string" && cid.length > 0 ? cid : null;
}

function mapClickHitsCatalogPin(map: MapLibreMap, point: MapMouseEvent["point"]) {
  const layers = PIN_CLICK_LAYERS.filter((id) => map.getLayer(id));
  if (!layers.length) return false;
  return map.queryRenderedFeatures(point, { layers: [...layers] }).length > 0;
}

function buildingFeaturesAtPoint(map: MapLibreMap, lngLat: [number, number]) {
  if (!map.getLayer(CONTEXT_BUILDINGS_LAYER_ID)) return [];
  const point = map.project(lngLat);
  const radius = 12;
  return map.queryRenderedFeatures(
    [
      [point.x - radius, point.y - radius],
      [point.x + radius, point.y + radius],
    ],
    { layers: [CONTEXT_BUILDINGS_LAYER_ID] },
  );
}

export function findBidForCatalogId(
  map: MapLibreMap,
  catalogId: string,
  lngLat: [number, number],
): BuildingBid | null {
  if (map.getSource(NYC_BUILDINGS_SOURCE)) {
    try {
      const matches = map.querySourceFeatures(NYC_BUILDINGS_SOURCE, {
        sourceLayer: NYC_BUILDINGS_SOURCE_LAYER,
        filter: ["==", ["get", "cid"], catalogId],
      });
      const bid = matches[0] ? bidFromBuildingFeature(matches[0]) : null;
      if (bid) return bid;
    } catch {
      // Tiles may not be loaded yet.
    }
  }

  for (const feature of buildingFeaturesAtPoint(map, lngLat)) {
    if (catalogIdFromBuildingProperties(feature.properties) === catalogId) {
      const bid = bidFromBuildingFeature(feature);
      if (bid) return bid;
    }
  }
  return null;
}

export function findBidAtCatalogPoint(
  map: MapLibreMap,
  lngLat: [number, number],
): BuildingBid | null {
  const hits = buildingFeaturesAtPoint(map, lngLat);
  return hits[0] ? bidFromBuildingFeature(hits[0]) : null;
}

export function setNycBuildingBidState(
  map: MapLibreMap,
  bid: BuildingBid | null,
  key: "selected" | "hovered",
  value: boolean,
) {
  if (!bid || !map.getSource(NYC_BUILDINGS_SOURCE)) return;
  try {
    map.setFeatureState(
      {
        source: NYC_BUILDINGS_SOURCE,
        sourceLayer: NYC_BUILDINGS_SOURCE_LAYER,
        id: bid,
      },
      { [key]: value },
    );
  } catch {
    // Feature may not be loaded yet.
  }
}

export function clearNycBuildingBidState(
  map: MapLibreMap,
  bids: BuildingBid[],
  key: "selected" | "hovered",
) {
  for (const bid of bids) {
    setNycBuildingBidState(map, bid, key, false);
  }
}

export function attachNycBuildingMapHandlers(
  map: MapLibreMap,
  options: {
    onSelectCatalog: (id: string) => void;
    onHighlightBidOnly: (bid: BuildingBid) => void;
    onHoverCatalog: (id: string | null) => void;
    isNarrow: () => boolean;
  },
): () => void {
  const resolveClick = (event: MapMouseEvent) => {
    const feature = map.queryRenderedFeatures(event.point, {
      layers: [CONTEXT_BUILDINGS_LAYER_ID],
    })[0];
    if (!feature) return;
    const catalogId = catalogIdFromBuildingProperties(feature.properties);
    if (catalogId) {
      options.onSelectCatalog(catalogId);
      return;
    }
    const bid = bidFromBuildingFeature(feature);
    if (bid) options.onHighlightBidOnly(bid);
  };

  const onClick = (event: MapMouseEvent & { features?: MapGeoJSONFeature[] }) => {
    if (mapClickHitsCatalogPin(map, event.point)) return;
    if (!map.getLayer(CONTEXT_BUILDINGS_LAYER_ID)) return;
    resolveClick(event);
  };

  const onMove = (event: MapMouseEvent & { features?: MapGeoJSONFeature[] }) => {
    if (options.isNarrow()) return;
    if (mapClickHitsCatalogPin(map, event.point)) {
      map.getCanvas().style.cursor = "pointer";
      return;
    }
    const feature = map.queryRenderedFeatures(event.point, {
      layers: [CONTEXT_BUILDINGS_LAYER_ID],
    })[0];
    if (!feature) {
      map.getCanvas().style.cursor = "";
      options.onHoverCatalog(null);
      return;
    }
    const catalogId = catalogIdFromBuildingProperties(feature.properties);
    map.getCanvas().style.cursor = catalogId ? "pointer" : "";
    options.onHoverCatalog(catalogId);
  };

  const onLeave = () => {
    map.getCanvas().style.cursor = "";
    options.onHoverCatalog(null);
  };

  map.on("click", onClick);
  map.on("mousemove", CONTEXT_BUILDINGS_LAYER_ID, onMove);
  map.on("mouseleave", CONTEXT_BUILDINGS_LAYER_ID, onLeave);

  return () => {
    map.off("click", onClick);
    map.off("mousemove", CONTEXT_BUILDINGS_LAYER_ID, onMove);
    map.off("mouseleave", CONTEXT_BUILDINGS_LAYER_ID, onLeave);
  };
}

export function runWhenNycBuildingTilesReady(
  map: MapLibreMap,
  generation: number,
  getGeneration: () => number,
  run: () => void,
) {
  const attempt = () => {
    if (generation !== getGeneration()) return;
    if (!map.getSource(NYC_BUILDINGS_SOURCE)) return;
    if (!map.isSourceLoaded(NYC_BUILDINGS_SOURCE)) return;
    if (generation !== getGeneration()) return;
    run();
  };

  if (map.isSourceLoaded(NYC_BUILDINGS_SOURCE)) {
    // Already queried this tile set. Retry on the next camera change, never every frame.
    return () => {};
  }

  const onSourceData = (event: MapSourceDataEvent) => {
    if (event.sourceId !== NYC_BUILDINGS_SOURCE || !event.isSourceLoaded) return;
    attempt();
  };
  const onMoveEnd = () => attempt();

  map.on("sourcedata", onSourceData);
  map.once("moveend", onMoveEnd);

  return () => {
    map.off("sourcedata", onSourceData);
    map.off("moveend", onMoveEnd);
  };
}