import type { AtlasSearchPublicPayload } from "./atlas";
import { tokenizeNormalized } from "./search-text";

export type AtlasSearchGroup = "buildings" | "architects" | "styles";

export type AtlasSearchHit =
  | { group: "buildings"; id: string; name: string }
  | { group: "architects"; key: string; name: string; buildingCount: number; buildingIds: string[] }
  | { group: "styles"; key: string; name: string; buildingCount: number };

export type AtlasSearchGroupResults<T extends AtlasSearchHit> = {
  total: number;
  items: T[];
};

export type AtlasSearchResults = {
  buildings: AtlasSearchGroupResults<Extract<AtlasSearchHit, { group: "buildings" }>>;
  architects: AtlasSearchGroupResults<Extract<AtlasSearchHit, { group: "architects" }>>;
  styles: AtlasSearchGroupResults<Extract<AtlasSearchHit, { group: "styles" }>>;
};

const PALETTE_PREVIEW_LIMIT = 8;

const emptyResults: AtlasSearchResults = {
  buildings: { total: 0, items: [] },
  architects: { total: 0, items: [] },
  styles: { total: 0, items: [] },
};

export function searchAtlasIndex(index: AtlasSearchPublicPayload, query: string): AtlasSearchResults {
  const trimmed = query.trim();
  if (!trimmed) return emptyResults;

  const tokens = tokenizeNormalized(trimmed);
  // The index already stores normalized words, including aliases.
  const matches = (normalized: string) => tokens.every(token =>
    normalized.startsWith(token) || normalized.includes(" " + token));
  const buildingRows = index.buildings.filter(row => matches(row.nameQuery));
  const architectRows = index.architects.filter(row => matches(row.query));
  const styleRows = index.styles.filter(row => matches(row.query));

  return {
    buildings: {
      total: buildingRows.length,
      items: buildingRows.slice(0, PALETTE_PREVIEW_LIMIT).map((row) => ({
        group: "buildings" as const,
        id: row.id,
        name: row.name,
      })),
    },
    architects: {
      total: architectRows.length,
      items: architectRows.slice(0, PALETTE_PREVIEW_LIMIT).map((row) => ({
        group: "architects" as const,
        key: row.key,
        name: row.name,
        buildingCount: row.buildingIds.length,
        buildingIds: row.buildingIds,
      })),
    },
    styles: {
      total: styleRows.length,
      items: styleRows.slice(0, PALETTE_PREVIEW_LIMIT).map((row) => ({
        group: "styles" as const,
        key: row.key,
        name: row.name,
        buildingCount: row.buildingIds.length,
      })),
    },
  };
}