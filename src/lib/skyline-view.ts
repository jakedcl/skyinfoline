/** Viewpoint math for /skyline-view: directions, the shared URL, phone sensors and label placement. */

export type Viewpoint = { lng: number; lat: number };

/**
 * How the skyline is laid out on screen. Directions run evenly across the width, so turning
 * slides the whole scene sideways without changing its shape.
 */
export type Frame = {
  width: number;
  height: number;
  /** Direction at the middle of the screen, in degrees from north. */
  bearing: number;
  /** Pixels from the top to eye level. */
  horizon: number;
  /** Pixels per degree. */
  scale: number;
};

const RAD = Math.PI / 180;
export const DEFAULT_VIEWPOINT: Viewpoint = { lng: -73.9973, lat: 40.7009 };
/** Lower Manhattan with the Brooklyn Bridge beside it. */
export const DEFAULT_BEARING = 322;
export const MIN_FOV = 12;
export const MAX_FOV = 110;

export const SPOTS: { name: string; view: Viewpoint; bearing: number }[] = [
  { name: "Brooklyn Bridge Park", view: DEFAULT_VIEWPOINT, bearing: DEFAULT_BEARING },
  { name: "Gantry Plaza", view: { lng: -73.9592, lat: 40.7471 }, bearing: 270 },
  { name: "Weehawken", view: { lng: -74.0159, lat: 40.7716 }, bearing: 128 },
  { name: "Exchange Place", view: { lng: -74.0325, lat: 40.7167 }, bearing: 100 },
  { name: "St. George", view: { lng: -74.0764, lat: 40.6468 }, bearing: 36 },
];

export function wrap(degrees: number) { return ((degrees % 360) + 360) % 360; }
export function angleDifference(a: number, b: number) { return wrap(a - b + 180) - 180; }
export function clamp(value: number, low: number, high: number) { return Math.min(high, Math.max(low, value)); }

export function inNewYork(view: Viewpoint) {
  return view.lat > 40.45 && view.lat < 40.95 && view.lng > -74.4 && view.lng < -73.6;
}

/** Local flat projection, accurate enough within the viewing radius. */
export function metersFrom(view: Viewpoint, lng: number, lat: number) {
  return {
    east: (lng - view.lng) * 111_320 * Math.cos((lat + view.lat) / 2 * RAD),
    north: (lat - view.lat) * 111_320,
  };
}

export function bearingTo(view: Viewpoint, lng: number, lat: number) {
  const { east, north } = metersFrom(view, lng, lat);
  return wrap(Math.atan2(east, north) / RAD);
}

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export function compassName(bearing: number) { return COMPASS[Math.round(wrap(bearing) / 45) % 8]; }

export function screenX(frame: Frame, azimuth: number) {
  return frame.width / 2 + angleDifference(azimuth, frame.bearing) * frame.scale;
}
/** `slope` is height divided by distance. */
export function screenY(frame: Frame, slope: number) { return frame.horizon - slope * frame.scale / RAD; }

type Query = Record<string, string | string[] | undefined>;

/** `fov` and `pitch` stay null unless the link set them, so the page can fit them to the screen. */
export function readView(query: Query) {
  const number = (key: string) => {
    const raw = query[key];
    return typeof raw === "string" && raw.trim() && Number.isFinite(Number(raw)) ? Number(raw) : null;
  };
  const lat = number("lat"), lng = number("lng"), bearing = number("bearing"), fov = number("fov"), pitch = number("pitch");
  const view = lat !== null && lng !== null && inNewYork({ lat, lng }) ? { lat, lng } : null;
  return {
    view: view ?? DEFAULT_VIEWPOINT,
    bearing: bearing === null ? DEFAULT_BEARING : wrap(bearing),
    fov: fov !== null && fov >= MIN_FOV && fov <= MAX_FOV ? fov : null,
    pitch: pitch !== null && pitch >= -15 && pitch <= 60 ? pitch : null,
  };
}

export type Tower = { lng: number; lat: number; roofFt: number };

/** Tallest catalog roof in each 2 degree slice around a viewpoint, as height over distance. */
export function horizonAround(view: Viewpoint, towers: Tower[]) {
  const slices = new Float32Array(180);
  for (const tower of towers) {
    if (!tower.roofFt) continue;
    const { east, north } = metersFrom(view, tower.lng, tower.lat);
    const distance = Math.hypot(east, north);
    if (distance < 60 || distance > 16_000) continue;
    const slice = Math.floor(wrap(Math.atan2(east, north) / RAD) / 2) % 180;
    slices[slice] = Math.max(slices[slice], tower.roofFt * 0.3048 / distance);
  }
  return slices;
}

/** How much skyline there is within 30 degrees of a direction. */
function skylineToward(horizon: Float32Array, bearing: number) {
  let total = 0;
  for (let offset = -15; offset <= 15; offset++) {
    total += Math.min(horizon[Math.floor(wrap(bearing + offset * 2) / 2) % 180], 1) * (1 - Math.abs(offset) / 20);
  }
  return total;
}

/** The direction with the most skyline, or the current one if it is already a good view. */
export function bestBearing(horizon: Float32Array, current: number | null) {
  let best = 0, most = -1;
  for (let bearing = 0; bearing < 360; bearing += 5) {
    const total = skylineToward(horizon, bearing);
    if (total > most) { most = total; best = bearing; }
  }
  return current !== null && skylineToward(horizon, current) > most * 0.75 ? current : best;
}

/** Zoom that makes the tallest tower ahead about `room` pixels high, within limits that suit the screen. */
export function fittingFov(horizon: Float32Array, bearing: number, width: number, room: number) {
  const widest = width < 700 ? 42 : 64;
  let tallest = 0;
  for (let offset = -10; offset <= 10; offset++) tallest = Math.max(tallest, horizon[Math.floor(wrap(bearing + offset * 2) / 2) % 180]);
  return tallest ? clamp(width * tallest / RAD / room, 16, widest) : widest;
}

/** Where a phone's back camera points, or null when the phone gives no true compass direction. */
export function cameraPose(sensor: { alpha: number | null; beta: number | null; gamma: number | null; absolute: boolean; compass?: number }) {
  if (sensor.beta === null || sensor.gamma === null) return null;
  const a = (sensor.alpha ?? 0) * RAD, b = sensor.beta * RAD, g = sensor.gamma * RAD;
  const east = -(Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g));
  const north = -(Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g));
  const pitch = Math.asin(clamp(-Math.cos(b) * Math.cos(g), -1, 1)) / RAD;
  // iPhones report a compass heading separately; alpha there starts from an arbitrary direction.
  if (typeof sensor.compass === "number" && Number.isFinite(sensor.compass)) return { bearing: wrap(sensor.compass), pitch };
  if (!sensor.absolute || sensor.alpha === null) return null;
  return { bearing: wrap(Math.atan2(east, north) / RAD), pitch };
}

/** Width of the live picture in degrees, after it is cropped to fill the stage. */
export function cameraFov(videoWidth: number, videoHeight: number, width: number, height: number) {
  if (!videoWidth || !videoHeight || !width || !height) return 50;
  const shown = width / Math.max(width / videoWidth, height / videoHeight);
  // Most phone main cameras cover about 65 degrees along the long side.
  return 2 * Math.atan(Math.tan(32.5 * RAD) * shown / Math.max(videoWidth, videoHeight)) / RAD;
}

export type LabelTarget = {
  id: string;
  /** Tells apart the towers of one bridge. */
  key?: string;
  /** How much of it shows, in degrees across and height over distance. Left out when unknown. */
  shows?: { wide: number; high: number };
  azimuth: number; slope: number; text: string; score: number };
export type PlacedLabel = LabelTarget & {
  /** Pixels between the roof and the bottom of the label. */
  lift: number;
  width: number;
};

export const LABEL_HEIGHT = 32;
const STEP = LABEL_HEIGHT + 7;

/**
 * Place labels so none overlap, the most prominent first. Labels that don't fit are left out
 * and appear when zooming in. Nothing here depends on the direction faced, so labels
 * stay put on their towers while turning.
 */
export function placeLabels(targets: LabelTarget[], scale: number, rows: number, measure: (text: string) => number, pinned: string | null): PlacedLabel[] {
  const boxes: { azimuth: number; half: number; top: number; bottom: number }[] = [];
  const placed: PlacedLabel[] = [];
  const free = (azimuth: number, half: number, top: number, bottom: number) => boxes.every((box) =>
    Math.abs(angleDifference(azimuth, box.azimuth)) * scale >= half + box.half + 5 || bottom <= box.top - 5 || top >= box.bottom + 5);
  const order = [...targets].sort((a, b) => Number(b.id === pinned) - Number(a.id === pinned) || b.score - a.score);
  for (const target of order) {
    const width = Math.ceil(measure(target.text));
    const roof = -target.slope * scale / RAD;
    for (let row = 0; row < rows; row++) {
      const lift = 14 + row * STEP;
      const bottom = roof - lift;
      if (!free(target.azimuth, width / 2, bottom - LABEL_HEIGHT, bottom) || !free(target.azimuth, 1, bottom, roof)) continue;
      boxes.push({ azimuth: target.azimuth, half: width / 2, top: bottom - LABEL_HEIGHT, bottom }, { azimuth: target.azimuth, half: 1, top: bottom, bottom: roof });
      placed.push({ ...target, lift, width });
      break;
    }
  }
  return placed.sort((a, b) => a.azimuth - b.azimuth);
}
