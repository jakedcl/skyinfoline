import type { FeatureCollection, Polygon } from "geojson";
import type { AtlasPoint } from "./atlas";

export const ATLAS_COLUMNS_SOURCE = "atlas-columns";
export const ATLAS_COLUMNS_LAYER = "atlas-columns-extrusion";
export const ATLAS_BOROUGH_LAYER = "atlas-borough-labels";

const COLUMN_HALF_M = 11;

function squareFootprint(lng: number, lat: number, halfM: number): Polygon {
  const latRad = (lat * Math.PI) / 180;
  const dLat = halfM / 111_320;
  const dLng = halfM / (111_320 * Math.cos(latRad));
  const ring: [number, number][] = [
    [lng - dLng, lat - dLat],
    [lng + dLng, lat - dLat],
    [lng + dLng, lat + dLat],
    [lng - dLng, lat + dLat],
    [lng - dLng, lat - dLat],
  ];
  return { type: "Polygon", coordinates: [ring] };
}

export function atlasColumnsGeoJson(points: AtlasPoint[]): FeatureCollection<Polygon> {
  return {
    type: "FeatureCollection",
    features: points.map((point) => ({
      type: "Feature",
      id: point.id,
      geometry: squareFootprint(point.lng, point.lat, COLUMN_HALF_M),
      properties: {
        id: point.id,
        roofFt: Math.max(point.roofFt, 12),
        hasPhoto: point.hasPhoto,
      },
    })),
  };
}

/** Catalog column colors on the pale Positron basemap (photo vs no photo). */
export const COLUMN_PHOTO_COLOR = "#1d4ed8";
export const COLUMN_NO_PHOTO_COLOR = "#6b7280";