import { atlasPoints } from "./atlas";
import type { AtlasCamera } from "./atlas-camera";
import { DEFAULT_ATLAS_CAMERA, parseAtlasCamera } from "./atlas-camera";
import { atlasListBuildingFromPoint } from "./atlas-home-map-data";
import { boroughs } from "./presentation";
import { publicBuildings } from "./catalog";
import type { BuildingSummary } from "./types";

export type AtlasListBuilding = BuildingSummary & { photoUrl: string | null };

/** Street-level camera for a selected building (matches in-app list / pin fly). */
function atlasStreetCameraForBuilding(id: string): AtlasCamera | null {
  const point = atlasPointsPayload().points.find((item) => item.id === id);
  if (!point) return null;
  return {
    lng: point.lng,
    lat: point.lat,
    zoom: 16,
    pitch: DEFAULT_ATLAS_CAMERA.pitch,
    bearing: DEFAULT_ATLAS_CAMERA.bearing,
  };
}

export function resolveAtlasHomeCamera(atParam: string | undefined, selId?: string | null) {
  const parsed = parseAtlasCamera(atParam);
  if (parsed) return parsed;
  if (selId) return atlasStreetCameraForBuilding(selId) ?? DEFAULT_ATLAS_CAMERA;
  return DEFAULT_ATLAS_CAMERA;
}

function atlasPointsPayload() {
  return atlasPoints();
}

export function atlasHomeStaticFallback() {
  const { points } = atlasPointsPayload();
  const boroughCounts = boroughs.map((name) => ({
    name,
    count: publicBuildings.filter((building) => building.borough === name).length,
  }));
  const tallest = [...points]
    .filter((point) => point.roofFt > 0)
    .sort((a, b) => b.roofFt - a.roofFt)
    .slice(0, 12)
    .map((point) => atlasListBuildingFromPoint(point));
  return { totalCount: publicBuildings.length, locatedCount: points.length, boroughCounts, tallest };
}
