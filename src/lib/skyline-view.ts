import type { AtlasPoint } from "./atlas";

export type Viewpoint = { lng: number; lat: number };
export type SkylineTarget = AtlasPoint & { bearing: number; distance: number; elevation: number };
export type Alignment = { x: number; y: number; bearing: number; elevation: number };

const RAD = Math.PI / 180;
export const DEFAULT_VIEWPOINT = { lng: -73.9973, lat: 40.7009 };
export const DEFAULT_BEARING = 303;
export const DEFAULT_FOV = 60;

export function wrap(degrees: number) { return ((degrees % 360) + 360) % 360; }
export function angleDifference(a: number, b: number) { return ((a - b + 540) % 360) - 180; }

export function destination(from: Viewpoint, bearing: number, distanceMeters: number): [number, number] {
  const east = Math.sin(bearing * RAD) * distanceMeters;
  const north = Math.cos(bearing * RAD) * distanceMeters;
  return [from.lng + east / (111_320 * Math.cos(from.lat * RAD)), from.lat + north / 111_320];
}

/** Approximate local ENU projection is more than sufficient within the NYC viewing radius. */
export function targetFrom(view: Viewpoint, point: AtlasPoint, eyeHeight = 1.7): SkylineTarget {
  const east = (point.lng - view.lng) * 111_320 * Math.cos(((point.lat + view.lat) / 2) * RAD);
  const north = (point.lat - view.lat) * 111_320;
  const distance = Math.hypot(east, north);
  return {
    ...point,
    bearing: wrap(Math.atan2(east, north) / RAD),
    distance,
    // Both positions are assumed at similar ground elevation. This is only a guide,
    // especially for inland viewpoints and unknown roof heights.
    elevation: Math.atan2(point.roofFt * 0.3048 - eyeHeight, distance) / RAD,
  };
}

export function projectTarget(target: Pick<SkylineTarget, "bearing" | "elevation">, bearing: number, pitch: number, fov: number, aspect: number) {
  const horizontal = angleDifference(target.bearing, bearing) * RAD;
  const vertical = (target.elevation - pitch) * RAD;
  const scale = Math.tan((fov * RAD) / 2);
  return {
    x: 0.5 + Math.tan(horizontal) / (2 * scale),
    y: 0.5 - Math.tan(vertical) * aspect / (2 * scale),
  };
}

export function bearingForAnchor(anchor: Alignment, fov: number) {
  return wrap(anchor.bearing - Math.atan(2 * (anchor.x - 0.5) * Math.tan(fov * RAD / 2)) / RAD);
}

export function pitchForAnchor(anchor: Alignment, fov: number, aspect: number) {
  return anchor.elevation + Math.atan(2 * (anchor.y - 0.5) * Math.tan(fov * RAD / 2) / aspect) / RAD;
}

/** Solve horizontal field of view from two manually identified points. */
export function calibrate(anchors: Alignment[], currentFov: number, aspect: number) {
  const first = anchors[0];
  if (!first) return null;
  let fov = currentFov;
  if (anchors.length > 1) {
    const second = anchors[1];
    let best = Infinity;
    for (let candidate = 25; candidate <= 100; candidate += 0.25) {
      const bearing = bearingForAnchor(first, candidate);
      const projected = projectTarget(second, bearing, 0, candidate, aspect);
      const error = Math.abs(projected.x - second.x);
      if (error < best) { best = error; fov = candidate; }
    }
  }
  return { fov, bearing: bearingForAnchor(first, fov), pitch: pitchForAnchor(first, fov, aspect) };
}

export function skylineCandidates(points: AtlasPoint[], view: Viewpoint) {
  return points.filter(point => point.statusGroup === "standing" && point.roofFt >= 100)
    .map(point => targetFrom(view, point))
    .filter(point => point.distance >= 80 && point.distance <= 25_000)
    .sort((a, b) => (b.roofFt / Math.max(b.distance, 250)) - (a.roofFt / Math.max(a.distance, 250)) || b.fame - a.fame);
}
