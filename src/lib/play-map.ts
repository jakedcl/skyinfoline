import type { FeatureCollection, Point } from "geojson";
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";
import type { AtlasPoint } from "./atlas";
import { NYC_BUILDINGS_SOURCE, NYC_BUILDINGS_SOURCE_LAYER, nycBuildingsVectorSourceSpec } from "./nyc-buildings-tiles";
import { finishedYear, TIME_END, TIME_ERAS } from "./play-time";

export const BUILDINGS_LAYER = "play-buildings";
export const DOTS_LAYER = "play-dots";
export const LONE_DOTS_LAYER = "play-lone-dots";
export const DOTS_SOURCE = "play-catalog";

const INK = "#12224a";
const WATER = "#38b6ff";
const LAND = "#dcecff";
const PARK = "#8ee06b";
const PLAIN = "#ffffff";
const RESTING = "#ffd98a";
const SELECTED = "#ff4f5e";
const HOVERED = "#ff8fc7";

/** Stands in for "no year": buildings outside the catalog, and catalog buildings without a date. */
const NO_YEAR = 9999;

const YEAR: ExpressionSpecification = ["global-state", "year"];
const PICKED: ExpressionSpecification = ["global-state", "picked"];
const CATALOG_ID: ExpressionSpecification = ["coalesce", ["get", "cid"], ""];
const isPicked: ExpressionSpecification = ["all", ["!=", PICKED, ""], ["==", CATALOG_ID, PICKED]];

export const PLAY_MAP_STATE = { year: { default: TIME_END }, picked: { default: "" } };

export const PLAY_SKY = {
  "sky-color": "#7fd3ff",
  "horizon-color": "#d8f1ff",
  "fog-color": "#d8f1ff",
  "sky-horizon-blend": 0.6,
  "horizon-fog-blend": 0.6,
  "fog-ground-blend": 0.75,
};

function eraColorStep(year: ExpressionSpecification): ExpressionSpecification {
  const stops: (string | number)[] = [];
  for (const era of TIME_ERAS.slice(1)) stops.push(era.from, era.color);
  return ["step", year, TIME_ERAS[0].color, ...stops, NO_YEAR, PLAIN] as unknown as ExpressionSpecification;
}

/** Catalog id to finished year. Buildings left out of `points` fall through to NO_YEAR. */
function yearByCatalogId(points: AtlasPoint[]): ExpressionSpecification {
  const byYear = new Map<number, string[]>();
  for (const point of points) {
    const year = mapYear(point);
    if (year === null) continue;
    const ids = byYear.get(year);
    if (ids) ids.push(point.id);
    else byYear.set(year, [point.id]);
  }
  if (!byYear.size) return ["literal", NO_YEAR] as unknown as ExpressionSpecification;
  return ["match", CATALOG_ID, ...[...byYear].flatMap(([year, ids]) => [ids, year]), NO_YEAR] as unknown as ExpressionSpecification;
}

/** Year used on the map. Projects that are not built yet have none. */
export function mapYear(point: AtlasPoint): number | null {
  if (point.statusGroup === "projects") return null;
  const year = finishedYear(point.year);
  return year === null ? null : Math.min(year, TIME_END);
}

/**
 * Building colors and heights. In a past year, buildings finished later, or with no date,
 * lie flat on the ground so the dated ones stand up out of the old city.
 */
export function buildingPaint(points: AtlasPoint[]) {
  const year = yearByCatalogId(points);
  const standing: ExpressionSpecification = ["any", [">=", YEAR, TIME_END], ["<=", year, YEAR], isPicked];
  return {
    "fill-extrusion-color": [
      "case",
      isPicked, SELECTED,
      ["boolean", ["feature-state", "hovered"], false], HOVERED,
      ["!", standing], PLAIN,
      ["!=", PICKED, ""], ["case", ["<", year, NO_YEAR], RESTING, PLAIN],
      eraColorStep(year),
    ] as unknown as ExpressionSpecification,
    "fill-extrusion-height": ["case", standing, ["coalesce", ["get", "h"], 8], 0.6] as ExpressionSpecification,
    "fill-extrusion-base": ["case", standing, ["coalesce", ["get", "mh"], 0], 0] as ExpressionSpecification,
  };
}

export function dotCollection(points: AtlasPoint[]): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: points.map((point) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [point.lng, point.lat] },
      properties: { id: point.id, y: mapYear(point) ?? NO_YEAR, fame: point.fame },
    })),
  };
}

const dotsInTime: ExpressionSpecification = ["any", [">=", YEAR, TIME_END], ["<=", ["get", "y"], YEAR]];

export function loneDotsFilter(ids: string[]): ExpressionSpecification {
  return ["all", dotsInTime, ["in", ["get", "id"], ["literal", ids]]];
}

const dotPaint = {
  "circle-color": eraColorStep(["get", "y"]),
  "circle-stroke-color": INK,
};

/** Fewer buildings get bigger dots, so a filter is easy to see from far away. */
export function dotRadius(count: number): ExpressionSpecification {
  const extra = count < 400 ? 3.5 : 0;
  return ["interpolate", ["linear"], ["zoom"], 9, 2 + extra, 11, 3.2 + extra, 13, 6 + extra / 2];
}

function playLayers(): LayerSpecification[] {
  return [
    {
      id: BUILDINGS_LAYER,
      type: "fill-extrusion",
      source: NYC_BUILDINGS_SOURCE,
      "source-layer": NYC_BUILDINGS_SOURCE_LAYER,
      minzoom: 13,
      paint: { ...buildingPaint([]), "fill-extrusion-vertical-gradient": true, "fill-extrusion-opacity": 1 },
    },
    {
      // Citywide view, where buildings are too small to see.
      id: DOTS_LAYER,
      type: "circle",
      source: DOTS_SOURCE,
      maxzoom: 13.2,
      filter: dotsInTime,
      layout: { "circle-sort-key": ["get", "fame"] },
      paint: {
        ...dotPaint,
        "circle-radius": dotRadius(Infinity),
        "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 9, 0.4, 13, 2],
      },
    },
    {
      // The few catalog buildings with no 3D shape of their own.
      id: LONE_DOTS_LAYER,
      type: "circle",
      source: DOTS_SOURCE,
      minzoom: 13.2,
      filter: loneDotsFilter([]),
      paint: { ...dotPaint, "circle-radius": 6, "circle-stroke-width": 2.5 },
    },
  ];
}

/** The OpenFreeMap basemap recolored for the playful look, with our 3D buildings. Works without a basemap too. */
export function playMapStyle(basemap: StyleSpecification | null): StyleSpecification {
  const layers: LayerSpecification[] = [];
  const streets: LayerSpecification[] = [];
  const labels: LayerSpecification[] = [];
  for (const layer of basemap?.layers ?? []) {
    if (/^building|rail|boundary|landcover_(ice|glacier)|water.*label|shield|airport|country|state/.test(layer.id)) continue;
    if (layer.type === "symbol") {
      // Street names lie on the ground, so buildings may cover them. Neighborhood names float on top.
      (/^highway-name/.test(layer.id) ? streets : labels).push({
        ...layer,
        // "New York" is helpful from afar and in the way up close.
        ...(/city|town|village/.test(layer.id) ? { maxzoom: 12.5 } : {}),
        paint: { ...layer.paint, "text-color": INK, "text-halo-color": "#ffffff", "text-halo-width": 2, "text-halo-blur": 0, "text-opacity": 1 },
      });
    } else if (layer.type === "background") {
      layers.push({ ...layer, paint: { "background-color": LAND } });
    } else if (layer.type === "fill") {
      const color = /water/.test(layer.id) ? WATER : /park|wood/.test(layer.id) ? PARK : LAND;
      layers.push({ ...layer, paint: { "fill-color": color } });
    } else if (layer.type === "line") {
      const color = /water/.test(layer.id) ? WATER : "#ffffff";
      layers.push({ ...layer, paint: { ...layer.paint, "line-color": color } });
    }
  }
  if (!layers.length) layers.push({ id: "background", type: "background", paint: { "background-color": LAND } });

  return {
    version: 8,
    ...(basemap?.glyphs ? { glyphs: basemap.glyphs } : {}),
    ...(basemap?.sprite ? { sprite: basemap.sprite } : {}),
    state: PLAY_MAP_STATE,
    light: { anchor: "viewport", color: "#ffffff", intensity: 0.3, position: [1.3, 210, 40] },
    sky: PLAY_SKY,
    sources: {
      ...basemap?.sources,
      [NYC_BUILDINGS_SOURCE]: nycBuildingsVectorSourceSpec(),
      [DOTS_SOURCE]: {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
        attribution: "Building locations: SkyInfoLine catalog sources",
      },
    },
    layers: [...layers, ...streets, ...playLayers(), ...labels],
  };
}
