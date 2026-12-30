import type { ExpressionSpecification } from "maplibre-gl";
import { shapeLinks } from "./shape-links";

// Reviewed against nyc-buildings-3d.pmtiles. Heights in the tiles are meters.
// The low parts of the Brooklyn development share a bid with the tower.
export const BROOKLYN_TOWER = "nyc-d6b1f17f-3f23-52df-87d9-d27f8f21beab";
const towers = [
  { bid: "way:1229206093", id: BROOKLYN_TOWER, minHeight: 100, lon: -73.982278, lat: 40.690562 },
  { bid: "bin:1025451", id: "nyc-698c572c-58c4-5aa6-a083-7d6e47a839fb", minHeight: 0, lon: -73.983718, lat: 40.766564 },
  { bid: "way:261504064", id: "nyc-5bddf395-346b-53da-a59a-b900b9635246", minHeight: 0, lon: -73.977556, lat: 40.764815 },
  // One57. The tiles tag the whole tower with the Chalif dancing school next door, which has no shape of its own.
  { bid: "way:260283692", id: "nyc-e16ff9e0-b85b-5b99-bc12-1244c8f5eff4", minHeight: 0, lon: -73.979077, lat: 40.765532 },
];

// Tile cid is a hidden promoted repeat. Point these shapes at the visible catalog record.
export const hiddenRepeatLinks: Record<string, string> = {
  "bin:1090192": "nyc-91768463-8b53-5132-9b5d-10add0856fa8", // 50 West Street
  "bin:1088749": "nyc-eaf14cd2-449a-5c17-9b96-f8f6acbcb903", // Metropolitan Life Insurance Company Tower
  "bin:1080090": "nyc-2a3038f9-326b-5a37-bb1b-713ca18e9935", // 708 Broadway
  "bin:1083122": "nyc-7965890b-2851-5b92-bd7e-b26c60c9645d", // Fire Engine Company 55
  "bin:1036154": "nyc-93b2fb5d-4464-57dc-a5ba-1d0e923fbccd", // Bowery Savings Bank Building
  "bin:3008670": "nyc-f95048c3-5cc5-515c-b4f5-cb206c4e518d", // Red Hook Play Center (Sol Goldman Pool)
  "bin:3395665": "nyc-f95048c3-5cc5-515c-b4f5-cb206c4e518d", // Red Hook Play Center (Sol Goldman Pool)
  "bin:3067525": "nyc-59d3b601-416b-563b-b6c0-54015bd3cb09", // McCarren Play Center
  "bin:3390934": "nyc-59d3b601-416b-563b-b6c0-54015bd3cb09", // McCarren Play Center
  "bin:5087227": "nyc-22912329-e79f-5f72-81ff-d5d861ce34eb", // Kreischerville Workers' Houses, 81-83 Kreischer Street
};

export function towerPoint(id: string) {
  const tower = towers.find((item) => item.id === id);
  if (!tower) return null;
  return { lon: tower.lon, lat: tower.lat, method: "map_tile_interior", accuracy_m: null, as_of: null };
}

export function mapFeatureId(properties: Record<string, unknown>) {
  const tower = towers.find((item) => item.bid === properties.bid && Number(properties.h ?? 0) >= item.minHeight);
  const id = tower?.id ?? hiddenRepeatLinks[String(properties.bid)] ?? properties.cid ?? shapeLinks[String(properties.bid)] ?? properties.id;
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
    "case",
    ["in", ["to-string", ["get", "bid"]], ["literal", Object.keys(hiddenRepeatLinks)]],
    ["match", ["to-string", ["get", "bid"]], ...Object.entries(hiddenRepeatLinks).flat(), ""],
    ["coalesce", ["get", "cid"], ["match", ["to-string", ["get", "bid"]], ...Object.entries(shapeLinks).flat(), ""]],
  ] as unknown as ExpressionSpecification,
);
