import type { FeatureCollection, Point } from "geojson";
import { atlasPoints } from "./atlas";
import { boundsForCamera, DEFAULT_ATLAS_CAMERA, parseAtlasCamera, pointInBounds } from "./atlas-camera";
import { boroughs } from "./presentation";
import { getBuilding, getLocation, markersFor, publicBuildings, summarize } from "./catalog";
import type { BuildingSummary, CatalogMarkers } from "./types";

const BOROUGH_CENTERS: Record<string, [number, number]> = {
  Manhattan: [-73.9712, 40.7765],
  Brooklyn: [-73.9496, 40.6471],
  Queens: [-73.7949, 40.7282],
  Bronx: [-73.8648, 40.8476],
  "Staten Island": [-74.1502, 40.5795],
};

export type AtlasHomeViewport = {
  widthPx: number;
  heightPx: number;
};

const DEFAULT_VIEWPORT: AtlasHomeViewport = { widthPx: 1120, heightPx: 844 };

export function resolveAtlasHomeCamera(atParam: string | undefined) {
  return parseAtlasCamera(atParam) ?? DEFAULT_ATLAS_CAMERA;
}

export function atlasPointsPayload() {
  return atlasPoints();
}

export function buildingsInAtlasViewport(
  atParam: string | undefined,
  viewport: AtlasHomeViewport = DEFAULT_VIEWPORT,
) {
  const camera = resolveAtlasHomeCamera(atParam);
  const bounds = boundsForCamera(camera, viewport.widthPx, viewport.heightPx);
  const { points } = atlasPointsPayload();
  const visibleIds = points
    .filter((point) => pointInBounds(point.lng, point.lat, bounds))
    .map((point) => point.id);
  const buildings: BuildingSummary[] = [];
  for (const id of visibleIds) {
    const record = getBuilding(id);
    if (record) buildings.push(summarize(record));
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

export function allLocatedSummaries(): BuildingSummary[] {
  const items: BuildingSummary[] = [];
  for (const point of atlasPointsPayload().points) {
    const record = getBuilding(point.id);
    if (record) items.push(summarize(record));
  }
  return items;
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