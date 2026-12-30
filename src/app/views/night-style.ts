import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";
import { isDeck, isTarget, LAMP, LAND, NIGHT_SKY, PARK, ROAD, ROOFS, WATER } from "@/components/play/night";
import { NYC_BUILDINGS_SOURCE, NYC_BUILDINGS_SOURCE_LAYER, nycBuildingsVectorSourceSpec } from "@/lib/nyc-buildings-tiles";
import { BRIDGE_DECKS_URL } from "@/lib/play-map";

export const BUILDINGS = "views-buildings";
export const TARGET = "views-target";
export const DECKS = "views-decks";
const TARGET_DECK = "views-target-deck";
const DECK_SOURCE = "views-bridges";

export function targetFilters(id: string): [layer: string, filter: ExpressionSpecification][] {
  return [[TARGET, isTarget(id)], [BUILDINGS, ["!", isTarget(id)]], [TARGET_DECK, isDeck(id)], [DECKS, ["!", isDeck(id)]]];
}

/** The basemap after dark, so the light from one building stands out. */
export function nightStyle(basemap: StyleSpecification | null): StyleSpecification {
  const ground: LayerSpecification[] = [], labels: LayerSpecification[] = [];
  for (const layer of basemap?.layers ?? []) {
    if (/^building|rail|boundary|landcover_(ice|glacier)|water.*label|shield|airport|country|state/.test(layer.id)) continue;
    if (layer.type === "symbol") labels.push({
      ...layer, ...(/city|town|village/.test(layer.id) ? { maxzoom: 12.5 } : {}),
      paint: { ...layer.paint, "text-color": "#dfe8ff", "text-halo-color": LAND, "text-halo-width": 1.6, "text-halo-blur": 0, "text-opacity": /^highway-name/.test(layer.id) ? 0.85 : 0.5 },
    });
    else if (layer.type === "background") ground.push({ ...layer, paint: { "background-color": LAND } });
    else if (layer.type === "fill") ground.push({ ...layer, paint: { "fill-color": /water/.test(layer.id) ? WATER : /park|wood/.test(layer.id) ? PARK : LAND } });
    else if (layer.type === "line") ground.push({ ...layer, paint: { ...layer.paint, "line-color": /water/.test(layer.id) ? WATER : ROAD } });
  }
  if (!ground.length) ground.push({ id: "background", type: "background", paint: { "background-color": LAND } });
  const nothing: ExpressionSpecification = ["literal", false];
  const height: ExpressionSpecification = ["coalesce", ["get", "h"], 8], base: ExpressionSpecification = ["coalesce", ["get", "mh"], 0];
  const shapes = { type: "fill-extrusion", source: NYC_BUILDINGS_SOURCE, "source-layer": NYC_BUILDINGS_SOURCE_LAYER, minzoom: 13 } as const;
  const decks = { type: "fill-extrusion", source: DECK_SOURCE } as const;
  const deckSize = { "fill-extrusion-height": ["get", "height"], "fill-extrusion-base": ["get", "min_height"] } satisfies Record<string, ExpressionSpecification>;
  return {
    version: 8,
    ...(basemap?.glyphs ? { glyphs: basemap.glyphs } : {}),
    ...(basemap?.sprite ? { sprite: basemap.sprite } : {}),
    light: { anchor: "viewport", color: "#ffffff", intensity: 0.35, position: [1.3, 210, 40] },
    sky: NIGHT_SKY,
    sources: {
      ...basemap?.sources,
      [NYC_BUILDINGS_SOURCE]: nycBuildingsVectorSourceSpec(),
      [DECK_SOURCE]: { type: "geojson", data: BRIDGE_DECKS_URL, attribution: "Bridge outlines: © OpenStreetMap contributors" },
    },
    layers: [
      ...ground,
      // The building being studied is drawn first, so it shows through the see-through city in front of it.
      { ...shapes, id: TARGET, filter: nothing, paint: { "fill-extrusion-color": LAMP, "fill-extrusion-height": height, "fill-extrusion-base": base } },
      { ...decks, id: TARGET_DECK, filter: nothing, paint: { "fill-extrusion-color": LAMP, ...deckSize } },
      { ...shapes, id: BUILDINGS, paint: { "fill-extrusion-color": ROOFS, "fill-extrusion-height": height, "fill-extrusion-base": base, "fill-extrusion-opacity": 0.34 } },
      { ...decks, id: DECKS, paint: { "fill-extrusion-color": ROOFS, ...deckSize, "fill-extrusion-opacity": 0.6 } },
      ...labels,
    ],
  };
}
