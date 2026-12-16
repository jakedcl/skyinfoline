import type {
  ExpressionSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
  MapGeoJSONFeature,
} from "maplibre-gl";
import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon, Position } from "geojson";
import { CONTEXT_BUILDINGS_LAYER_ID } from "./map-basemap-3d";
import { inflatePolygon, pointInPolygon } from "./geo";

export const ATLAS_HIGHLIGHT_SOURCE = "atlas-highlight";
export const ATLAS_HIGHLIGHT_LAYER = "atlas-highlight-extrusion";
export const ATLAS_HIGHLIGHT_FILL_LAYER = "atlas-highlight-fill";
export const ATLAS_ROWHOUSE_BUMP_M = 1.5;
export const ATLAS_SELECTION_LABEL_SOURCE = "atlas-selection-label";
export const ATLAS_SELECTION_LABEL_LAYER = "atlas-selection-label";
export const ATLAS_NEIGHBOR_SOURCE = "atlas-neighbor-pins";
export const ATLAS_NEIGHBOR_LAYER = "atlas-neighbor-pins-layer";

/** @deprecated Use ATLAS_HIGHLIGHT_LAYER — kept for event handler id during transition */
export const ATLAS_FOOTPRINT_LAYER = ATLAS_HIGHLIGHT_LAYER;

export const ATLAS_FOOTPRINT_BASE_M = 0.8;
export const ATLAS_FOOTPRINT_INFLATE_M = 0.35;
export const ATLAS_FOOTPRINT_MIN_ZOOM = 15;

export const ATLAS_FOOTPRINT_DEFAULT = "#5b7cad";
export const ATLAS_FOOTPRINT_HOVER = "#3f5f84";
export const ATLAS_FOOTPRINT_SELECTED = "#f59e0b";

export type FootprintProps = {
  id: string;
  roofM: number;
  role: "selected" | "hover";
  /** Extra extrusion base for rowhouse fallback (avoids z-fighting). */
  baseBumpM?: number;
  /** Extra height above catalog roof for rowhouse fallback visibility. */
  roofExtraM?: number;
};

export function emptyHighlightCollection(): FeatureCollection<Polygon | MultiPolygon, FootprintProps> {
  return { type: "FeatureCollection", features: [] };
}

const highlightColor: ExpressionSpecification = [
  "match",
  ["get", "role"],
  "selected",
  ATLAS_FOOTPRINT_SELECTED,
  "hover",
  ATLAS_FOOTPRINT_HOVER,
  ATLAS_FOOTPRINT_DEFAULT,
];

export function addAtlasFootprintLayers(map: MapLibreMap) {
  if (!map.getSource(ATLAS_HIGHLIGHT_SOURCE)) {
    map.addSource(ATLAS_HIGHLIGHT_SOURCE, {
      type: "geojson",
      data: emptyHighlightCollection(),
      promoteId: "id",
    });
  }
  if (!map.getLayer(ATLAS_HIGHLIGHT_FILL_LAYER)) {
    map.addLayer({
      id: ATLAS_HIGHLIGHT_FILL_LAYER,
      source: ATLAS_HIGHLIGHT_SOURCE,
      type: "fill",
      minzoom: ATLAS_FOOTPRINT_MIN_ZOOM,
      paint: {
        "fill-color": highlightColor,
        "fill-opacity": 0.5,
        "fill-outline-color": ATLAS_FOOTPRINT_SELECTED,
      },
    });
  }
  if (!map.getLayer(ATLAS_HIGHLIGHT_LAYER)) {
    map.addLayer({
      id: ATLAS_HIGHLIGHT_LAYER,
      source: ATLAS_HIGHLIGHT_SOURCE,
      type: "fill-extrusion",
      minzoom: ATLAS_FOOTPRINT_MIN_ZOOM,
      paint: {
        "fill-extrusion-color": highlightColor,
        "fill-extrusion-height": [
          "+",
          ["+", ATLAS_FOOTPRINT_BASE_M, ["coalesce", ["get", "baseBumpM"], 0]],
          ["get", "roofM"],
          ["coalesce", ["get", "roofExtraM"], 0],
        ],
        "fill-extrusion-base": [
          "+",
          ATLAS_FOOTPRINT_BASE_M,
          ["coalesce", ["get", "baseBumpM"], 0],
        ],
        "fill-extrusion-opacity": 0.92,
        "fill-extrusion-vertical-gradient": true,
      },
    });
  }
  if (!map.getSource(ATLAS_SELECTION_LABEL_SOURCE)) {
    map.addSource(ATLAS_SELECTION_LABEL_SOURCE, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
  }
  if (!map.getLayer(ATLAS_SELECTION_LABEL_LAYER)) {
    map.addLayer({
      id: ATLAS_SELECTION_LABEL_LAYER,
      source: ATLAS_SELECTION_LABEL_SOURCE,
      type: "symbol",
      minzoom: ATLAS_FOOTPRINT_MIN_ZOOM,
      layout: {
        "text-field": ["get", "label"],
        "text-font": ["Noto Sans Bold"],
        "text-size": 13,
        "text-variable-anchor": ["top", "bottom", "left", "right"],
        "text-radial-offset": 0.65,
        "text-optional": true,
        "text-allow-overlap": true,
      },
      paint: {
        "text-color": "#78350f",
        "text-halo-color": "rgba(255,250,242,.96)",
        "text-halo-width": 1.8,
      },
    });
  }
  if (!map.getSource(ATLAS_NEIGHBOR_SOURCE)) {
    map.addSource(ATLAS_NEIGHBOR_SOURCE, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  }
  if (!map.getLayer(ATLAS_NEIGHBOR_LAYER)) {
    map.addLayer({
      id: ATLAS_NEIGHBOR_LAYER,
      source: ATLAS_NEIGHBOR_SOURCE,
      type: "symbol",
      minzoom: ATLAS_FOOTPRINT_MIN_ZOOM,
      layout: {
        "text-field": ["to-string", ["get", "n"]],
        "text-font": ["Noto Sans Bold"],
        "text-size": 11,
        "text-offset": [0, -0.2],
        "text-allow-overlap": true,
        "text-ignore-placement": true,
      },
      paint: {
        "text-color": "#fffaf2",
        "text-halo-color": "#111827",
        "text-halo-width": 1.4,
      },
    });
  }
}

function geometryFromFeature(feature: MapGeoJSONFeature): Polygon | MultiPolygon | null {
  const geometry = feature.geometry;
  if (geometry?.type === "Polygon" || geometry?.type === "MultiPolygon") return geometry;
  return null;
}

/** When OSM returns a MultiPolygon, keep only the polygon part containing the catalog point. */
export function polygonPartContainingPoint(
  geometry: Polygon | MultiPolygon,
  lngLat: Position,
): Polygon | null {
  if (geometry.type === "Polygon") {
    return pointInPolygon(lngLat, geometry) ? geometry : null;
  }
  for (const rings of geometry.coordinates) {
    const part: Polygon = { type: "Polygon", coordinates: rings };
    if (pointInPolygon(lngLat, part)) return part;
  }
  return null;
}

/** Pick the smallest-area OSM building footprint under a catalog point. */
export function matchOsmFootprintAt(
  map: MapLibreMap,
  lngLat: [number, number],
): Polygon | null {
  if (!map.getLayer(CONTEXT_BUILDINGS_LAYER_ID)) return null;
  const point = map.project(lngLat);
  const radius = 14;
  const features = map.queryRenderedFeatures(
    [
      [point.x - radius, point.y - radius],
      [point.x + radius, point.y + radius],
    ],
    { layers: [CONTEXT_BUILDINGS_LAYER_ID] },
  );

  let best: Polygon | null = null;
  let bestHeight = Number.POSITIVE_INFINITY;
  for (const feature of features) {
    const geometry = geometryFromFeature(feature);
    if (!geometry) continue;
    const part = polygonPartContainingPoint(geometry, lngLat);
    if (!part) continue;
    const height = Number(
      feature.properties?.h ?? feature.properties?.render_height ?? 9999,
    );
    if (height < bestHeight) {
      bestHeight = height;
      best = part;
    }
  }
  return best;
}

export function footprintFeature(
  id: string,
  geometry: Polygon | MultiPolygon,
  roofM: number,
  role: "selected" | "hover",
  options?: { baseBumpM?: number; inflateM?: number; roofExtraM?: number },
): Feature<Polygon | MultiPolygon, FootprintProps> {
  return {
    type: "Feature",
    id: `${id}:${role}`,
    geometry: inflatePolygon(geometry, options?.inflateM ?? ATLAS_FOOTPRINT_INFLATE_M),
    properties: {
      id,
      roofM,
      role,
      ...(options?.baseBumpM ? { baseBumpM: options.baseBumpM } : {}),
      ...(options?.roofExtraM ? { roofExtraM: options.roofExtraM } : {}),
    },
  };
}

export function setHighlightLayerVisibility(
  map: MapLibreMap,
  options: { flat2d: boolean; extrusionFallback: boolean },
) {
  const fillVis = options.flat2d ? "visible" : "none";
  const extrusionVis = options.extrusionFallback ? "visible" : "none";
  if (map.getLayer(ATLAS_HIGHLIGHT_FILL_LAYER)) {
    map.setLayoutProperty(ATLAS_HIGHLIGHT_FILL_LAYER, "visibility", fillVis);
  }
  if (map.getLayer(ATLAS_HIGHLIGHT_LAYER)) {
    map.setLayoutProperty(ATLAS_HIGHLIGHT_LAYER, "visibility", extrusionVis);
  }
}

export function setHighlightCollection(
  map: MapLibreMap,
  collection: FeatureCollection<Polygon | MultiPolygon, FootprintProps>,
) {
  const source = map.getSource(ATLAS_HIGHLIGHT_SOURCE) as GeoJSONSource | undefined;
  source?.setData(collection);
}

export function setSelectionLabel(
  map: MapLibreMap,
  label: string | null,
  anchor: [number, number] | null,
) {
  const source = map.getSource(ATLAS_SELECTION_LABEL_SOURCE) as GeoJSONSource | undefined;
  if (!source) return;
  if (!label || !anchor) {
    source.setData({ type: "FeatureCollection", features: [] });
    return;
  }
  source.setData({
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: anchor },
        properties: { label },
      } satisfies Feature<Point, { label: string }>,
    ],
  });
}

export function setNeighborPins(
  map: MapLibreMap,
  features: Feature<Point, { n: number; id: string }>[],
) {
  const source = map.getSource(ATLAS_NEIGHBOR_SOURCE) as GeoJSONSource | undefined;
  source?.setData({ type: "FeatureCollection", features });
}