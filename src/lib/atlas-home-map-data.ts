import type { FeatureCollection, Point } from "geojson";
import type { AtlasPoint } from "./atlas";
import type { AtlasListBuilding } from "./atlas-home-data";
import { boroughs } from "./presentation";
import type { CatalogMarkers } from "./types";

const BOROUGH_CENTERS: Record<string, [number, number]> = {
  Manhattan: [-73.9712, 40.7765],
  Brooklyn: [-73.9496, 40.6471],
  Queens: [-73.7949, 40.7282],
  Bronx: [-73.8648, 40.8476],
  "Staten Island": [-74.1502, 40.5795],
};

export function atlasListBuildingFromPoint(point: AtlasPoint): AtlasListBuilding {
  return {
    id: point.id,
    name: point.name,
    borough: point.borough ?? "",
    address: point.address,
    status: point.status,
    year: point.year,
    type: point.type,
    alias: point.alias,
    photoUrl: point.photoUrl,
  };
}

export function summariesByIdFromPoints(points: AtlasPoint[]) {
  return Object.fromEntries(points.map((point) => [point.id, atlasListBuildingFromPoint(point)]));
}

export function markersGeoJsonFromPoints(points: AtlasPoint[]): CatalogMarkers {
  return {
    type: "FeatureCollection",
    features: points.map((point) => ({
      type: "Feature",
      id: point.id,
      geometry: { type: "Point", coordinates: [point.lng, point.lat] },
      properties: {
        id: point.id,
        name: point.name,
        status: point.status,
        tier: point.tier,
        h: point.roofFt,
      },
    })),
  };
}

export function boroughLabelGeoJsonFromPoints(points: AtlasPoint[]): FeatureCollection<Point> {
  const tallied = new Map<string, number>();
  for (const point of points) {
    if (point.borough) tallied.set(point.borough, (tallied.get(point.borough) ?? 0) + 1);
  }
  return {
    type: "FeatureCollection",
    features: boroughs.map((name) => {
      const center = BOROUGH_CENTERS[name];
      return {
        type: "Feature",
        geometry: { type: "Point", coordinates: center },
        properties: { name, count: tallied.get(name) ?? 0 },
      };
    }),
  };
}