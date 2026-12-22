import type { FeatureCollection, Point } from "geojson";
import { atlasPoints } from "./atlas";
import type { AtlasCamera } from "./atlas-camera";
import { DEFAULT_ATLAS_CAMERA, parseAtlasCamera } from "./atlas-camera";
import { boundsForCameraViewport, pointInLngLatBounds } from "./atlas-viewport";
import { atlasListBuildingFromPoint } from "./atlas-home-map-data";
import { boroughs } from "./presentation";
import { getBuilding, getBuildingPhotos, getLocation, markersFor, publicBuildings, summarize } from "./catalog";
import type { BuildingSummary, CatalogMarkers } from "./types";

const BOROUGH_CENTERS: Record<string, [number, number]> = {
  Manhattan: [-73.9712, 40.7765],
  Brooklyn: [-73.9496, 40.6471],
  Queens: [-73.7949, 40.7282],
  Bronx: [-73.8648, 40.8476],
  "Staten Island": [-74.1502, 40.5795],
};

/** Desktop: list column ~22rem; map uses the rest at 1440×900 below the 56px header. */
export type AtlasHomeViewport = {
  mapWidthPx: number;
  mapHeightPx: number;
};

const DESKTOP_MAP_VIEWPORT: AtlasHomeViewport = { mapWidthPx: 1088, mapHeightPx: 844 };

export type AtlasListBuilding = BuildingSummary & { photoUrl: string | null };

/** Street-level camera for a selected building (matches in-app list / pin fly). */
export function atlasStreetCameraForBuilding(id: string): AtlasCamera | null {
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

export function atlasPointsPayload() {
  return atlasPoints();
}

function withLeadPhoto(summary: BuildingSummary): AtlasListBuilding {
  const photos = getBuildingPhotos(summary.id);
  return { ...summary, photoUrl: photos[0]?.path ?? null };
}

export function buildingsInAtlasViewport(
  atParam: string | undefined,
  viewport: AtlasHomeViewport = DESKTOP_MAP_VIEWPORT,
  selId?: string | null,
) {
  const camera = resolveAtlasHomeCamera(atParam, selId);
  const bounds = boundsForCameraViewport(camera, viewport.mapWidthPx, viewport.mapHeightPx);
  const { points } = atlasPointsPayload();
  const buildings: AtlasListBuilding[] = [];
  for (const point of points) {
    if (!pointInLngLatBounds(point.lng, point.lat, bounds)) continue;
    const record = getBuilding(point.id);
    if (record) buildings.push(withLeadPhoto(summarize(record)));
  }
  buildings.sort((a, b) => a.name.localeCompare(b.name, "en-US"));
  return { camera, bounds, count: buildings.length, buildings };
}

export function atlasCatalogMarkers(): CatalogMarkers {
  const withPoint = publicBuildings.filter((record) => {
    const { point } = getLocation(record);
    return point && Number.isFinite(point.lon) && Number.isFinite(point.lat);
  });
  return markersFor(withPoint);
}

export function allLocatedSummaries(): AtlasListBuilding[] {
  const items: AtlasListBuilding[] = [];
  for (const point of atlasPointsPayload().points) {
    const record = getBuilding(point.id);
    if (record) items.push(withLeadPhoto(summarize(record)));
  }
  return items;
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

export function boroughLabelGeoJson(): FeatureCollection<Point> {
  const tallied = new Map<string, number>();
  for (const point of atlasPointsPayload().points) {
    const borough = getBuilding(point.id)?.borough;
    if (borough) tallied.set(borough, (tallied.get(borough) ?? 0) + 1);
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