import type { AtlasCamera } from "./atlas-camera";
import type { Map as MapLibreMap } from "maplibre-gl";

export type LngLatBounds = {
  west: number;
  south: number;
  east: number;
  north: number;
};

export function pointInLngLatBounds(lng: number, lat: number, bounds: LngLatBounds) {
  return lng >= bounds.west && lng <= bounds.east && lat >= bounds.south && lat <= bounds.north;
}

/** Geographic bounds of the map canvas (correct for pitch and bearing). */
export function boundsFromMap(map: MapLibreMap): LngLatBounds {
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  const points = [
    map.unproject([0, 0]),
    map.unproject([w, 0]),
    map.unproject([w, h]),
    map.unproject([0, h]),
  ];
  let west = points[0].lng;
  let east = points[0].lng;
  let south = points[0].lat;
  let north = points[0].lat;
  for (const { lng, lat } of points) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return { west, south, east, north };
}

/** SSR fallback: approximate visible bounds from camera (sidebar reduces map width on desktop). */
export function boundsForCameraViewport(
  camera: AtlasCamera,
  mapWidthPx: number,
  mapHeightPx: number,
): LngLatBounds {
  const scale = 256 * 2 ** camera.zoom;
  const latRad = (camera.lat * Math.PI) / 180;
  const metersPerPx = (40075016.686 * Math.cos(latRad)) / scale;

  const pitchRad = (camera.pitch * Math.PI) / 180;
  const viewMeters = mapHeightPx * metersPerPx;
  const groundSpan = viewMeters * Math.cos(pitchRad) * 0.55;
  const latSpan = groundSpan / 111_320;
  const lngSpan = (mapWidthPx * metersPerPx) / (111_320 * Math.cos(latRad));

  return {
    west: camera.lng - lngSpan,
    east: camera.lng + lngSpan,
    south: camera.lat - latSpan,
    north: camera.lat + latSpan,
  };
}