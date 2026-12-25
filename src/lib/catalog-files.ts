import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { keyOf } from "./vocab-normalize";

type ArchitectAliasEntry = { alias: string; canonical: string };

/**
 * JSONL tables use the database export when buildings.jsonl exists, otherwise
 * the committed export. Aliases can fall back to the committed file; official
 * facts and source freshness are optional snapshot-only files.
 */
export function createCatalogFiles(root: string) {
  const snapshot = path.join(root, ".catalog");
  const committed = path.join(root, "catalog");
  const dataDir = existsSync(path.join(snapshot, "buildings.jsonl")) ? snapshot : committed;
  let architectAliases: Map<string, string> | undefined;

  function readJson<T>(file: string): T {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  }

  function readRows<T>(file: string): T[] {
    return readFileSync(path.join(dataDir, file), "utf8").split("\n").filter(Boolean)
      .map((line) => JSON.parse(line) as T);
  }

  function readSnapshotJson<T>(file: string, fallback: T): T {
    const location = path.join(snapshot, file);
    return existsSync(location) ? readJson<T>(location) : fallback;
  }

  function loadArchitectAliases(): ReadonlyMap<string, string> {
    if (!architectAliases) {
      const location = path.join(dataDir, "architect-aliases.json");
      const { entries } = readJson<{ entries: ArchitectAliasEntry[] }>(
        existsSync(location) ? location : path.join(committed, "architect-aliases.json"),
      );
      architectAliases = new Map(entries.map(({ alias, canonical }) => [keyOf(alias), canonical]));
    }
    return architectAliases;
  }

  return { readRows, readSnapshotJson, loadArchitectAliases };
}

export const catalogFiles = createCatalogFiles(process.cwd());
