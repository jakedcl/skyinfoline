import type { ExpressionSpecification } from "maplibre-gl";
import { shapeLinks } from "./shape-links";

// Reviewed against nyc-buildings-3d.pmtiles. Heights in the tiles are meters.
// The low parts of the Brooklyn development share a bid with the tower.
export const BROOKLYN_TOWER = "nyc-d6b1f17f-3f23-52df-87d9-d27f8f21beab";
const towers = [
  { bid: "way:1229206093", id: BROOKLYN_TOWER, minHeight: 100, lon: -73.982278, lat: 40.690562 },
  { bid: "bin:1025451", id: "nyc-698c572c-58c4-5aa6-a083-7d6e47a839fb", minHeight: 0, lon: -73.983718, lat: 40.766564 },
  { bid: "way:261504064", id: "nyc-5bddf395-346b-53da-a59a-b900b9635246", minHeight: 0, lon: -73.977556, lat: 40.764815 },
];

export function towerPoint(id: string) {
  const tower = towers.find((item) => item.id === id);
  if (!tower) return null;
  return { lon: tower.lon, lat: tower.lat, method: "map_tile_interior", accuracy_m: null, as_of: null };
}

export function mapFeatureId(properties: Record<string, unknown>) {
  const tower = towers.find((item) => item.bid === properties.bid && Number(properties.h ?? 0) >= item.minHeight);
  const id = tower?.id ?? properties.cid ?? shapeLinks[String(properties.bid)] ?? properties.id;
  return typeof id === "string" ? id : null;
}

// Apply the same rules in MapLibre paint expressions and source queries.
export const catalogIdExpression = towers.reduceRight<ExpressionSpecification>(
  (fallback, { bid, minHeight, id }) => [
    "case",
    ["all", ["==", ["get", "bid"], bid], [">=", ["number", ["get", "h"], 0], minHeight]],
    id,
    fallback,
  ],
  [
    "coalesce",
    ["get", "cid"],
    ["match", ["to-string", ["get", "bid"]], ...Object.entries(shapeLinks).flat(), ""],
  ] as unknown as ExpressionSpecification,
);
