export type AtlasCamera = {
  lng: number;
  lat: number;
  zoom: number;
  pitch: number;
  bearing: number;
};

/** Default map view over Lower Manhattan. */
export const DEFAULT_ATLAS_CAMERA: AtlasCamera = {
  lng: -74.0098,
  lat: 40.7088,
  zoom: 15.15,
  pitch: 60,
  bearing: -18,
};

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
