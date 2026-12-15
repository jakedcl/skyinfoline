import type { ExpressionSpecification, Map as MapLibreMap } from "maplibre-gl";
import type { FeatureCollection, Point, Polygon } from "geojson";
import {
  ATLAS_BOROUGH_LAYER,
  ATLAS_COLUMNS_LAYER,
  ATLAS_COLUMNS_SOURCE,
  COLUMN_NO_PHOTO_COLOR,
  COLUMN_PHOTO_COLOR,
} from "./atlas-columns";

export function columnHeightExpression(exaggeration: number): ExpressionSpecification {
  const ex = exaggeration;
  return [
    "interpolate",
    ["linear"],
    ["zoom"],
    9,
    ["*", ["get", "roofFt"], ex],
    13,
    ["*", ["get", "roofFt"], ex],
    14,
    ["get", "roofFt"],
  ];
}

export const columnOpacityExpression: ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["zoom"],
  9,
  0.9,
  12.5,
  0.82,
  13.4,
  0.45,
  14,
  0,
];

export const columnColorExpression: ExpressionSpecification = [
  "case",
  ["boolean", ["get", "hasPhoto"], false],
  COLUMN_PHOTO_COLOR,
  COLUMN_NO_PHOTO_COLOR,
];

export const columnColorWithFilterExpression: ExpressionSpecification = [
  "case",
  ["boolean", ["feature-state", "dimmed"], false],
  "#b8bcc4",
  columnColorExpression,
];

export function columnHeightWithFilterExpression(exaggeration: number): ExpressionSpecification {
  const base = columnHeightExpression(exaggeration);
  return [
    "case",
    ["boolean", ["feature-state", "dimmed"], false],
    ["*", base, 0.35],
    base,
  ];
}

export const columnOpacityWithFilterExpression: ExpressionSpecification = [
  "case",
  ["boolean", ["feature-state", "dimmed"], false],
  0.28,
  columnOpacityExpression,
];

export function addAtlasColumnLayer(
  map: MapLibreMap,
  data: FeatureCollection<Polygon>,
  exaggeration: number,
) {
  if (map.getSource(ATLAS_COLUMNS_SOURCE)) return;
  map.addSource(ATLAS_COLUMNS_SOURCE, { type: "geojson", data, promoteId: "id" });
  map.addLayer({
    id: ATLAS_COLUMNS_LAYER,
    source: ATLAS_COLUMNS_SOURCE,
    type: "fill-extrusion",
    maxzoom: 14.01,
    paint: {
      "fill-extrusion-color": columnColorWithFilterExpression,
      "fill-extrusion-height": columnHeightWithFilterExpression(exaggeration),
      "fill-extrusion-base": 0,
      "fill-extrusion-opacity": columnOpacityWithFilterExpression,
      "fill-extrusion-vertical-gradient": true,
    },
  });
}

export function updateAtlasColumnExaggeration(map: MapLibreMap, exaggeration: number) {
  if (!map.getLayer(ATLAS_COLUMNS_LAYER)) return;
  map.setPaintProperty(ATLAS_COLUMNS_LAYER, "fill-extrusion-height", columnHeightWithFilterExpression(exaggeration));
}

export function addAtlasBoroughLabels(map: MapLibreMap, labels: FeatureCollection<Point>) {
  if (map.getSource("atlas-boroughs")) return;
  map.addSource("atlas-boroughs", { type: "geojson", data: labels });
  map.addLayer({
    id: ATLAS_BOROUGH_LAYER,
    source: "atlas-boroughs",
    type: "symbol",
    minzoom: 8.5,
    maxzoom: 12.6,
    layout: {
      "text-field": ["concat", ["get", "name"], "\n", ["to-string", ["get", "count"]]],
      "text-font": ["Noto Sans Bold"],
      "text-size": ["interpolate", ["linear"], ["zoom"], 9, 13, 11.5, 17],
      "text-line-height": 1.25,
      "text-anchor": "center",
      "text-allow-overlap": true,
      "text-ignore-placement": true,
    },
    paint: {
      "text-color": "#111827",
      "text-halo-color": "rgba(255,255,255,0.92)",
      "text-halo-width": 2.2,
      "text-opacity": ["interpolate", ["linear"], ["zoom"], 12.4, 1, 12.7, 0],
    },
  });
}

export function boroughNameAt(
  map: MapLibreMap,
  lngLat: [number, number],
): string | null {
  if (!map.getLayer(ATLAS_BOROUGH_LAYER)) return null;
  const point = map.project(lngLat);
  const features = map.queryRenderedFeatures([point.x, point.y], { layers: [ATLAS_BOROUGH_LAYER] });
  const name = features[0]?.properties?.name;
  return typeof name === "string" ? name : null;
}