/** The map after dark, so the light from one building stands out. */
import type { ExpressionSpecification, FilterSpecification, Map as MapLibreMap } from "maplibre-gl";
import { bridgeTowerLinks } from "@/lib/bridge-links";
import { NYC_BUILDINGS_SOURCE, NYC_BUILDINGS_SOURCE_LAYER } from "@/lib/nyc-buildings-tiles";
import { BRIDGES_LAYER, BRIDGES_SOURCE, BUILDINGS_LAYER, LONE_DOTS_LAYER, PLAY_LABELS, PLAY_SKY, TOY_LAYERS, TRUE_BRIDGES, TRUE_BUILDINGS } from "@/lib/play-map";
import { catalogIdExpression } from "@/lib/tower-shapes";

export const LAND = "#13204a", WATER = "#0a1230", PARK = "#152a4e", ROAD = "#22336b", ROOFS = "#33488a", LAMP = "#ffd23f";
export const NIGHT_SKY = { "sky-color": WATER, "horizon-color": ROAD, "fog-color": LAND, "sky-horizon-blend": 0.7, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.85 };

const GROUND = "night-ground", LIT = "night-building", LIT_DECK = "night-deck";
const NOTHING: ExpressionSpecification = ["literal", false];

/** Bridge towers have no catalog id, so they are matched by shape. */
export function isTarget(id: string): ExpressionSpecification {
  if (!id.startsWith("bridge:")) return ["==", catalogIdExpression, id];
  const towers = Object.entries(bridgeTowerLinks).flatMap(([bid, key]) => `bridge:${key}` === id ? [bid] : []);
  return ["in", ["to-string", ["get", "bid"]], ["literal", towers]];
}
export const isDeck = (id: string): ExpressionSpecification => ["==", ["concat", "bridge:", ["get", "key"]], id];

/** The first name or building on the map. Whatever goes under it lies on the ground. */
export function aboveGround(map: MapLibreMap) {
  return map.getLayersOrder().find((id) => id === LIT || id === BUILDINGS_LAYER || map.getLayer(id)?.type === "symbol");
}

/** Turns the home map dark and its buildings see-through. Returns how to undo it, except the building colors and heights, which the map sets itself. */
export function nightfall(map: MapLibreMap) {
  const names = map.getLayersOrder().filter((id) => map.getLayer(id)?.type === "symbol");
  // A little of the day map shows through, which is enough to follow the streets.
  map.addLayer({ id: GROUND, type: "background", paint: { "background-color": LAND, "background-opacity": 0.88 } }, aboveGround(map));
  // Drawn first, so the lit building shows through the see-through city in front of it.
  map.addLayer({
    id: LIT, type: "fill-extrusion", source: NYC_BUILDINGS_SOURCE, "source-layer": NYC_BUILDINGS_SOURCE_LAYER, minzoom: 13, filter: NOTHING,
    paint: { "fill-extrusion-color": LAMP, ...TRUE_BUILDINGS },
  }, BUILDINGS_LAYER);
  map.addLayer({
    id: LIT_DECK, type: "fill-extrusion", source: BRIDGES_SOURCE, filter: NOTHING,
    paint: { "fill-extrusion-color": LAMP, ...TRUE_BRIDGES },
  }, BUILDINGS_LAYER);
  for (const layer of [BUILDINGS_LAYER, BRIDGES_LAYER]) map.setPaintProperty(layer, "fill-extrusion-color", ROOFS);
  // The light is worked out from true heights, so the city drops its far-zoom stretch.
  for (const [layer, paint] of [[BUILDINGS_LAYER, TRUE_BUILDINGS], [BRIDGES_LAYER, TRUE_BRIDGES]] as const) {
    for (const name of ["fill-extrusion-height", "fill-extrusion-base"] as const) map.setPaintProperty(layer, name, paint[name]);
  }
  map.setPaintProperty(BUILDINGS_LAYER, "fill-extrusion-opacity", 0.34);
  map.setPaintProperty(BRIDGES_LAYER, "fill-extrusion-opacity", 0.6);
  for (const id of names) {
    map.setPaintProperty(id, "text-color", "#dfe8ff");
    map.setPaintProperty(id, "text-halo-color", LAND);
    map.setPaintProperty(id, "text-opacity", /^highway-name/.test(id) ? 0.85 : 0.5);
  }
  for (const id of [...TOY_LAYERS, LONE_DOTS_LAYER]) map.setLayoutProperty(id, "visibility", "none");
  map.setSky(NIGHT_SKY);
  return () => {
    // The map itself may already be gone.
    if (!map.style) return;
    for (const id of [LIT, LIT_DECK, GROUND]) if (map.getLayer(id)) map.removeLayer(id);
    for (const layer of [BUILDINGS_LAYER, BRIDGES_LAYER]) { map.setPaintProperty(layer, "fill-extrusion-opacity", 1); map.setFilter(layer, null); }
    for (const id of names) for (const name of ["text-color", "text-halo-color", "text-opacity"] as const) map.setPaintProperty(id, name, PLAY_LABELS[name]);
    for (const id of [...TOY_LAYERS, LONE_DOTS_LAYER]) map.setLayoutProperty(id, "visibility", "visible");
    map.setSky(PLAY_SKY);
  };
}

/** Chooses the building or bridge that glows. */
export function lightUp(map: MapLibreMap, id: string) {
  const filters: [string, FilterSpecification][] = [[LIT, isTarget(id)], [BUILDINGS_LAYER, ["!", isTarget(id)]], [LIT_DECK, isDeck(id)], [BRIDGES_LAYER, ["!", isDeck(id)]]];
  for (const [layer, filter] of filters) map.setFilter(layer, filter);
}
