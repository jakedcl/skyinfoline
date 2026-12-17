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
  const center = map.getCenter();
  if (!w || !h) {
    return { west: center.lng, east: center.lng, south: center.lat, north: center.lat };
  }

  const alongBottom = [
    map.unproject([0, h]),
    map.unproject([w / 4, h]),
    map.unproject([w / 2, h]),
    map.unproject([(3 * w) / 4, h]),
    map.unproject([w, h]),
  ];

  let west = alongBottom[0].lng;
  let east = alongBottom[0].lng;
  let south = alongBottom[0].lat;
  for (const { lng, lat } of alongBottom) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
  }

  const foregroundSpan = Math.max(0.000_01, center.lat - south);
  let north = center.lat + foregroundSpan;

  const pitch = map.getPitch();
  if (pitch <= 8) {
    const frame = [
      map.unproject([0, 0]),
      map.unproject([w, 0]),
      map.unproject([w, h]),
      map.unproject([0, h]),
    ];
    for (const { lng, lat } of frame) {
      west = Math.min(west, lng);
      east = Math.max(east, lng);
      north = Math.max(north, lat);
      south = Math.min(south, lat);
    }
  } else {
    const horizonNorth = Math.max(
      map.unproject([0, 0]).lat,
      map.unproject([w / 2, 0]).lat,
      map.unproject([w, 0]).lat,
    );
    north = Math.min(north, horizonNorth);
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
    north: camera.lat + latSpan * 0.55,
  };
}