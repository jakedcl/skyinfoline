import type { AtlasPointsPayload } from "@/lib/atlas";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";

let pointsPromise: Promise<AtlasPointsPayload> | null = null;
let outlinesPromise: Promise<FeatureCollection<Polygon | MultiPolygon>> | null = null;

export function loadAtlasPointsPayload() {
  if (!pointsPromise) {
    pointsPromise = fetch("/data/points.json").then((response) => {
      if (!response.ok) throw new Error("points");
      return response.json() as Promise<AtlasPointsPayload>;
    });
  }
  return pointsPromise;
}

export function loadAtlasOutlines() {
  if (!outlinesPromise) {
    outlinesPromise = fetch("/data/outlines.json").then((response) => {
      if (!response.ok) throw new Error("outlines");
      return response.json() as Promise<FeatureCollection<Polygon | MultiPolygon>>;
    });
  }
  return outlinesPromise;
}