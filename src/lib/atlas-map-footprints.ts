import type {
  ExpressionSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
  MapGeoJSONFeature,
} from "maplibre-gl";
import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import { CONTEXT_BUILDINGS_LAYER_ID } from "./map-basemap-3d";
import { inflatePolygon, pointInPolygon } from "./geo";

export const ATLAS_FOOTPRINT_SOURCE = "atlas-footprints";
export const ATLAS_FOOTPRINT_LAYER = "atlas-footprint-extrusion";
export const ATLAS_FOOTPRINT_LABEL_LAYER = "atlas-footprint-label";
export const ATLAS_SELECTION_LABEL_SOURCE = "atlas-selection-label";
export const ATLAS_NEIGHBOR_SOURCE = "atlas-neighbor-pins";
export const ATLAS_NEIGHBOR_LAYER = "atlas-neighbor-pins-layer";

export const ATLAS_FOOTPRINT_BASE_M = 0.8;
export const ATLAS_FOOTPRINT_INFLATE_M = 0.35;
export const ATLAS_FOOTPRINT_MIN_ZOOM = 15;

export const ATLAS_FOOTPRINT_DEFAULT = "#5b7cad";
export const ATLAS_FOOTPRINT_HOVER = "#3f5f84";
export const ATLAS_FOOTPRINT_SELECTED = "#f59e0b";

export type FootprintProps = {
  id: string;
  roofM: number;
  fromCatalog: boolean;
};

export function emptyFootprintCollection(): FeatureCollection<Polygon | MultiPolygon, FootprintProps> {
  return { type: "FeatureCollection", features: [] };
}

const footprintColor: ExpressionSpecification = [
  "case",
  ["boolean", ["feature-state", "selected"], false],
  ATLAS_FOOTPRINT_SELECTED,
  ["boolean", ["feature-state", "hover"], false],
  ATLAS_FOOTPRINT_HOVER,
  ["boolean", ["feature-state", "dimmed"], false],
  "#b8bcc4",
  ATLAS_FOOTPRINT_DEFAULT,
];

/** Stable fingerprint for a geometry so we can skip redundant setData. */
export function footprintGeometryVersion(geometry: Polygon | MultiPolygon): string {
  const parts: string[] = [geometry.type];
  if (geometry.type === "Polygon") {
    parts.push(String(geometry.coordinates[0]?.length ?? 0));
    const c = geometry.coordinates[0]?.[0];
    if (c) parts.push(`${c[0].toFixed(5)},${c[1].toFixed(5)}`);
  } else {
    parts.push(String(geometry.coordinates.length));
    const first = geometry.coordinates[0]?.[0]?.[0];
    if (first) parts.push(`${first[0].toFixed(5)},${first[1].toFixed(5)}`);
  }
  return parts.join(":");
}

export function footprintCollectionKey(
  features: Feature<Polygon | MultiPolygon, FootprintProps>[],
): string {
  const rows = features
    .map((f) => `${String(f.id)}:${f.properties.roofM}:${f.properties.fromCatalog}:${footprintGeometryVersion(f.geometry)}`)
    .sort();
  return rows.join("\0");
}

/** When OSM returns a compound MultiPolygon, keep only the part under the catalog point. */
export function collapseFootprintToPoint(
  lngLat: [number, number],
  geometry: Polygon | MultiPolygon,
): Polygon | null {
  if (geometry.type === "Polygon") {
    return pointInPolygon(lngLat, geometry) ? geometry : null;
  }
  for (const poly of geometry.coordinates) {
    const part: Polygon = { type: "Polygon", coordinates: poly };
    if (pointInPolygon(lngLat, part)) return part;
  }
  return null;
}

export function addAtlasFootprintLayers(map: MapLibreMap) {
  if (!map.getSource(ATLAS_FOOTPRINT_SOURCE)) {
    map.addSource(ATLAS_FOOTPRINT_SOURCE, {
      type: "geojson",
      data: emptyFootprintCollection(),
      promoteId: "id",
    });
  }
  if (!map.getLayer(ATLAS_FOOTPRINT_LAYER)) {
    map.addLayer({
      id: ATLAS_FOOTPRINT_LAYER,
      source: ATLAS_FOOTPRINT_SOURCE,
      type: "fill-extrusion",
      minzoom: ATLAS_FOOTPRINT_MIN_ZOOM,
      paint: {
        "fill-extrusion-color": footprintColor,
        "fill-extrusion-height": ["+", ATLAS_FOOTPRINT_BASE_M, ["get", "roofM"]],
        "fill-extrusion-base": ATLAS_FOOTPRINT_BASE_M,
        "fill-extrusion-opacity": 0.88,
        "fill-extrusion-vertical-gradient": true,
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
  if (!map.getSource(ATLAS_SELECTION_LABEL_SOURCE)) {
    map.addSource(ATLAS_SELECTION_LABEL_SOURCE, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
  }
  if (!map.getLayer(ATLAS_FOOTPRINT_LABEL_LAYER)) {
    map.addLayer({
      id: ATLAS_FOOTPRINT_LABEL_LAYER,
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
}

function geometryFromFeature(feature: MapGeoJSONFeature): Polygon | MultiPolygon | null {
  const geometry = feature.geometry;
  if (geometry?.type === "Polygon" || geometry?.type === "MultiPolygon") return geometry;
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

  let best: Polygon | MultiPolygon | null = null;
  let bestHeight = Number.POSITIVE_INFINITY;
  for (const feature of features) {
    const geometry = geometryFromFeature(feature);
    if (!geometry || !pointInPolygon(lngLat, geometry)) continue;
    const height = Number(feature.properties?.render_height ?? 9999);
    if (height < bestHeight) {
      bestHeight = height;
      best = geometry;
    }
  }
  if (!best) return null;
  return collapseFootprintToPoint(lngLat, best);
}

export function footprintFeature(
  id: string,
  geometry: Polygon | MultiPolygon,
  roofM: number,
  fromCatalog: boolean,
): Feature<Polygon | MultiPolygon, FootprintProps> {
  return {
    type: "Feature",
    id,
    geometry: inflatePolygon(geometry, ATLAS_FOOTPRINT_INFLATE_M),
    properties: {
      id,
      roofM,
      fromCatalog,
    },
  };
}

export function setFootprintCollection(
  map: MapLibreMap,
  collection: FeatureCollection<Polygon | MultiPolygon, FootprintProps>,
) {
  const source = map.getSource(ATLAS_FOOTPRINT_SOURCE) as GeoJSONSource | undefined;
  source?.setData(collection);
  if (typeof window !== "undefined" && process.env.NODE_ENV === "development") {
    const w = window as Window & { __atlasFootprintSetData?: number };
    w.__atlasFootprintSetData = (w.__atlasFootprintSetData ?? 0) + 1;
  }
}

export function setNeighborPins(
  map: MapLibreMap,
  features: Feature<{ type: "Point"; coordinates: [number, number] }, { n: number; id: string }>[],
) {
  const source = map.getSource(ATLAS_NEIGHBOR_SOURCE) as GeoJSONSource | undefined;
  source?.setData({ type: "FeatureCollection", features });
}

export function setSelectionFootprintLabel(
  map: MapLibreMap,
  lngLat: [number, number] | null,
  label: string | null,
) {
  const source = map.getSource(ATLAS_SELECTION_LABEL_SOURCE) as GeoJSONSource | undefined;
  if (!source) return;
  if (!lngLat || !label) {
    source.setData({ type: "FeatureCollection", features: [] });
    return;
  }
  const feature: Feature<Point, { label: string }> = {
    type: "Feature",
    geometry: { type: "Point", coordinates: lngLat },
    properties: { label },
  };
  source.setData({ type: "FeatureCollection", features: [feature] });
}

export function syncFootprintFeatureState(
  map: MapLibreMap,
  previousHover: string | null,
  nextHover: string | null,
  previousSelected: string | null,
  nextSelected: string | null,
) {
  const source = ATLAS_FOOTPRINT_SOURCE;
  if (previousHover) map.setFeatureState({ source, id: previousHover }, { hover: false });
  if (nextHover) map.setFeatureState({ source, id: nextHover }, { hover: true });
  if (previousSelected) map.setFeatureState({ source, id: previousSelected }, { selected: false });
  if (nextSelected) map.setFeatureState({ source, id: nextSelected }, { selected: true });
}