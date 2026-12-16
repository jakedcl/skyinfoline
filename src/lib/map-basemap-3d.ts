import type { ExpressionSpecification, Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import { PIN_SELECTED_COLOR } from "@/lib/map-pins";

export const BASEMAP_BUILDING_LAYER_ID = "building";
export const CONTEXT_BUILDINGS_LAYER_ID = "context-buildings";

export const EXPLORE_3D_PITCH = 55;
export const EXPLORE_3D_STORAGE_KEY = "skyinfoline-explore-map-3d";

export const CONTEXT_BUILDING_SELECTED_COLOR = "#f59e0b";
export const CONTEXT_BUILDING_HOVERED_COLOR = "#94a3b8";

const baseExtrusionColor: ExpressionSpecification = [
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

export function contextBuildingsColorExpression(): ExpressionSpecification {
  return [
    "case",
    ["boolean", ["feature-state", "selected"], false],
    CONTEXT_BUILDING_SELECTED_COLOR,
    ["boolean", ["feature-state", "hovered"], false],
    CONTEXT_BUILDING_HOVERED_COLOR,
    baseExtrusionColor,
  ];
}

export function extrusionColorExpression(highlightOsmId: number | string | null): ExpressionSpecification {
  if (highlightOsmId === null) return baseExtrusionColor;
  return [
    "case",
    [
      "any",
      ["==", ["get", "osm_id"], highlightOsmId],
      ["==", ["to-string", ["get", "osm_id"]], String(highlightOsmId)],
    ],
    PIN_SELECTED_COLOR,
    baseExtrusionColor,
  ];
}

/** Positron building footprints → soft neutral fill-extrusion (OpenMapTiles schema). */
export function withExploreBasemapBuildings(style: StyleSpecification): StyleSpecification {
  if (style.layers.some((layer) => layer.id === CONTEXT_BUILDINGS_LAYER_ID)) {
    return { ...style, light: style.light ?? exploreMapLight };
  }

  const layers = [...style.layers];
  const firstLabel = layers.findIndex((layer) => layer.type === "symbol");
  const insertAt = firstLabel < 0 ? layers.length : firstLabel;

  const contextLayer = {
    id: CONTEXT_BUILDINGS_LAYER_ID,
    type: "fill-extrusion" as const,
    source: "openmaptiles",
    "source-layer": "building",
    minzoom: 13,
    filter: hide3dFilter,
    paint: {
      "fill-extrusion-color": contextBuildingsColorExpression(),
      "fill-extrusion-height": ["coalesce", ["get", "render_height"], 8] as ExpressionSpecification,
      "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0] as ExpressionSpecification,
      "fill-extrusion-opacity": 0,
      "fill-extrusion-vertical-gradient": true,
    },
  };

  const next = [...layers];
  next.splice(insertAt, 0, contextLayer);

  return {
    ...style,
    light: style.light ?? exploreMapLight,
    layers: next,
  };
}

const exploreMapLight: NonNullable<StyleSpecification["light"]> = {
  anchor: "viewport",
  color: "#fff9f2",
  intensity: 0.38,
  position: [1.15, 205, 32],
};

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

export function syncExplore3dLayers(map: MapLibreMap, enabled: boolean, highlightOsmId: number | string | null) {
  if (!map.getLayer(CONTEXT_BUILDINGS_LAYER_ID)) return;

  const extrusionOpacity: ExpressionSpecification = enabled
    ? extrusionOpacityRamp
    : ["literal", 0];

  map.setPaintProperty(CONTEXT_BUILDINGS_LAYER_ID, "fill-extrusion-opacity", extrusionOpacity);
  map.setPaintProperty(
    CONTEXT_BUILDINGS_LAYER_ID,
    "fill-extrusion-color",
    highlightOsmId !== null ? extrusionColorExpression(highlightOsmId) : contextBuildingsColorExpression(),
  );

  if (map.getLayer(BASEMAP_BUILDING_LAYER_ID)) {
    map.setPaintProperty(
      BASEMAP_BUILDING_LAYER_ID,
      "fill-opacity",
      enabled ? 0 : 1,
    );
  }
}

export function setExplore3dHighlight(map: MapLibreMap, highlightOsmId: number | string | null) {
  if (!map.getLayer(CONTEXT_BUILDINGS_LAYER_ID)) return;
  map.setPaintProperty(
    CONTEXT_BUILDINGS_LAYER_ID,
    "fill-extrusion-color",
    highlightOsmId !== null ? extrusionColorExpression(highlightOsmId) : contextBuildingsColorExpression(),
  );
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
      duration: animate ? 700 : 0,
      essential: true,
    });
    return;
  }
  map.dragRotate.disable();
  map.touchZoomRotate.disableRotation();
  map.touchPitch.disable();
  move({
    pitch: 0,
    bearing: 0,
    duration: animate ? 600 : 0,
    essential: true,
  });
}