export type AtlasCamera = {
  lng: number;
  lat: number;
  zoom: number;
  pitch: number;
  bearing: number;
};

/** Citywide tilted view of the five boroughs (light theme). */
export const DEFAULT_ATLAS_CAMERA: AtlasCamera = {
  lng: -73.969,
  lat: 40.682,
  zoom: 10.15,
  pitch: 52,
  bearing: -8,
};

const BOROUGH_CAMERAS: Record<string, AtlasCamera> = {
  Manhattan: { lng: -73.971, lat: 40.776, zoom: 12.4, pitch: 55, bearing: -15 },
  Brooklyn: { lng: -73.95, lat: 40.645, zoom: 12.2, pitch: 55, bearing: 10 },
  Queens: { lng: -73.82, lat: 40.712, zoom: 12.1, pitch: 55, bearing: 0 },
  Bronx: { lng: -73.865, lat: 40.848, zoom: 12.1, pitch: 55, bearing: -5 },
  "Staten Island": { lng: -74.148, lat: 40.579, zoom: 11.8, pitch: 55, bearing: 20 },
};

export function boroughFlyCamera(borough: string): AtlasCamera | null {
  return BOROUGH_CAMERAS[borough] ?? null;
}

export function parseAtlasCamera(raw: string | null | undefined): AtlasCamera | null {
  if (!raw?.trim()) return null;
  const parts = raw.split(",").map((piece) => Number.parseFloat(piece.trim()));
  if (parts.length < 3 || parts.slice(0, 3).some((n) => !Number.isFinite(n))) return null;
  return {
    lng: parts[0],
    lat: parts[1],
    zoom: parts[2],
    pitch: Number.isFinite(parts[3]) ? parts[3] : DEFAULT_ATLAS_CAMERA.pitch,
    bearing: Number.isFinite(parts[4]) ? parts[4] : DEFAULT_ATLAS_CAMERA.bearing,
  };
}

export function serializeAtlasCamera(camera: AtlasCamera) {
  const round = (n: number, digits: number) => Number(n.toFixed(digits));
  return [
    round(camera.lng, 5),
    round(camera.lat, 5),
    round(camera.zoom, 2),
    Math.round(camera.pitch),
    Math.round(camera.bearing),
  ].join(",");
}

/** Web-Mercator viewport bounds (accounts for pitch by scaling the lat span). */
export function boundsForCamera(
  camera: AtlasCamera,
  widthPx: number,
  heightPx: number,
): { west: number; south: number; east: number; north: number } {
  const scale = 256 * 2 ** camera.zoom;
  const lngSpan = (360 / scale) * widthPx * 0.5;
  const latRad = (camera.lat * Math.PI) / 180;
  const latSpan =
    ((360 / scale) * heightPx * 0.5) / Math.cos(latRad) *
    (1 + Math.min(camera.pitch, 60) / 90);
  return {
    west: camera.lng - lngSpan,
    east: camera.lng + lngSpan,
    south: camera.lat - latSpan,
    north: camera.lat + latSpan,
  };
}

export function pointInBounds(lng: number, lat: number, bounds: ReturnType<typeof boundsForCamera>) {
  return lng >= bounds.west && lng <= bounds.east && lat >= bounds.south && lat <= bounds.north;
}