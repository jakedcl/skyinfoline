import { atlasDerived, atlasSearch, buildAtlas } from "./atlas";
import { getBuilding, getBuildingPhotos } from "./catalog";
import { officialFactsFor } from "./official-facts";
import { eraNames, showDate } from "./presentation";
import type { Building } from "./types";
import { parseStyles } from "./vocab-normalize";

export function atlasSlugFromKey(key: string) {
  return key.replace(/\s+/g, "-");
}

export function atlasKeyFromSlug(slug: string) {
  return slug.replace(/-/g, " ");
}

export const ERA_ORDER = Object.keys(eraNames);

export function eraPath(eraKey: string) {
  return `/eras/${eraKey}`;
}

export function architectPath(slug: string) {
  return `/architects/${slug}`;
}

export function stylePath(slug: string) {
  return `/styles/${slug}`;
}

export function mapHomePath(filters: Record<string, string>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return query ? `/?${query}` : "/";
}

export function mapHomePathForArchitect(architectKey: string) {
  return mapHomePath({ architect: atlasSlugFromKey(architectKey) });
}

export function mapHomePathForStyle(styleKey: string) {
  return mapHomePath({ style: atlasSlugFromKey(styleKey) });
}

export function mapHomePathForEra(eraKey: string) {
  return mapHomePath({ era: eraKey });
}

export type ArchitectIndexEntry = {
  key: string;
  slug: string;
  name: string;
  count: number;
};

export type StyleIndexEntry = {
  key: string;
  slug: string;
  name: string;
  count: number;
};

export type EraIndexEntry = {
  key: string;
  name: string;
  count: number;
};

export function architectIndex(): ArchitectIndexEntry[] {
  return atlasSearch().architects.map((item) => ({
    key: item.key,
    slug: atlasSlugFromKey(item.key),
    name: item.name,
    count: item.buildingIds.length,
  }));
}

export function styleIndex(): StyleIndexEntry[] {
  return atlasSearch().styles.map((item) => {
    const pageIds = stylePageBuildingIds(item.name, item.buildingIds);
    return {
      key: item.key,
      slug: atlasSlugFromKey(item.key),
      name: item.name,
      count: pageIds.length,
    };
  });
}

export function eraIndex(): EraIndexEntry[] {
  const { groupings } = atlasDerived();
  return ERA_ORDER.filter((key) => groupings.era[key]?.length).map((key) => ({
    key,
    name: eraNames[key] ?? key,
    count: groupings.era[key]?.length ?? 0,
  }));
}

export function resolveArchitect(slug: string) {
  const key = atlasKeyFromSlug(slug);
  return atlasSearch().architects.find((item) => item.key === key) ?? null;
}

export function resolveStyle(slug: string) {
  const key = atlasKeyFromSlug(slug);
  const item = atlasSearch().styles.find((row) => row.key === key);
  if (!item) return null;
  const buildingIds = stylePageBuildingIds(item.name, item.buildingIds);
  return { key: item.key, name: item.name, buildingIds };
}

export function resolveEra(slug: string) {
  const key = slug;
  const ids = atlasDerived().groupings.era[key];
  if (!ids?.length) return null;
  return { key, name: eraNames[key] ?? slug, buildingIds: ids };
}

function completionDate(record: Building) {
  return record.dates?.completion ?? record.dates?.opening ?? record.dates?.construction ?? record.dates?.start;
}

export function completionLabel(record: Building) {
  return showDate(completionDate(record));
}

export function completionYear(record: Building): number | null {
  const date = completionDate(record);
  if (!date?.start) return null;
  const year = Number.parseInt(date.start.slice(0, 4), 10);
  return Number.isFinite(year) ? year : null;
}

export function roofHeightFeet(record: Building): number {
  const roof = record.measurements?.heights?.find((height) =>
    height.type === "roof" && height.unit === "ft" && height.condition === "observed" &&
    height.reference === "lowest_building_ground" && height.value > 0,
  );
  return roof?.value ?? 0;
}

export function primaryStyleLabel(record: Building): string | null {
  const raw = record.architecture?.styles?.[0];
  if (raw) {
    const parsed = parseStyles(raw)[0];
    if (parsed) return parsed.name;
  }
  return null;
}

export function recordedArchitect(record: Building): string | null {
  const fact = officialFactsFor(record.id).find((row) => row.field === "architect_as_recorded");
  if (typeof fact?.value === "string" && fact.value.trim()) return fact.value.trim();
  const person = record.people?.find((p) => p.name?.trim());
  return person?.name?.trim() ?? null;
}

export function landmarkNumber(record: Building): string | null {
  const lp = officialFactsFor(record.id).find((fact) => fact.field === "lpc_designation")?.value as
    { lp_number?: string; type?: string } | undefined;
  if (!lp?.lp_number || lp.type === "Historic District") return null;
  return lp.lp_number;
}

export type ReferenceBuildingCard = {
  id: string;
  name: string;
  borough: string;
  year: string | null;
  yearSort: number | null;
  photoUrl: string | null;
  heightFt: number;
};

export function referenceBuildingCard(id: string): ReferenceBuildingCard | null {
  const record = getBuilding(id);
  if (!record) return null;
  const photos = getBuildingPhotos(id);
  return {
    id,
    name: record.canonical_name,
    borough: record.borough,
    year: completionLabel(record),
    yearSort: completionYear(record),
    photoUrl: photos[0]?.path ?? null,
    heightFt: roofHeightFeet(record),
  };
}

export function referenceBuildingCards(ids: string[]) {
  const cards: ReferenceBuildingCard[] = [];
  for (const id of ids) {
    const card = referenceBuildingCard(id);
    if (card) cards.push(card);
  }
  cards.sort((a, b) => {
    const ya = a.yearSort ?? Number.POSITIVE_INFINITY;
    const yb = b.yearSort ?? Number.POSITIVE_INFINITY;
    return ya - yb || a.name.localeCompare(b.name, "en-US") || a.id.localeCompare(b.id);
  });
  return cards;
}

function recordedYearBounds(record: Building) {
  const years: number[] = [];
  const date = record.dates?.completion ?? record.dates?.opening ?? record.dates?.construction ?? record.dates?.start;
  if (!date) return years;
  for (const part of [date.start, date.end]) {
    if (!part) continue;
    const year = Number.parseInt(part.slice(0, 4), 10);
    if (Number.isFinite(year)) years.push(year);
  }
  return years;
}

export function yearRangeForBuildingIds(buildingIds: string[]) {
  const years: number[] = [];
  for (const id of buildingIds) {
    const record = getBuilding(id);
    if (record) years.push(...recordedYearBounds(record));
  }
  if (!years.length) return null;
  const min = Math.min(...years);
  const max = Math.max(...years);
  return min === max ? String(min) : `${min}–${max}`;
}

export function yearRangeLabel(cards: ReferenceBuildingCard[]) {
  const years = cards.map((c) => c.yearSort).filter((y): y is number => y != null);
  if (!years.length) return null;
  const min = Math.min(...years);
  const max = Math.max(...years);
  return min === max ? String(min) : `${min}–${max}`;
}

/** Verbatim architect strings from catalog people and architect_as_recorded; one count per building per spelling. */
export function architectRecordedSpellings(_architectKey: string, buildingIds: string[]) {
  const counts = new Map<string, number>();
  for (const id of buildingIds) {
    const record = getBuilding(id);
    if (!record) continue;
    const perBuilding = new Set<string>();
    for (const person of record.people ?? []) {
      const raw = person.name?.trim();
      if (raw) perBuilding.add(raw);
    }
    const recorded = officialFactsFor(id).find((fact) => fact.field === "architect_as_recorded")?.value;
    if (typeof recorded === "string" && recorded.trim()) perBuilding.add(recorded.trim());
    for (const raw of perBuilding) counts.set(raw, (counts.get(raw) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([spelling, count]) => ({ spelling, count }))
    .sort((a, b) => b.count - a.count || a.spelling.localeCompare(b.spelling, "en-US"));
}

/** Buildings whose catalog architecture.styles list includes the style name as recorded (not LPC-only or split aliases). */
export function stylePageBuildingIds(styleName: string, atlasIds: string[]) {
  return atlasIds.filter((id) => {
    const record = getBuilding(id);
    if (!record) return false;
    return (record.architecture?.styles ?? []).includes(styleName);
  });
}

export function similarNamedArchitects(displayName: string, architectKey: string) {
  const token = displayName.trim().split(/\s+/).pop()?.toLowerCase() ?? "";
  if (!token || token.length < 3) return [];
  return atlasSearch().architects
    .filter((item) => item.key !== architectKey && item.name.toLowerCase().includes(token))
    .map((item) => ({
      name: item.name,
      slug: atlasSlugFromKey(item.key),
      count: item.buildingIds.length,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en-US"));
}

export type StyleYearAxisItem = ReferenceBuildingCard & {
  marked: boolean;
  prevId: string | null;
  nextId: string | null;
};

const WOOLWORTH_ID = "nyc-82536d53-eb1f-55cb-9adc-737954acf714";

export function styleYearAxis(styleKey: string, buildingIds: string[]) {
  const chain = atlasDerived().styleYear[styleKey] ?? {};
  const items: StyleYearAxisItem[] = [];
  for (const id of buildingIds) {
    const card = referenceBuildingCard(id);
    if (!card) continue;
    const link = chain[id];
    items.push({
      ...card,
      marked: id === WOOLWORTH_ID,
      prevId: link?.prev ?? null,
      nextId: link?.next ?? null,
    });
  }
  items.sort((a, b) => {
    const ya = a.yearSort ?? Number.POSITIVE_INFINITY;
    const yb = b.yearSort ?? Number.POSITIVE_INFINITY;
    return ya - yb || a.name.localeCompare(b.name, "en-US");
  });
  const years = items.map((i) => i.yearSort).filter((y): y is number => y != null);
  const min = years.length ? Math.min(...years) : 1880;
  const max = years.length ? Math.max(...years) : new Date().getFullYear();
  return { items, minYear: min, maxYear: max };
}

export function relatedStyleLinks(styleKey: string) {
  const all = styleIndex();
  const idx = all.findIndex((item) => item.key === styleKey);
  if (idx < 0) return { prev: null, next: null };
  return {
    prev: idx > 0 ? all[idx - 1] : null,
    next: idx < all.length - 1 ? all[idx + 1] : null,
  };
}

export function eraNeighbors(eraKey: string) {
  const keys = eraIndex().map((item) => item.key);
  const idx = keys.indexOf(eraKey);
  return {
    prev: idx > 0 ? { key: keys[idx - 1], name: eraNames[keys[idx - 1]] } : null,
    next: idx >= 0 && idx < keys.length - 1 ? { key: keys[idx + 1], name: eraNames[keys[idx + 1]] } : null,
  };
}

export function eraStyleBreakdown(buildingIds: string[]) {
  const counts = new Map<string, number>();
  let notRecorded = 0;
  for (const id of buildingIds) {
    const record = getBuilding(id);
    if (!record) continue;
    const label = primaryStyleLabel(record);
    if (!label) notRecorded += 1;
    else counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const styles = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "en-US"));
  if (notRecorded) styles.push({ name: "Not recorded", count: notRecorded });
  return styles;
}

export function eraTallestWithPhotos(buildingIds: string[], limit = 8) {
  const ranked: ReferenceBuildingCard[] = [];
  for (const id of buildingIds) {
    const card = referenceBuildingCard(id);
    if (card?.photoUrl && card.heightFt > 0) ranked.push(card);
  }
  ranked.sort((a, b) => b.heightFt - a.heightFt || a.name.localeCompare(b.name, "en-US"));
  return ranked.slice(0, limit);
}

export function referenceCatalogCounts() {
  return buildAtlas().search.meta;
}