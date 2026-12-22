import {
  citationsFor, getBuilding, getBuildingPhotos, getLocation, uniqueReferences,
} from "./catalog";
import { atlasDerived, atlasSearch, distanceMeters } from "./atlas";
import { officialFactsFor } from "./official-facts";
import { displayAddress, eraNames, humanize, showDate } from "./presentation";
import { atlasSlugFromKey, resolveStyle } from "./atlas-reference";
import { catalogOutlineGeometryFor } from "./atlas-outlines";
import type { Building, BuildingPhoto } from "./types";
import type { MultiPolygon, Polygon } from "geojson";
import { keyOf, parseDesigners, parseStyles } from "./vocab-normalize";
import type { AtlasPanelTab } from "./atlas-selection-url";

export type SelectionListRow = {
  id: string;
  name: string;
  detail: string | null;
  photoUrl: string | null;
  meters?: number;
  walkMinutes?: number;
};

export type SelectionSourceRow = {
  label: string;
  href: string;
  owner?: string;
  locators: string[];
};

export type AtlasSelectionDetail = {
  id: string;
  name: string;
  borough: string;
  address: string | null;
  status: string;
  year: string | null;
  roofFt: number | null;
  photoUrl: string | null;
  architectName: string | null;
  styleLabel: string | null;
  eraLabel: string | null;
  lng: number;
  lat: number;
  outline: Polygon | MultiPolygon | null;
  nearby: SelectionListRow[];
  architect: SelectionListRow[];
  style: SelectionListRow[];
  era: SelectionListRow[];
  sources: SelectionSourceRow[];
  emptyTabs: AtlasPanelTab[];
  /** One sentence on why the building matters, only where it was written for this building. */
  blurb: string | null;
  architectSlug: string | null;
  styleSlug: string | null;
  /** Lead photo, or the oldest and newest dated photos when they are far enough apart to compare. */
  photos: SelectionPhoto[];
};

export type SelectionPhoto = {
  path: string;
  alt: string;
  label: string | null;
  source: string;
  credit: string;
};

function yearFor(record: Building): string | null {
  return showDate(record.dates?.opening ?? record.dates?.completion ?? record.dates?.construction);
}

function roofFt(record: Building): number | null {
  const roof = record.measurements?.heights?.find(
    (height) =>
      height.type === "roof" &&
      height.unit === "ft" &&
      height.condition === "observed" &&
      height.reference === "lowest_building_ground" &&
      height.value > 0,
  );
  return roof?.value ?? null;
}

function primaryArchitect(record: Building): string | null {
  for (const person of record.people ?? []) {
    if (!person.name?.trim()) continue;
    for (const credit of parseDesigners(person.name)) {
      if (credit.role !== "builder" && credit.role !== "contractor" && credit.role !== "engineer") {
        return credit.name;
      }
    }
  }
  const recorded = officialFactsFor(record.id).find((fact) => fact.field === "architect_as_recorded")?.value;
  return typeof recorded === "string" && recorded.trim() ? recorded.split(";")[0]?.trim() ?? null : null;
}

function styleLabel(record: Building): string | null {
  const raw = record.architecture?.styles?.[0];
  if (raw) {
    const parsed = parseStyles(raw);
    if (parsed[0]?.name) return parsed[0].name;
  }
  const recorded = officialFactsFor(record.id).find((fact) => fact.field === "style")?.value;
  return typeof recorded === "string" ? recorded : null;
}

function photoYear(photo: BuildingPhoto) {
  const year = Number(photo.depicted_date?.start?.slice(0, 4));
  return Number.isFinite(year) && year > 0 ? year : null;
}

function selectionPhoto(photo: BuildingPhoto, name: string): SelectionPhoto {
  const year = photoYear(photo);
  const taxSurvey = photo.credit?.match(/\b(19[48]0s) tax photo/i)?.[1];
  const label = taxSurvey ?? (year ? String(year) : null);
  return {
    path: photo.path,
    alt: label ? `${name}, ${label}` : name,
    label,
    source: photo.url,
    credit: [photo.creator, photo.credit, photo.rights]
      .filter((part, index, all) => part && all.indexOf(part) === index).join(", "),
  };
}

const THEN_AND_NOW_YEARS = 20;

export function selectionPhotos(photos: BuildingPhoto[], name: string): SelectionPhoto[] {
  if (!photos.length) return [];
  const dated = photos.map((photo) => ({ photo, year: photoYear(photo) ?? 0 }))
    .filter((row) => row.year > 0)
    .sort((a, b) => a.year - b.year);
  const oldest = dated[0];
  // The lead photo was chosen on purpose, so it stands for "now" whenever it is recent enough.
  const lead = dated.find((row) => row.photo === photos[0]);
  const newest = lead && oldest && lead.year - oldest.year >= THEN_AND_NOW_YEARS ? lead : dated[dated.length - 1];
  if (oldest && newest && newest.year - oldest.year >= THEN_AND_NOW_YEARS) {
    return [selectionPhoto(oldest.photo, name), selectionPhoto(newest.photo, name)];
  }
  return [selectionPhoto(photos[0], name)];
}

function listRow(id: string, origin?: { lat: number; lon: number }): SelectionListRow | null {
  const record = getBuilding(id);
  if (!record) return null;
  const photos = getBuildingPhotos(id);
  const address = record.addresses?.[0]?.text
    ? displayAddress(record.addresses[0].text)
    : null;
  const detail = [record.borough, address].filter(Boolean).join(" · ") || null;
  let meters: number | undefined;
  let walkMinutes: number | undefined;
  if (origin) {
    const { point } = getLocation(record);
    if (point) {
      meters = Math.round(distanceMeters(
        { lat: origin.lat, lon: origin.lon },
        { lat: point.lat, lon: point.lon },
      ));
      walkMinutes = Math.max(1, Math.round(meters / 80));
    }
  }
  return {
    id,
    name: record.canonical_name,
    detail,
    photoUrl: photos[0]?.path ?? null,
    meters,
    walkMinutes,
  };
}

function architectKeyFor(record: Building): string | null {
  const name = primaryArchitect(record);
  return name ? keyOf(name) : null;
}

function styleKeysFor(record: Building): string[] {
  const keys = new Set<string>();
  for (const raw of record.architecture?.styles ?? []) {
    for (const style of parseStyles(raw)) {
      const key = keyOf(style.name);
      if (key) keys.add(key);
    }
  }
  const recorded = officialFactsFor(record.id).find((fact) => fact.field === "style")?.value;
  if (typeof recorded === "string") {
    for (const style of parseStyles(recorded)) {
      const key = keyOf(style.name);
      if (key) keys.add(key);
    }
  }
  return [...keys];
}

export function buildAtlasSelectionDetail(id: string): AtlasSelectionDetail | null {
  const record = getBuilding(id);
  if (!record) return null;
  const { point } = getLocation(record);
  if (!point) return null;

  const derived = atlasDerived();
  const search = atlasSearch();
  const origin = { lat: point.lat, lon: point.lon };
  const photos = getBuildingPhotos(id);

  const nearby = derived.nearbyFor(id)
    .map((neighborId) => listRow(neighborId, origin))
    .filter((row): row is SelectionListRow => Boolean(row));

  const archKey = architectKeyFor(record);
  let architectName: string | null = primaryArchitect(record);
  const architectIds = archKey ? derived.groupings.architect[archKey] ?? [] : [];
  if (archKey && !architectName) {
    architectName = search.architects.find((item) => item.key === archKey)?.name ?? null;
  }
  const architect = architectIds
    .filter((peerId) => peerId !== id)
    .slice(0, 24)
    .map((peerId) => listRow(peerId))
    .filter((row): row is SelectionListRow => Boolean(row));

  const styleKeys = styleKeysFor(record);
  const primaryStyleKey = styleKeys[0] ?? null;
  const styleIds = primaryStyleKey ? derived.groupings.style[primaryStyleKey] ?? [] : [];
  const styleLabelText = styleLabel(record);
  const style = styleIds
    .filter((peerId) => peerId !== id)
    .slice(0, 24)
    .map((peerId) => listRow(peerId))
    .filter((row): row is SelectionListRow => Boolean(row));

  const era = record.era;
  const eraIds = era ? derived.groupings.era[era] ?? [] : [];
  const eraLabel = era ? eraNames[era] ?? humanize(era) : null;
  const eraRows = eraIds
    .filter((peerId) => peerId !== id)
    .slice(0, 24)
    .map((peerId) => listRow(peerId))
    .filter((row): row is SelectionListRow => Boolean(row));

  const evidence = [
    ...citationsFor(record, "canonical_name"),
    ...citationsFor(record, "spatial"),
    ...citationsFor(record, "dates"),
    ...citationsFor(record, "architecture"),
    ...citationsFor(record, "people"),
    ...getLocation(record).evidence,
  ];
  const refs = uniqueReferences(evidence);
  const sources: SelectionSourceRow[] = refs.map((ref) => ({
    label: ref.label,
    href: ref.href,
    owner: ref.owner,
    locators: ref.locators,
  }));

  const emptyTabs: AtlasPanelTab[] = [];
  if (!nearby.length) emptyTabs.push("nearby");
  if (!architect.length) emptyTabs.push("architect");
  if (!style.length) emptyTabs.push("style");
  if (!eraRows.length) emptyTabs.push("era");
  if (!sources.length) emptyTabs.push("sources");

  const address = record.addresses?.[0]?.text ? displayAddress(record.addresses[0].text) : null;

  return {
    id,
    name: record.canonical_name,
    borough: record.borough,
    address,
    status: record.status?.value ?? "unknown",
    year: yearFor(record),
    roofFt: roofFt(record),
    photoUrl: photos[0]?.path ?? null,
    architectName,
    styleLabel: styleLabelText,
    eraLabel,
    lng: point.lon,
    lat: point.lat,
    outline: catalogOutlineGeometryFor(id),
    nearby,
    architect,
    style,
    era: eraRows,
    sources,
    emptyTabs,
    blurb: record.research.stage === "source_indexed" ? null : record.significance.reason || null,
    architectSlug: archKey && search.architects.some((item) => item.key === archKey) ? atlasSlugFromKey(archKey) : null,
    styleSlug: styleLabelText && resolveStyle(atlasSlugFromKey(keyOf(styleLabelText))) ? atlasSlugFromKey(keyOf(styleLabelText)) : null,
    photos: selectionPhotos(photos, record.canonical_name),
  };
}