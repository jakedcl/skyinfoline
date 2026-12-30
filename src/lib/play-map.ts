import type { FeatureCollection, Point, Polygon } from "geojson";
import type { ExpressionSpecification, LayerSpecification, Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import type { AtlasPoint } from "./atlas";
import { NYC_BUILDINGS_SOURCE, NYC_BUILDINGS_SOURCE_LAYER, nycBuildingsVectorSourceSpec } from "./nyc-buildings-tiles";
import { catalogIdExpression as CATALOG_ID } from "./tower-shapes";
import { finishedYear, TIME_END, TIME_ERAS } from "./play-time";
import { complexes, complexLinks } from "./complex-links";
import { bridgeByKey, bridgeTowerLinks } from "./bridge-links";
import { chooseToys, REAL_ZOOM, stretched, toyCollection, toyFilter, TOY_STEP, TOY_ZOOMS, type Toy, type ToyShapes } from "./toy-city";

export const BUILDINGS_LAYER = "play-buildings";
export const BRIDGES_LAYER = "play-bridges";
export const TOYS_SOURCE = "play-toys";
export const TOY_LAYERS = TOY_ZOOMS.map((zoom) => `play-toys-${zoom}`);
export const LONE_DOTS_LAYER = "play-lone-dots";
export const DOTS_SOURCE = "play-catalog";
export const BRIDGES_SOURCE = "play-bridges";
export const BRIDGE_DECKS_URL = "/nyc-bridge-decks.geojson";

const INK = "#12224a";
const WATER = "#38b6ff";
const LAND = "#dcecff";
const PARK = "#8ee06b";
const PLAIN = "#ffffff";
const RESTING = "#ffd98a";
export const SELECTED = "#ff4f5e";
const HOVERED = "#ff8fc7";

/** Stands in for "no year": buildings outside the catalog, and catalog buildings without a date. */
const NO_YEAR = 9999;

const HEIGHT: ExpressionSpecification = ["coalesce", ["get", "h"], 8];
const BASE: ExpressionSpecification = ["coalesce", ["get", "mh"], 0];
const DECK_HEIGHT: ExpressionSpecification = ["coalesce", ["get", "height"], 3];
const DECK_BASE: ExpressionSpecification = ["coalesce", ["get", "min_height"], 0];
/** True to life, without the stretch that far zooms get. */
export const TRUE_BUILDINGS = { "fill-extrusion-height": HEIGHT, "fill-extrusion-base": BASE };
export const TRUE_BRIDGES = { "fill-extrusion-height": DECK_HEIGHT, "fill-extrusion-base": DECK_BASE };

const YEAR: ExpressionSpecification = ["global-state", "year"];
const PICKED: ExpressionSpecification = ["global-state", "picked"];
const PLACE: ExpressionSpecification = ["global-state", "place"];
const isPicked: ExpressionSpecification = ["all", ["!=", PICKED, ""], ["==", CATALOG_ID, PICKED]];
const BID: ExpressionSpecification = ["to-string", ["get", "bid"]];

export const PLAY_MAP_STATE = { year: { default: TIME_END }, picked: { default: "" }, place: { default: "" } };

export const PLAY_SKY = {
  "sky-color": "#7fd3ff",
  "horizon-color": "#d8f1ff",
  "fog-color": "#d8f1ff",
  "sky-horizon-blend": 0.6,
  "horizon-fog-blend": 0.6,
  "fog-ground-blend": 0.75,
};

/** Street and neighborhood names by day. */
export const PLAY_LABELS = { "text-color": INK, "text-halo-color": "#ffffff", "text-opacity": 1 };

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

function matchByBid(table: Record<string, number>): ExpressionSpecification {
  const entries = Object.entries(table);
  if (!entries.length) return ["literal", NO_YEAR] as unknown as ExpressionSpecification;
  return ["match", BID, ...entries.flatMap(([bid, year]) => [bid, year]), NO_YEAR] as unknown as ExpressionSpecification;
}

const COMPLEX_YEAR_BY_BID: Record<string, number> = Object.fromEntries(
  Object.entries(complexLinks).map(([bid, key]) => [bid, complexes.find((complex) => complex.key === key)!.mapYear]),
);
const TOWER_YEAR_BY_BID: Record<string, number> = Object.fromEntries(
  Object.entries(bridgeTowerLinks).map(([bid, key]) => [bid, bridgeByKey[key].year]),
);

/**
 * Catalog year wins when the shape already has one. A complex year fills a member
 * with no catalog id, or whose catalog building has no year. Linked towers take the bridge year.
 */
function buildingYear(points: AtlasPoint[]): ExpressionSpecification {
  const catalogYear = yearByCatalogId(points);
  const complexYear = matchByBid(COMPLEX_YEAR_BY_BID);
  const towerYear = matchByBid(TOWER_YEAR_BY_BID);
  return [
    "case",
    ["<", catalogYear, NO_YEAR], catalogYear,
    ["<", complexYear, NO_YEAR], complexYear,
    towerYear,
  ] as unknown as ExpressionSpecification;
}

function isPlacePicked(): ExpressionSpecification {
  const towerMatch = Object.entries(bridgeTowerLinks).flatMap(([bid, key]) => [bid, `bridge:${key}`]);
  const complexMatch = Object.entries(complexLinks).flatMap(([bid, key]) => [bid, `complex:${key}`]);
  return [
    "all",
    ["!=", PLACE, ""],
    ["any",
      ["==", PLACE, ["match", BID, ...towerMatch, ""]],
      ["all", ["==", CATALOG_ID, ""], ["==", PLACE, ["match", BID, ...complexMatch, ""]]],
    ],
  ] as unknown as ExpressionSpecification;
}

/**
 * Building colors and heights. In a past year, buildings finished later, or with no date,
 * lie flat on the ground so the dated ones stand up out of the old city.
 */
export function buildingPaint(points: AtlasPoint[]) {
  const year = buildingYear(points);
  const placePicked = isPlacePicked();
  const standing: ExpressionSpecification = ["any", [">=", YEAR, TIME_END], ["<=", year, YEAR], isPicked, placePicked];
  return {
    "fill-extrusion-color": [
      "case",
      isPicked, SELECTED,
      placePicked, SELECTED,
      ["==", ["feature-state", "hoveredId"], CATALOG_ID], HOVERED,
      ["!", standing], PLAIN,
      ["!=", PICKED, ""], ["case", ["<", year, NO_YEAR], RESTING, PLAIN],
      ["!=", PLACE, ""], ["case", ["<", year, NO_YEAR], RESTING, PLAIN],
      eraColorStep(year),
    ] as unknown as ExpressionSpecification,
    "fill-extrusion-height": stretched(HEIGHT, standing, 0.6),
    "fill-extrusion-base": stretched(BASE, standing, 0),
  };
}

/** Bridge decks and George Washington Bridge pylons, extruded like the buildings. */
export function bridgePaint() {
  const year: ExpressionSpecification = ["coalesce", ["to-number", ["get", "year"]], NO_YEAR];
  const picked: ExpressionSpecification = ["==", PLACE, ["concat", "bridge:", ["get", "key"]]];
  const standing: ExpressionSpecification = ["any", [">=", YEAR, TIME_END], ["<=", year, YEAR], picked];
  return {
    "fill-extrusion-color": [
      "case",
      picked, SELECTED,
      ["!", standing], PLAIN,
      ["!=", PICKED, ""], ["case", ["<", year, NO_YEAR], RESTING, PLAIN],
      ["!=", PLACE, ""], ["case", ["<", year, NO_YEAR], RESTING, PLAIN],
      eraColorStep(year),
    ] as unknown as ExpressionSpecification,
    "fill-extrusion-height": stretched(DECK_HEIGHT, standing, 0.6),
    "fill-extrusion-base": stretched(DECK_BASE, standing, 0),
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

/** The toy city for one set of buildings, and who stands in it at each zoom. */
export function toyCity(points: AtlasPoint[], shapes: ToyShapes): { toys: Toy[]; data: FeatureCollection<Polygon> } {
  const toys = chooseToys(points, shapes, mapYear);
  return { toys, data: toyCollection(toys, shapes, NO_YEAR) };
}

/** One layer per zoom step. `showToys` picks the one in use; the rest stay ready but see-through. */
function toyLayers(): LayerSpecification[] {
  const picked: ExpressionSpecification = ["all", ["!=", PICKED, ""], ["==", ["get", "id"], PICKED]];
  return TOY_ZOOMS.map((zoom, step) => {
    return {
      id: TOY_LAYERS[step],
      type: "fill-extrusion",
      source: TOYS_SOURCE,
      minzoom: Math.max(0, zoom - 1),
      maxzoom: zoom + TOY_STEP + 1,
      filter: toyFilter(step, YEAR),
      paint: {
        "fill-extrusion-color": [
          "case",
          picked, SELECTED,
          ["==", ["feature-state", "hoveredId"], ["get", "id"]], HOVERED,
          ["any", ["!=", PICKED, ""], ["!=", PLACE, ""]], ["case", ["<", ["get", "y"], NO_YEAR], RESTING, PLAIN],
          eraColorStep(["get", "y"]),
        ] as unknown as ExpressionSpecification,
        "fill-extrusion-height": stretched(["get", "h"], ["literal", true] as unknown as ExpressionSpecification, 0, true),
        "fill-extrusion-base": stretched(["get", "mh"], ["literal", true] as unknown as ExpressionSpecification, 0, [">", ["get", "mh"], 0]),
        "fill-extrusion-vertical-gradient": true,
        "fill-extrusion-opacity": 0,
        "fill-extrusion-opacity-transition": { duration: 280 },
      },
    } satisfies LayerSpecification;
  });
}

/** Fades to the toys for one zoom step, or to none of them. */
export function showToys(map: MapLibreMap, step: number | null) {
  TOY_LAYERS.forEach((layer, index) => map.setPaintProperty(layer, "fill-extrusion-opacity", index === step ? 1 : 0));
}

function playLayers(): LayerSpecification[] {
  return [
    {
      // The few catalog buildings with no 3D shape of their own. They lie on the ground, so real buildings stand in front.
      id: LONE_DOTS_LAYER,
      type: "circle",
      source: DOTS_SOURCE,
      minzoom: REAL_ZOOM,
      filter: loneDotsFilter([]),
      paint: { ...dotPaint, "circle-radius": 6, "circle-stroke-width": 2.5, "circle-pitch-alignment": "map" },
    },
    ...toyLayers(),
    {
      id: BUILDINGS_LAYER,
      type: "fill-extrusion",
      source: NYC_BUILDINGS_SOURCE,
      "source-layer": NYC_BUILDINGS_SOURCE_LAYER,
      minzoom: REAL_ZOOM,
      paint: { ...buildingPaint([]), "fill-extrusion-vertical-gradient": true, "fill-extrusion-opacity": 1 },
    },
    {
      id: BRIDGES_LAYER,
      type: "fill-extrusion",
      source: BRIDGES_SOURCE,
      minzoom: 12,
      paint: { ...bridgePaint(), "fill-extrusion-vertical-gradient": true, "fill-extrusion-opacity": 1 },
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
        paint: { ...layer.paint, ...PLAY_LABELS, "text-halo-width": 2, "text-halo-blur": 0 },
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
      [TOYS_SOURCE]: { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "id", maxzoom: REAL_ZOOM },
      [BRIDGES_SOURCE]: {
        type: "geojson",
        data: BRIDGE_DECKS_URL,
        attribution: "Bridge outlines: © OpenStreetMap contributors",
      },
    },
    layers: [...layers, ...streets, ...playLayers(), ...labels],
  };
}
