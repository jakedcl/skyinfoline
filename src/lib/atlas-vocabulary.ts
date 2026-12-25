import { catalogFiles } from "./catalog-files";
import { officialFactsFor } from "./official-facts";
import type { Building } from "./types";
import { keyOf, parseStyles } from "./vocab-normalize";

const architectAliases = catalogFiles.loadArchitectAliases();

export function resolveArchitectName(name: string) {
  return architectAliases.get(keyOf(name)) ?? name;
}

export function architectKeyForName(name: string): string | null {
  return keyOf(resolveArchitectName(name)) || null;
}

export function creditCountsAsArchitect(role: string | null) {
  return !role || !["builder", "contractor", "engineer", "landscape architect"].includes(role);
}

type StyleOptions = {
  /** Article chronology uses only catalog styles; map grouping includes LPC. */
  source?: "catalog-only" | "catalog-and-official";
  /** The first spelling seen for each normalized key. */
  names?: Map<string, string>;
};

export function styleKeysFor(record: Building, { source = "catalog-and-official", names }: StyleOptions = {}): string[] {
  const keys = new Set<string>();
  const addRaw = (raw: string) => {
    for (const style of parseStyles(raw)) {
      const key = keyOf(style.name);
      if (key) keys.add(key);
      if (names && !names.has(key)) names.set(key, style.name);
    }
  };
  for (const raw of record.architecture?.styles ?? []) addRaw(raw);
  if (source === "catalog-and-official") {
    const recorded = officialFactsFor(record.id).find((fact) => fact.field === "style")?.value;
    if (typeof recorded === "string") addRaw(recorded);
  }
  return [...keys];
}
