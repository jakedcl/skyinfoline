import type { ExpressionSpecification, Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import { PIN_SELECTED_COLOR } from "@/lib/map-pins";
import {
  contextBuildingsColorForLighting,
  defaultLightForStyle,
  defaultSkyForStyle,
  extrusionColorForLighting,
  type MapLightingMode,
} from "@/lib/map-atmosphere";
import {
  NYC_BUILDINGS_SOURCE,
  NYC_BUILDINGS_SOURCE_LAYER,
  nycBuildingsVectorSourceSpec,
} from "@/lib/nyc-buildings-tiles";

export const BASEMAP_BUILDING_LAYER_ID = "building";
export const CONTEXT_BUILDINGS_LAYER_ID = "context-buildings";

export const EXPLORE_3D_PITCH = 55;
export const EXPLORE_3D_STORAGE_KEY = "skyinfoline-explore-map-3d";

export const CONTEXT_BUILDING_SELECTED_COLOR = "#f59e0b";
export const CONTEXT_BUILDING_HOVERED_COLOR = "#94a3b8";

const extrusionOpacityRamp: ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["zoom"],
  13.4,
  0,
  14,
  0.55,
  15,
  0.88,
];

const hide3dFilter: ExpressionSpecification = ["!=", ["get", "hide_3d"], true];

export function contextBuildingsColorExpression(
  lightingMode: MapLightingMode = "day",
): ExpressionSpecification {
  return contextBuildingsColorForLighting(lightingMode);
}

export function extrusionColorExpression(
  highlightOsmId: number | string | null,
  lightingMode: MapLightingMode = "day",
): ExpressionSpecification {
  if (highlightOsmId === null) return contextBuildingsColorForLighting(lightingMode);
  return extrusionColorForLighting(highlightOsmId, lightingMode);
}

const openFreeMapFallbackColor: ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["coalesce", ["get", "render_height"], 12],
  0,
  "#ebece8",
  40,
  "#e3e5e0",
  120,
  "#d8dcd4",
  280,
  "#cdd2c8",
];

function fallbackExtrusionColorExpression(highlightOsmId: number | string | null): ExpressionSpecification {
  if (highlightOsmId === null) return openFreeMapFallbackColor;
  return [
    "case",
    [
      "any",
      ["==", ["get", "osm_id"], highlightOsmId],
      ["==", ["to-string", ["get", "osm_id"]], String(highlightOsmId)],
    ],
    PIN_SELECTED_COLOR,
    openFreeMapFallbackColor,
  ];
}

function contextBuildingLayerSpec(
  source: "openmaptiles" | typeof NYC_BUILDINGS_SOURCE,
): {
  id: string;
  type: "fill-extrusion";
  source: string;
  "source-layer": string;
  minzoom: number;
  filter?: ExpressionSpecification;
  paint: Record<string, unknown>;
} {
  const nyc = source === NYC_BUILDINGS_SOURCE;
  return {
    id: CONTEXT_BUILDINGS_LAYER_ID,
    type: "fill-extrusion",
    source,
    "source-layer": nyc ? NYC_BUILDINGS_SOURCE_LAYER : "building",
    minzoom: 13,
    // No layer maxzoom: default camera zoom (15.08) must still show z15 source tiles (overzoom).
    ...(nyc ? {} : { filter: hide3dFilter }),
    paint: {
      "fill-extrusion-color": contextBuildingsColorExpression(),
      "fill-extrusion-height": nyc
        ? (["coalesce", ["get", "h"], 8] as ExpressionSpecification)
        : (["coalesce", ["get", "render_height"], 8] as ExpressionSpecification),
      "fill-extrusion-base": nyc
        ? (["coalesce", ["get", "mh"], 0] as ExpressionSpecification)
        : (["coalesce", ["get", "render_min_height"], 0] as ExpressionSpecification),
      "fill-extrusion-opacity": 0,
      "fill-extrusion-vertical-gradient": true,
    },
  };
}

/** Positron basemap + SkyInfoLine NYC 3D buildings (or OpenFreeMap fallback). */
export function withExploreBasemapBuildings(
  style: StyleSpecification,
  options?: { nycBuildings?: boolean },
): StyleSpecification {
  if (style.layers.some((layer) => layer.id === CONTEXT_BUILDINGS_LAYER_ID)) {
    return {
      ...style,
      light: style.light ?? defaultLightForStyle(),
      sky: style.sky ?? defaultSkyForStyle(),
    };
  }

  const useNyc = options?.nycBuildings === true;
  const layers = [...style.layers];
  const firstLabel = layers.findIndex((layer) => layer.type === "symbol");
  const insertAt = firstLabel < 0 ? layers.length : firstLabel;

  const contextLayer = contextBuildingLayerSpec(
    useNyc ? NYC_BUILDINGS_SOURCE : "openmaptiles",
  );

  const next = [...layers];
  next.splice(insertAt, 0, contextLayer);

  const sources = { ...style.sources };
  if (useNyc) {
    sources[NYC_BUILDINGS_SOURCE] = nycBuildingsVectorSourceSpec();
  }

  return {
    ...style,
    light: style.light ?? defaultLightForStyle(),
    sky: style.sky ?? defaultSkyForStyle(),
    sources,
    layers: next,
  };
}

/** Swap 3D extrusions back to OpenFreeMap after NYC PMTiles fails at runtime. */
export function replaceContextBuildingsWithOpenFreeMap(map: MapLibreMap) {
  if (!map.getLayer(CONTEXT_BUILDINGS_LAYER_ID)) return;
  const layers = map.getStyle().layers ?? [];
  const index = layers.findIndex((layer) => layer.id === CONTEXT_BUILDINGS_LAYER_ID);
  if (index < 0) return;
  const beforeId = layers[index + 1]?.id;
  map.removeLayer(CONTEXT_BUILDINGS_LAYER_ID);
  if (map.getSource(NYC_BUILDINGS_SOURCE)) {
    map.removeSource(NYC_BUILDINGS_SOURCE);
  }
  map.addLayer(contextBuildingLayerSpec("openmaptiles") as import("maplibre-gl").LayerSpecification, beforeId);
}

export function readExplore3dEnabled(): boolean {
  try {
    return sessionStorage.getItem(EXPLORE_3D_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function storeExplore3dEnabled(enabled: boolean) {
  try {
    sessionStorage.setItem(EXPLORE_3D_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Private browsing can block session storage.
  }
}

export function syncExplore3dLayers(
  map: MapLibreMap,
  enabled: boolean,
  highlightOsmId: number | string | null,
  lightingMode: MapLightingMode = "day",
  useNycTiles = true,
) {
  if (!map.getLayer(CONTEXT_BUILDINGS_LAYER_ID)) return;

  const extrusionOpacity: ExpressionSpecification = enabled
    ? extrusionOpacityRamp
    : ["literal", 0];

  map.setPaintProperty(CONTEXT_BUILDINGS_LAYER_ID, "fill-extrusion-opacity", extrusionOpacity);
  const colorExpr = useNycTiles
    ? highlightOsmId !== null
      ? extrusionColorExpression(highlightOsmId, lightingMode)
      : contextBuildingsColorExpression(lightingMode)
    : fallbackExtrusionColorExpression(highlightOsmId);
  map.setPaintProperty(CONTEXT_BUILDINGS_LAYER_ID, "fill-extrusion-color", colorExpr);

  if (map.getLayer(BASEMAP_BUILDING_LAYER_ID)) {
    map.setPaintProperty(
      BASEMAP_BUILDING_LAYER_ID,
      "fill-opacity",
      enabled ? 0 : 1,
    );
  }
}

export function setExplore3dHighlight(
  map: MapLibreMap,
  highlightOsmId: number | string | null,
  lightingMode: MapLightingMode = "day",
  useNycTiles = true,
) {
  if (!map.getLayer(CONTEXT_BUILDINGS_LAYER_ID)) return;
  const colorExpr = useNycTiles
    ? highlightOsmId !== null
      ? extrusionColorExpression(highlightOsmId, lightingMode)
      : contextBuildingsColorExpression(lightingMode)
    : fallbackExtrusionColorExpression(highlightOsmId);
  map.setPaintProperty(CONTEXT_BUILDINGS_LAYER_ID, "fill-extrusion-color", colorExpr);
}

/** Nearest extruded building under a catalog point (OSM id), when available. */
export function osmBuildingIdAt(
  map: MapLibreMap,
  lngLat: [number, number],
): number | string | null {
  if (!map.getLayer(CONTEXT_BUILDINGS_LAYER_ID)) return null;
  const point = map.project(lngLat);
  const radius = 12;
  const features = map.queryRenderedFeatures(
    [
      [point.x - radius, point.y - radius],
      [point.x + radius, point.y + radius],
    ],
    { layers: [CONTEXT_BUILDINGS_LAYER_ID] },
  );
  const top = features[0];
  if (!top) return null;
  const raw = top.properties?.osm_id ?? top.id;
  if (raw === undefined || raw === null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.length > 0) return raw;
  return null;
}

export function applyExplore3dCamera(map: MapLibreMap, enabled: boolean, animate: boolean) {
  const move = animate ? map.easeTo.bind(map) : map.jumpTo.bind(map);
  if (enabled) {
    map.dragRotate.enable();
    map.touchZoomRotate.enableRotation();
    map.touchPitch.enable();
    move({
      pitch: EXPLORE_3D_PITCH,
      duration: animate ? 350 : 0,
      essential: false,
    });
    return;
  }
  map.dragRotate.disable();
  map.touchZoomRotate.disableRotation();
  map.touchPitch.disable();
  move({
    pitch: 0,
    bearing: 0,
    duration: animate ? 350 : 0,
    essential: false,
  });
}