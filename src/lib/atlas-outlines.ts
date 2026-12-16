import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { getOutlines, getBuilding, hiddenRepeats, publicBuildings } from "./catalog";
import { atlasPoints } from "./atlas";

const FEET_TO_METERS = 0.3048;

export const ATLAS_OUTLINES_SOURCE = "atlas-catalog-outlines";

export type AtlasOutlineFeatureProps = {
  id: string;
  roofM: number;
  hasCatalogOutline: true;
};

function roofMeters(id: string, fallbackFt: number) {
  const record = getBuilding(id);
  const roof = record?.measurements?.heights?.find(
    (height) =>
      height.type === "roof" &&
      height.unit === "ft" &&
      height.condition === "observed" &&
      height.reference === "lowest_building_ground" &&
      height.value > 0,
  );
  const feet = roof?.value ?? fallbackFt;
  return Math.max(Math.round(feet * FEET_TO_METERS * 10) / 10, 3);
}

/** Single footprint geometry for map selection (first outline, or MultiPolygon when several parts). */
export function catalogOutlineGeometryFor(id: string): Polygon | MultiPolygon | null {
  const outlines = getOutlines(id);
  if (!outlines?.features.length) return null;
  const parts: Polygon[] = [];
  for (const feature of outlines.features) {
    const geometry = feature.geometry;
    if (geometry.type === "Polygon") parts.push(geometry);
    else if (geometry.type === "MultiPolygon") {
      for (const rings of geometry.coordinates) {
        parts.push({ type: "Polygon", coordinates: rings });
      }
    }
  }
  if (!parts.length) return null;
  if (parts.length === 1) return parts[0];
  return { type: "MultiPolygon", coordinates: parts.map((poly) => poly.coordinates) };
}

export function atlasCatalogOutlines(): FeatureCollection<Polygon | MultiPolygon, AtlasOutlineFeatureProps> {
  const pointRoof = new Map(atlasPoints().points.map((point) => [point.id, point.roofFt]));
  const features: Feature<Polygon | MultiPolygon, AtlasOutlineFeatureProps>[] = [];

  for (const record of publicBuildings) {
    if (hiddenRepeats.has(record.id)) continue;
    const outlines = getOutlines(record.id);
    if (!outlines?.features.length) continue;
    const roofM = roofMeters(record.id, pointRoof.get(record.id) ?? 12);
    for (const outline of outlines.features) {
      features.push({
        type: "Feature",
        id: record.id,
        geometry: outline.geometry,
        properties: { id: record.id, roofM, hasCatalogOutline: true as const },
      });
    }
  }

  return { type: "FeatureCollection", features };
}