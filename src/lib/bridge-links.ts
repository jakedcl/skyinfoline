// Reviewed links from 3D-tile tower bids to the bridge keys in public/nyc-bridge-decks.geojson.
// Only the towers listed in docs/proposals/bridges.md. The Brooklyn Bridge warehouse
// footprint bin:3000080 is a catalog building, not the span, and is not linked here.
// George Washington Bridge pylons are drawn from the GeoJSON; they are not in the tiles.

import type { Shape } from "./sightlines";

export type BridgeRecord = {
  key: string;
  name: string;
  year: number;
};

export const bridges: readonly BridgeRecord[] = [
  { key: "brooklyn-bridge", name: "Brooklyn Bridge", year: 1883 },
  { key: "manhattan-bridge", name: "Manhattan Bridge", year: 1909 },
  { key: "williamsburg-bridge", name: "Williamsburg Bridge", year: 1903 },
  { key: "queensboro-bridge", name: "Queensboro Bridge", year: 1909 },
  { key: "high-bridge", name: "High Bridge", year: 1848 },
  { key: "washington-bridge", name: "Washington Bridge", year: 1888 },
  { key: "alexander-hamilton-bridge", name: "Alexander Hamilton Bridge", year: 1963 },
  { key: "macombs-dam-bridge", name: "Macombs Dam Bridge", year: 1895 },
  { key: "145th-street-bridge", name: "145th Street Bridge", year: 1905 },
  { key: "madison-avenue-bridge", name: "Madison Avenue Bridge", year: 1910 },
  { key: "third-avenue-bridge", name: "Third Avenue Bridge", year: 1898 },
  { key: "willis-avenue-bridge", name: "Willis Avenue Bridge", year: 1901 },
  { key: "robert-f-kennedy-bridge", name: "Robert F. Kennedy Bridge", year: 1936 },
  { key: "harlem-river-lift-bridge", name: "Harlem River Lift Bridge", year: 1956 },
  { key: "broadway-bridge", name: "Broadway Bridge", year: 1895 },
  { key: "university-heights-bridge", name: "University Heights Bridge", year: 1895 },
  { key: "henry-hudson-bridge", name: "Henry Hudson Bridge", year: 1936 },
  { key: "spuyten-duyvil-bridge", name: "Spuyten Duyvil Bridge", year: 1900 },
  { key: "wards-island-bridge", name: "Wards Island Bridge", year: 1951 },
  { key: "roosevelt-island-bridge", name: "Roosevelt Island Bridge", year: 1955 },
  { key: "george-washington-bridge", name: "George Washington Bridge", year: 1931 },
  { key: "bayonne-bridge", name: "Bayonne Bridge", year: 1931 },
  { key: "goethals-bridge", name: "Goethals Bridge", year: 1928 },
  { key: "outerbridge-crossing", name: "Outerbridge Crossing", year: 1928 },
  { key: "arthur-kill-vertical-lift-bridge", name: "Arthur Kill Vertical Lift Bridge", year: 1959 },
  { key: "verrazzano-narrows-bridge", name: "Verrazzano-Narrows Bridge", year: 1964 },
  { key: "hell-gate-bridge", name: "Hell Gate Bridge", year: 1917 },
  { key: "bronx-whitestone-bridge", name: "Bronx-Whitestone Bridge", year: 1939 },
  { key: "throgs-neck-bridge", name: "Throgs Neck Bridge", year: 1961 },
  { key: "kosciuszko-bridge", name: "Kosciuszko Bridge", year: 1939 },
  { key: "pulaski-bridge", name: "Pulaski Bridge", year: 1954 },
  { key: "marine-parkway-bridge", name: "Marine Parkway Bridge", year: 1937 },
  { key: "cross-bay-bridge", name: "Cross Bay Bridge", year: 1925 },
  { key: "rikers-island-bridge", name: "Rikers Island Bridge", year: 1966 },
  { key: "city-island-bridge", name: "City Island Bridge", year: 1901 },
];

export const bridgeByKey: Record<string, BridgeRecord> = Object.fromEntries(
  bridges.map((bridge) => [bridge.key, bridge]),
);

/** Tile bid -> bridge key. Reviewed against docs/proposals/bridges.md. */
export const bridgeTowerLinks: Record<string, string> = {
  "way:1255363983": "brooklyn-bridge",
  "way:317352708": "brooklyn-bridge",
  "way:1255353996": "manhattan-bridge",
  "way:317352033": "manhattan-bridge",
  "way:1016434034": "williamsburg-bridge",
  "way:1016434035": "williamsburg-bridge",
  "way:1016487154": "queensboro-bridge",
  "way:1016487155": "queensboro-bridge",
  "way:1016487157": "queensboro-bridge",
  "way:1016487159": "queensboro-bridge",
  "way:266199260": "queensboro-bridge",
  "way:1016642595": "hell-gate-bridge",
  "way:1016642596": "hell-gate-bridge",
  "way:1016646456": "robert-f-kennedy-bridge",
  "way:1016646459": "robert-f-kennedy-bridge",
  "way:1016642058": "verrazzano-narrows-bridge",
  "way:1016642060": "verrazzano-narrows-bridge",
};

export function bridgePlaceId(key: string) {
  return `bridge:${key}`;
}

export function bridgeFromKey(key: string | null | undefined) {
  return key ? bridgeByKey[key] ?? null : null;
}

export function bridgeFromTowerBid(bid: unknown) {
  const key = typeof bid === "string" ? bridgeTowerLinks[bid] : undefined;
  return key ? bridgeByKey[key] ?? null : null;
}

/** Shape of public/nyc-bridge-decks.geojson. */
export type BridgeFile = { features: { geometry: { coordinates: [number, number][][] }; properties: { key: string; kind: string; height: number; min_height: number } }[] };

/** A bridge's roadways and towers from that file, and the point in the middle of its roadways. */
export function bridgeShapes(key: string, { features }: BridgeFile) {
  const decks: Shape[] = [], towers: Shape[] = [];
  for (const { geometry, properties } of features) {
    if (properties.key !== key) continue;
    (properties.kind === "tower" ? towers : decks).push({ rings: geometry.coordinates, base: properties.min_height, height: properties.height });
  }
  const points = decks.flatMap((deck) => deck.rings.flat());
  const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
  return { decks, towers, lng: middle(points.map(([lng]) => lng)), lat: middle(points.map(([, lat]) => lat)) };
}
