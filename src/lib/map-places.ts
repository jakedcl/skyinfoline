import { complexes, complexLinks, type ComplexKey } from "./complex-links";
import { bridgeFromKey, bridgeFromTowerBid, bridgePlaceId } from "./bridge-links";
import { mapFeatureId } from "./tower-shapes";

export type MapPlace = {
  id: string;
  kind: "bridge" | "complex";
  key: string;
  name: string;
  year: number | null;
};

const complexByKey = Object.fromEntries(complexes.map((complex) => [complex.key, complex])) as Record<
  ComplexKey,
  (typeof complexes)[number]
>;

export function complexPlaceId(key: string) {
  return `complex:${key}`;
}

export function complexFromBid(bid: unknown) {
  const key = typeof bid === "string" ? complexLinks[bid] : undefined;
  return key ? complexByKey[key] ?? null : null;
}

export function bridgePlace(key: string | null | undefined): MapPlace | null {
  const bridge = bridgeFromKey(key);
  if (!bridge) return null;
  return { id: bridgePlaceId(bridge.key), kind: "bridge", key: bridge.key, name: bridge.name, year: bridge.year };
}

export function complexPlace(key: string | null | undefined): MapPlace | null {
  const complex = key && key in complexByKey ? complexByKey[key as ComplexKey] : null;
  if (!complex) return null;
  return { id: complexPlaceId(complex.key), kind: "complex", key: complex.key, name: complex.name, year: complex.mapYear };
}

/** Catalog page wins. Otherwise a complex member or a linked tower selects that place. */
export function mapClickTarget(
  properties: Record<string, unknown>,
  catalogIds: { has: (id: string) => boolean },
): { type: "building"; id: string } | { type: "place"; place: MapPlace } | null {
  const catalogId = mapFeatureId(properties);
  if (catalogId && catalogIds.has(catalogId)) return { type: "building", id: catalogId };
  const complex = complexFromBid(properties.bid);
  if (complex) return { type: "place", place: complexPlace(complex.key)! };
  const tower = bridgeFromTowerBid(properties.bid);
  if (tower) return { type: "place", place: bridgePlace(tower.key)! };
  return null;
}
