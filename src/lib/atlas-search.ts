import type { AtlasSearchPublicPayload } from "./atlas";
import { wordStartMatch } from "./search-text";

export type AtlasSearchGroup = "buildings" | "architects" | "styles";

export type AtlasSearchHit =
  | { group: "buildings"; id: string; name: string }
  | { group: "architects"; key: string; name: string; buildingCount: number; buildingIds: string[] }
  | { group: "styles"; key: string; name: string; buildingCount: number };

export type AtlasSearchResults = {
  buildings: Extract<AtlasSearchHit, { group: "buildings" }>[];
  architects: Extract<AtlasSearchHit, { group: "architects" }>[];
  styles: Extract<AtlasSearchHit, { group: "styles" }>[];
};

const MAX_PER_GROUP = 8;

export function searchAtlasIndex(index: AtlasSearchPublicPayload, query: string): AtlasSearchResults {
  const trimmed = query.trim();
  if (!trimmed) {
    return { buildings: [], architects: [], styles: [] };
  }

  const buildings = index.buildings
    .filter((row) => wordStartMatch(trimmed, row.nameQuery))
    .slice(0, MAX_PER_GROUP)
    .map((row) => ({ group: "buildings" as const, id: row.id, name: row.name }));

  const architects = index.architects
    .filter((row) => wordStartMatch(trimmed, row.name))
    .slice(0, MAX_PER_GROUP)
    .map((row) => ({
      group: "architects" as const,
      key: row.key,
      name: row.name,
      buildingCount: row.buildingIds.length,
      buildingIds: row.buildingIds,
    }));

  const styles = index.styles
    .filter((row) => wordStartMatch(trimmed, row.name))
    .slice(0, MAX_PER_GROUP)
    .map((row) => ({
      group: "styles" as const,
      key: row.key,
      name: row.name,
      buildingCount: row.buildingIds.length,
    }));

  return { buildings, architects, styles };
}