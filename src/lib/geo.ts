import type { MultiPolygon, Polygon, Position } from "geojson";

type Ring = Position[];

function pointInRing(point: Position, ring: Ring) {
  const [lon, lat] = point;
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Ray-cast point-in-polygon for Polygon or MultiPolygon (exterior rings only). */
export function pointInPolygon(point: Position, geometry: Polygon | MultiPolygon) {
  if (geometry.type === "Polygon") {
    const outer = geometry.coordinates[0];
    return outer?.length ? pointInRing(point, outer) : false;
  }
  return geometry.coordinates.some((poly) => poly[0]?.length && pointInRing(point, poly[0]));
}

function ringCentroid(ring: Ring): Position {
  let sumLon = 0;
  let sumLat = 0;
  let n = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    sumLon += ring[i][0];
    sumLat += ring[i][1];
    n++;
  }
  return n ? [sumLon / n, sumLat / n] : ring[0];
}

function offsetMeters(lon: number, lat: number, dEastM: number, dNorthM: number): Position {
  const latRad = (lat * Math.PI) / 180;
  const dLat = dNorthM / 111_320;
  const dLon = dEastM / (111_320 * Math.cos(latRad));
  return [lon + dLon, lat + dLat];
}

function inflateRing(ring: Ring, meters: number): Ring {
  if (ring.length < 4 || meters <= 0) return ring;
  const [cLon, cLat] = ringCentroid(ring);
  return ring.map(([lon, lat]) => {
    const latRad = (lat * Math.PI) / 180;
    const eastM = (lon - cLon) * 111_320 * Math.cos(latRad);
    const northM = (lat - cLat) * 111_320;
    const len = Math.hypot(eastM, northM) || 1;
    const scale = (len + meters) / len;
    return offsetMeters(cLon, cLat, eastM * scale, northM * scale);
  });
}

export function inflatePolygon(geometry: Polygon | MultiPolygon, meters: number): Polygon | MultiPolygon {
  if (geometry.type === "Polygon") {
    return {
      type: "Polygon",
      coordinates: geometry.coordinates.map((ring, index) => (index === 0 ? inflateRing(ring, meters) : ring)),
    };
  }
  return {
    type: "MultiPolygon",
    coordinates: geometry.coordinates.map((poly) =>
      poly.map((ring, index) => (index === 0 ? inflateRing(ring, meters) : ring)),
    ),
  };
}