import { architectIndex, eraIndex, resolveArchitect, resolveEra, resolveStyle, styleIndex, yearRangeForBuildingIds } from "./atlas-reference";
import { typeGroup } from "./building-types";
import { fameOf, getBuilding, getBuildingPhotos, publicBuildings } from "./catalog";

export type BrowseTile = {
  href: string;
  name: string;
  hint: string | null;
  count: number;
  photo: { path: string; alt: string } | null;
};

export type BrowseLink = { href: string; name: string; count: number };

/**
 * What to look for, in a few words, and a building whose photo shows it.
 * A style only gets a photo tile once it is listed here.
 */
const STYLE_GUIDE: Record<string, { hint: string; example: string }> = {
  // Grand Central Terminal
  "Beaux-Arts": { hint: "Columns and statues", example: "nyc-c708a9a6-7741-55cd-83ce-df67ea09271e" },
  // Public School 108
  "Romanesque Revival": { hint: "Round brick arches", example: "nyc-1a66438f-1ca1-5ec2-8c35-9a2f7c204fd4" },
  // United States Custom House (later the U.S. Sub-Treasury)
  "Greek Revival": { hint: "Temple-style fronts", example: "nyc-3a6d227c-f14f-50ac-a3ef-226b040d0b38" },
  // 208 East 78th Street House
  "Italianate": { hint: "Row houses, bold cornices", example: "nyc-49a2ed79-8b96-5566-91d2-93b3d285b763" },
  // Chrysler Building
  "Art Deco": { hint: "Zigzags, shiny crowns", example: "nyc-86fdfbd6-c018-5e60-8992-539ab94b9b20" },
  // 513 Grand Street House
  "Federal": { hint: "Plain brick, dormer windows", example: "nyc-57e9eaa7-90c1-5cb8-8b23-82906c231db5" },
  // Church of the Incarnation
  "Gothic Revival": { hint: "Pointed arches and spires", example: "nyc-58b09cef-c572-52d8-b10b-5c00b5174ad8" },
  // Tompkins Square Lodging House
  "Queen Anne": { hint: "Gables, bays and turrets", example: "nyc-068bfd33-1571-556d-bc8a-1d020c4fa69f" },
  // Fraunces Tavern
  "Colonial Revival": { hint: "Red brick, white trim", example: "nyc-4df19c3a-052b-5113-9b15-51f601355369" },
  // Williamsburgh Trust Company Building
  "Neoclassical": { hint: "Tall, calm columns", example: "nyc-0d1be272-b9d1-5e16-b0af-602b7a8acb35" },
  // Pratt Institute Library
  "Renaissance Revival": { hint: "Like an Italian palace", example: "nyc-49b7cbfe-7269-5ead-9656-18d442ea79fa" },
  // Solomon R. Guggenheim Museum
  "Modern": { hint: "Bold, bare shapes", example: "nyc-89a0fcbf-c37d-5697-a202-c9a60afd1ad6" },
  // Fitzgerald/Ginsberg Mansion
  "Tudor Revival": { hint: "Steep, storybook gables", example: "nyc-c8347b0e-9ac7-53f1-a120-9b7b7c911c66" },
  // 314 East 53rd Street House
  "Second Empire": { hint: "Steep mansard roofs", example: "nyc-efbf9191-37a0-53e2-abf8-5ad7fffd42de" },
  // Lever House
  "International Style": { hint: "Glass boxes, no trim", example: "nyc-7319b348-a262-5485-a8ab-4b78017a7009" },
  // Sunset Play Center
  "Art Moderne": { hint: "Smooth, streamlined curves", example: "nyc-76fbd045-df01-5c26-8b59-34f39ab809f0" },
};

export const styleHint = (name: string) => STYLE_GUIDE[name]?.hint ?? null;

const ARCHITECT_TILES = 20;
/** Buildings that decide how well known an architect is. */
const TOP_WORKS = 5;

const byFame = (ids: string[]) => [...ids].sort((a, b) => fameOf(b) - fameOf(a));

const isArchivePhoto = (id: string) => /Municipal Archives/.test(getBuildingPhotos(id)[0].credit ?? "");

/** Best-known building with a photo, preferring recent photos and ones not used on the page yet. */
function tilePhoto(rankedIds: string[], used: Set<string>, preferred?: string) {
  const withPhoto = rankedIds.filter((id) => getBuildingPhotos(id).length);
  const recent = withPhoto.filter((id) => !isArchivePhoto(id));
  const id = (preferred && withPhoto.includes(preferred) ? preferred : undefined) ??
    recent.find((candidate) => !used.has(candidate)) ?? withPhoto.find((candidate) => !used.has(candidate)) ?? withPhoto[0];
  if (!id) return null;
  used.add(id);
  const [photo] = getBuildingPhotos(id);
  return { path: photo.path, alt: getBuilding(id)?.canonical_name ?? photo.alt };
}

const byCount = (a: BrowseLink, b: BrowseLink) => b.count - a.count || a.name.localeCompare(b.name, "en-US");

export function browseStyles() {
  const used = new Set<string>();
  const all = styleIndex().map((item) => ({ ...item, href: `/styles/${item.slug}` })).sort(byCount);
  const tiles: BrowseTile[] = all.filter((item) => STYLE_GUIDE[item.name]).map((item) => ({
    href: item.href,
    name: item.name,
    hint: STYLE_GUIDE[item.name].hint,
    count: item.count,
    photo: tilePhoto(byFame(resolveStyle(item.slug)?.buildingIds ?? []), used, STYLE_GUIDE[item.name].example),
  }));
  const rest: BrowseLink[] = all.filter((item) => !STYLE_GUIDE[item.name])
    .map(({ href, name, count }) => ({ href, name, count }));
  return { tiles, rest };
}

export function browseArchitects() {
  const used = new Set<string>();
  const ranked = architectIndex().map((item) => {
    const ids = byFame(resolveArchitect(item.slug)?.buildingIds ?? []);
    return { ...item, ids, fame: ids.slice(0, TOP_WORKS).reduce((sum, id) => sum + fameOf(id), 0) };
  }).sort((a, b) => b.fame + Math.min(b.count, 40) / 2 - a.fame - Math.min(a.count, 40) / 2);
  const tiles: BrowseTile[] = ranked.slice(0, ARCHITECT_TILES).map((item) => ({
    href: `/architects/${item.slug}`,
    name: item.name,
    hint: getBuilding(item.ids[0])?.canonical_name ?? null,
    count: item.count,
    photo: tilePhoto(item.ids, used),
  }));
  const rest: BrowseLink[] = ranked.slice(ARCHITECT_TILES)
    .map(({ slug, name, count }) => ({ href: `/architects/${slug}`, name, count }))
    .sort((a, b) => a.name.localeCompare(b.name, "en-US"));
  return { tiles, rest };
}

export function browseEras(): BrowseTile[] {
  const used = new Set<string>();
  return eraIndex().map((item) => {
    const ids = resolveEra(item.key)?.buildingIds ?? [];
    return {
      href: `/eras/${item.key}`,
      name: item.name,
      hint: yearRangeForBuildingIds(ids),
      count: item.count,
      photo: tilePhoto(byFame(ids), used),
    };
  });
}

export function heroPhoto(ids: string[], styleName?: string) {
  return tilePhoto(byFame(ids), new Set(), styleName && STYLE_GUIDE[styleName]?.example);
}


export function browseTypes(): BrowseTile[] {
  const groups = new Map<string, string[]>();
  for (const building of publicBuildings) {
    const name = typeGroup(building.architecture?.building_type);
    if (!name) continue;
    const ids = groups.get(name) ?? [];
    ids.push(building.id);
    groups.set(name, ids);
  }
  const used = new Set<string>();
  return Array.from(groups, ([name, ids]) => ({
    href: `/buildings?${new URLSearchParams({ type: name })}`,
    name,
    count: ids.length,
    hint: null,
    photo: tilePhoto(byFame(ids), used),
  })).sort(byCount);
}
