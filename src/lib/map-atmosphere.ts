import type {
  ExpressionSpecification,
  LightSpecification,
  Map as MapLibreMap,
  SkySpecification,
} from "maplibre-gl";

const CONTEXT_BUILDINGS_LAYER_ID = "context-buildings";
const CONTEXT_BUILDING_SELECTED_COLOR = "#f59e0b";
const CONTEXT_BUILDING_HOVERED_COLOR = "#94a3b8";

export const MAP_LIGHTING_STORAGE_KEY = "skyinfoline-map-lighting";
export const MAP_BASEMAP_SURFACE_STORAGE_KEY = "skyinfoline-map-basemap-surface";

export type MapLightingMode = "day" | "golden-hour" | "blue-hour";
export type MapBasemapSurface = "map" | "satellite";

export const SATELLITE_SOURCE_ID = "skyinfoline-satellite";
export const SATELLITE_LAYER_ID = "skyinfoline-satellite-raster";

/** Esri World Imagery — no API key; attribution required on the map. */
export const ESRI_WORLD_IMAGERY_ATTRIBUTION =
  "Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community";

const SATELLITE_TILES =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

type AtmospherePreset = {
  sky: SkySpecification;
  light: LightSpecification;
  basemapPaint: Partial<Record<string, Record<string, unknown>>>;
};

const DAY_BASEMAP_PAINT: AtmospherePreset["basemapPaint"] = {
  background: { "background-color": "#f8f4f0" },
  water: { "fill-color": "#cfe8f4" },
  park: { "fill-color": "#d8e8c8" },
};

const BLUE_HOUR_BASEMAP_PAINT: AtmospherePreset["basemapPaint"] = {
  background: { "background-color": "#2a3344" },
  water: { "fill-color": "#1a2538" },
  park: { "fill-color": "#2d3a34" },
  landuse_residential: { "fill-color": "#32394a", "fill-opacity": 0.72 },
  landcover_wood: { "fill-color": "#2f4038", "fill-opacity": 0.65 },
};

export const MAP_LIGHTING_PRESETS: Record<MapLightingMode, AtmospherePreset> = {
  day: {
    sky: {
      "sky-color": "#9ec8ef",
      "sky-horizon-blend": 0.55,
      "horizon-color": "#e8eef5",
      "horizon-fog-blend": 0.62,
      "fog-color": "#e4eaf0",
      "fog-ground-blend": 0.88,
      "atmosphere-blend": 0.05,
    },
    light: {
      anchor: "viewport",
      color: "#fff9f2",
      intensity: 0.38,
      position: [1.15, 205, 32],
    },
    basemapPaint: DAY_BASEMAP_PAINT,
  },
  "golden-hour": {
    sky: {
      "sky-color": "#6ea6e0",
      "sky-horizon-blend": 0.42,
      "horizon-color": "#f6c98f",
      "horizon-fog-blend": 0.58,
      "fog-color": "#f2d4a8",
      "fog-ground-blend": 0.82,
      "atmosphere-blend": 0.12,
    },
    light: {
      anchor: "viewport",
      color: "#ffe8c4",
      intensity: 0.52,
      position: [1.35, 255, 22],
    },
    basemapPaint: {
      ...DAY_BASEMAP_PAINT,
      water: { "fill-color": "#b8d4ea" },
      park: { "fill-color": "#d0ddb8" },
    },
  },
  "blue-hour": {
    sky: {
      "sky-color": "#1c2d52",
      "sky-horizon-blend": 0.38,
      "horizon-color": "#4a608a",
      "horizon-fog-blend": 0.72,
      "fog-color": "#5a7098",
      "fog-ground-blend": 0.75,
      "atmosphere-blend": 0.08,
    },
    light: {
      anchor: "viewport",
      color: "#c8d8f0",
      intensity: 0.22,
      position: [1.05, 195, 42],
    },
    basemapPaint: BLUE_HOUR_BASEMAP_PAINT,
  },
};

const POSITRON_DAY_LAYER_PAINT: AtmospherePreset["basemapPaint"] = {
  ...DAY_BASEMAP_PAINT,
  landuse_residential: { "fill-color": "#f0f0e8", "fill-opacity": 0.6 },
  landcover_wood: { "fill-color": "#d8e8c8", "fill-opacity": 0.65 },
};

function materialStops(mode: MapLightingMode): [number, string, number, string, number, string, number, string] {
  if (mode === "blue-hour") {
    return [0, "#8e97a5", 45, "#828c9a", 130, "#727e8e", 300, "#646f7e"];
  }
  if (mode === "golden-hour") {
    return [0, "#ebe0d0", 45, "#e2d5c4", 130, "#d4cec4", 300, "#bcc4c8"];
  }
  return [0, "#ebece8", 45, "#e3e0d8", 130, "#d4dadf", 300, "#c4ccd4"];
}

function materialBaseExpression(mode: MapLightingMode): ExpressionSpecification {
  const [h0, c0, h1, c1, h2, c2, h3, c3] = materialStops(mode);
  const osmJitter = [
    "*",
    ["%", ["to-number", ["coalesce", ["get", "osm_id"], 1]], 9],
    mode === "blue-hour" ? -1.2 : 0.8,
  ] as ExpressionSpecification;

  return [
    "interpolate",
    ["linear"],
    ["+", ["coalesce", ["get", "h"], 12], osmJitter],
    h0,
    c0,
    h1,
    c1,
    h2,
    c2,
    h3,
    c3,
  ];
}

export function contextBuildingsColorForLighting(
  mode: MapLightingMode = "day",
): ExpressionSpecification {
  return [
    "case",
    ["boolean", ["feature-state", "selected"], false],
    CONTEXT_BUILDING_SELECTED_COLOR,
    ["boolean", ["feature-state", "hovered"], false],
    CONTEXT_BUILDING_HOVERED_COLOR,
    materialBaseExpression(mode),
  ];
}

export function extrusionColorForLighting(
  highlightOsmId: number | string | null,
  mode: MapLightingMode = "day",
): ExpressionSpecification {
  const base = materialBaseExpression(mode);
  if (highlightOsmId === null) return base;
  return [
    "case",
    [
      "any",
      ["==", ["get", "osm_id"], highlightOsmId],
      ["==", ["to-string", ["get", "osm_id"]], String(highlightOsmId)],
    ],
    CONTEXT_BUILDING_SELECTED_COLOR,
    base,
  ];
}

export function readMapLightingMode(): MapLightingMode {
  try {
    const raw = sessionStorage.getItem(MAP_LIGHTING_STORAGE_KEY);
    if (raw === "golden-hour" || raw === "blue-hour" || raw === "day") return raw;
  } catch {
    // ignore
  }
  return "day";
}

export function storeMapLightingMode(mode: MapLightingMode) {
  try {
    sessionStorage.setItem(MAP_LIGHTING_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

export function readMapBasemapSurface(): MapBasemapSurface {
  try {
    const raw = sessionStorage.getItem(MAP_BASEMAP_SURFACE_STORAGE_KEY);
    if (raw === "satellite") return "satellite";
  } catch {
    // ignore
  }
  return "map";
}

export function storeMapBasemapSurface(surface: MapBasemapSurface) {
  try {
    sessionStorage.setItem(MAP_BASEMAP_SURFACE_STORAGE_KEY, surface);
  } catch {
    // ignore
  }
}

function applyBasemapPaintForMode(map: MapLibreMap, mode: MapLightingMode) {
  const paintByMode = mode === "day" ? POSITRON_DAY_LAYER_PAINT : MAP_LIGHTING_PRESETS[mode].basemapPaint;
  const allLayers = new Set([
    ...Object.keys(POSITRON_DAY_LAYER_PAINT),
    ...Object.keys(paintByMode ?? {}),
  ]);
  for (const layerId of allLayers) {
    if (!map.getLayer(layerId)) continue;
    const spec = (mode === "day" ? POSITRON_DAY_LAYER_PAINT : MAP_LIGHTING_PRESETS[mode].basemapPaint)?.[layerId];
    if (!spec) continue;
    for (const [key, value] of Object.entries(spec)) {
      // Layer-specific paint keys vary (background vs fill); values are static literals.
      (map as MapLibreMap & { setPaintProperty(id: string, name: string, value: unknown): void }).setPaintProperty(
        layerId,
        key,
        value,
      );
    }
  }
}

function ensureSatelliteSource(map: MapLibreMap) {
  if (map.getSource(SATELLITE_SOURCE_ID)) return;
  map.addSource(SATELLITE_SOURCE_ID, {
    type: "raster",
    tiles: [SATELLITE_TILES],
    tileSize: 256,
    maxzoom: 19,
    attribution: ESRI_WORLD_IMAGERY_ATTRIBUTION,
  });
}

function insertSatelliteLayer(map: MapLibreMap) {
  if (map.getLayer(SATELLITE_LAYER_ID)) return;
  const layers = map.getStyle().layers ?? [];
  const beforeId = layers.find((layer) => layer.id === "background")?.id ?? layers[0]?.id;
  map.addLayer(
    {
      id: SATELLITE_LAYER_ID,
      type: "raster",
      source: SATELLITE_SOURCE_ID,
      layout: { visibility: "none" },
      paint: { "raster-opacity": 0.92, "raster-saturation": 0.05 },
    },
    beforeId,
  );
}

function setPositronFillsDimmed(map: MapLibreMap, satelliteOn: boolean) {
  for (const layer of map.getStyle().layers ?? []) {
    if (layer.type !== "fill" || layer.id === "building") continue;
    if (!map.getLayer(layer.id)) continue;
    if (satelliteOn) {
      map.setPaintProperty(layer.id, "fill-opacity", 0.06);
    } else {
      const restored = POSITRON_DAY_LAYER_PAINT[layer.id]?.["fill-opacity"];
      map.setPaintProperty(
        layer.id,
        "fill-opacity",
        typeof restored === "number" ? restored : 1,
      );
    }
  }
}

export function applyMapAtmosphere(
  map: MapLibreMap,
  mode: MapLightingMode,
  options?: { basemapSurface?: MapBasemapSurface },
) {
  const preset = MAP_LIGHTING_PRESETS[mode];
  map.setSky(preset.sky);
  map.setLight(preset.light);
  applyBasemapPaintForMode(map, mode);

  const surface = options?.basemapSurface ?? readMapBasemapSurface();
  if (surface === "satellite") {
    ensureSatelliteSource(map);
    insertSatelliteLayer(map);
    map.setLayoutProperty(SATELLITE_LAYER_ID, "visibility", "visible");
    if (map.getLayer("background")) {
      map.setPaintProperty("background", "background-color", "rgba(0,0,0,0)");
    }
    setPositronFillsDimmed(map, true);
  } else if (map.getLayer(SATELLITE_LAYER_ID)) {
    map.setLayoutProperty(SATELLITE_LAYER_ID, "visibility", "none");
    setPositronFillsDimmed(map, false);
    applyBasemapPaintForMode(map, mode);
  }

  if (map.getLayer(CONTEXT_BUILDINGS_LAYER_ID)) {
    map.setPaintProperty(
      CONTEXT_BUILDINGS_LAYER_ID,
      "fill-extrusion-color",
      contextBuildingsColorForLighting(mode),
    );
  }
}

export function defaultSkyForStyle(): SkySpecification {
  return MAP_LIGHTING_PRESETS.day.sky;
}

export function defaultLightForStyle(): LightSpecification {
  return MAP_LIGHTING_PRESETS.day.light;
}