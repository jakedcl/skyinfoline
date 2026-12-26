import {
  atlasPoints,
  atlasSearch,
  type AtlasPoint,
  type AtlasPointsPayload,
  type AtlasSearchPublicPayload,
} from "./atlas";

/** Public `/data/points.json` row. Null alias and redundant architectKeys are omitted. */
export type AtlasPublicPoint = Omit<AtlasPoint, "alias" | "architectKeys"> & {
  alias?: string | null;
  architectKeys?: string[];
};

export type AtlasPublicPointsPayload = {
  meta: AtlasPointsPayload["meta"];
  points: AtlasPublicPoint[];
};

function uniqueParts(parts: string[]) {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const part of parts) {
    if (seen.has(part)) continue;
    seen.add(part);
    unique.push(part);
  }
  return unique;
}

function uniqueWords(value: string) {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const word of value.split(" ")) {
    if (!word || seen.has(word)) continue;
    seen.add(word);
    unique.push(word);
  }
  return unique.join(" ");
}

function architectKeysAreRedundant(point: AtlasPoint) {
  return Boolean(
    point.architectKey &&
      point.architectKeys.length === 1 &&
      point.architectKeys[0] === point.architectKey,
  );
}

function publicPoint(point: AtlasPoint): AtlasPublicPoint {
  const slim: AtlasPublicPoint = {
    ...point,
    searchParts: uniqueParts(point.searchParts),
  };
  if (slim.alias == null) delete slim.alias;
  if (architectKeysAreRedundant(point)) delete slim.architectKeys;
  return slim;
}

/** Browser payload for the map. Server code keeps the full in-memory atlas. */
export function publicAtlasPoints(): AtlasPublicPointsPayload {
  const payload = atlasPoints();
  return {
    meta: payload.meta,
    points: payload.points.map(publicPoint),
  };
}

function publicSearchRow<T extends { query: string }>(row: T): T {
  return { ...row, query: uniqueWords(row.query) };
}

/** Browser payload for the search palette. */
export function publicAtlasSearch(): AtlasSearchPublicPayload {
  const payload = atlasSearch();
  return {
    meta: payload.meta,
    buildings: payload.buildings.map(publicSearchRow),
    architects: payload.architects.map(publicSearchRow),
    styles: payload.styles.map(publicSearchRow),
  };
}
