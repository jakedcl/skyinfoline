import {
  citationsFor, getBuilding, getBuildingPhotos, getLocation, getStatusEvents, sourceLink, uniqueReferences,
} from "./catalog";
import { atlasDerived, atlasSearch, distanceMeters } from "./atlas";
import { officialFactsFor, publicRecordRows } from "./official-facts";
import {
  displayAddress, eraNames, humanize, showDate, statusLabel,
} from "./presentation";
import type { Building, Evidence } from "./types";
import { keyOf, parseDesigners, parseStyles } from "./vocab-normalize";

export type NumberedSource = { num: number; href: string; label: string; owner?: string; locators: string[] };

export type CheckFact = { note: string; href?: string; label?: string };

export type ReferenceField = {
  id: string;
  label: string;
  value: string;
  sourceNums: number[];
  checkFact?: CheckFact;
  muted?: boolean;
};

export type NearbyRow = { id: string; name: string; meters: number; walkMinutes: number };

export type StyleNav = {
  styleKey: string;
  styleName: string;
  year: number | null;
  prev: { id: string; name: string } | null;
  next: { id: string; name: string } | null;
};

export type BuildingReference = {
  building: Building;
  mapped: boolean;
  point: { lat: number; lon: number } | null;
  leadPhoto: ReturnType<typeof getBuildingPhotos>[number] | undefined;
  galleryPhotos: ReturnType<typeof getBuildingPhotos>;
  numbered: NumberedSource[];
  infobox: ReferenceField[];
  missing: string[];
  sparse: boolean;
  nearby: NearbyRow[];
  nextNearest: NearbyRow | null;
  architectKey: string | null;
  architectName: string | null;
  architectPeers: number;
  styleKeys: string[];
  primaryStyle: StyleNav | null;
  era: string | null;
  eraLabel: string | null;
  eraPeers: number;
  sections: { id: string; label: string }[];
  notes: { id: string; title: string; lines: { text: string; paths: string[] }[] }[];
  timeline: { date: string | null; text: string; paths: string[] }[];
  publicRows: ReturnType<typeof publicRecordRows>;
};

function yearFor(record: Building): number | null {
  const date = record.dates?.opening ?? record.dates?.completion ?? record.dates?.construction;
  if (!date?.start) return null;
  const year = Number.parseInt(date.start.slice(0, 4), 10);
  return Number.isFinite(year) ? year : null;
}

function styleKeysFor(record: Building): string[] {
  const keys = new Set<string>();
  const addRaw = (raw: string) => {
    for (const style of parseStyles(raw)) {
      const key = keyOf(style.name);
      if (key) keys.add(key);
    }
  };
  for (const raw of record.architecture?.styles ?? []) addRaw(raw);
  const recorded = officialFactsFor(record.id).find((fact) => fact.field === "style")?.value;
  if (typeof recorded === "string") addRaw(recorded);
  return [...keys];
}

function primaryArchitect(record: Building): { key: string | null; name: string | null } {
  const search = atlasSearch().architects;
  for (const person of record.people ?? []) {
    if (!person.name?.trim()) continue;
    for (const credit of parseDesigners(person.name)) {
      const key = keyOf(credit.name);
      const hit = search.find((arch) => arch.key === key);
      if (hit) return { key: hit.key, name: hit.name };
      if (key) return { key, name: credit.name };
    }
  }
  const recorded = officialFactsFor(record.id).find((fact) => fact.field === "architect_as_recorded")?.value;
  if (typeof recorded === "string" && recorded.trim()) {
    const credit = parseDesigners(recorded)[0];
    if (credit) {
      const key = keyOf(credit.name);
      const hit = search.find((arch) => arch.key === key);
      return { key: hit?.key ?? key, name: hit?.name ?? credit.name };
    }
  }
  return { key: null, name: null };
}

function styleNameForKey(key: string, record: Building): string {
  for (const raw of record.architecture?.styles ?? []) {
    for (const style of parseStyles(raw)) {
      if (keyOf(style.name) === key) return style.name;
    }
  }
  const recorded = officialFactsFor(record.id).find((fact) => fact.field === "style")?.value;
  if (typeof recorded === "string") {
    for (const style of parseStyles(recorded)) {
      if (keyOf(style.name) === key) return style.name;
    }
  }
  return atlasSearch().styles.find((item) => item.key === key)?.name ?? key;
}

function collectEvidence(building: Building, locationEvidence: Evidence[]): Evidence[] {
  const statusClaims = getStatusEvents(building.id).flatMap(({ evidence }) => evidence);
  return [...building.evidence, ...statusClaims, ...locationEvidence];
}

function buildNumbered(evidence: Evidence[]): NumberedSource[] {
  const links = uniqueReferences(evidence);
  return links.map((link, index) => ({
    num: index + 1,
    href: link.href,
    label: link.label,
    owner: link.owner,
    locators: link.locators,
  }));
}

export function sourceNumsFor(numbered: NumberedSource[], claims: Evidence[]): number[] {
  const nums = new Set<number>();
  for (const claim of claims) {
    const link = sourceLink(claim.source_id, claim.url);
    if (!link) continue;
    const row = numbered.find((item) => item.href === link.href);
    if (row) nums.add(row.num);
  }
  return [...nums].sort((a, b) => a - b);
}

const notRecorded = "Not yet recorded";

function roofHeightText(building: Building): string | null {
  const roof = building.measurements?.heights?.find((height) =>
    height.type === "roof" && height.unit === "ft" && height.condition === "observed" &&
    height.reference === "lowest_building_ground" && height.value > 0,
  );
  return roof ? `${roof.value.toLocaleString("en-US")} ft (mapped roof)` : null;
}

function floorText(building: Building): { value: string; checkFact?: CheckFact; paths: string[] } | null {
  const count = building.measurements?.floor_counts?.[0];
  if (!count) return null;
  const paths = ["/measurements/floor_counts/0"];
  const unconfirmed = Boolean(count.note?.includes("unconfirmed"));
  const value = `${count.value}${unconfirmed ? " floors (unconfirmed)" : " floors"}`;
  const checkFact = count.note ? { note: count.note } : undefined;
  return { value, checkFact, paths };
}

function listMissing(building: Building, hasPhoto: boolean): string[] {
  const missing: string[] = [];
  if (!hasPhoto) missing.push("Licensed photo");
  if (!primaryArchitect(building).name) missing.push("Architect");
  if (!styleKeysFor(building).length) missing.push("Style");
  if (!building.era) missing.push("Era");
  if (!showDate(building.dates?.construction ?? building.dates?.opening ?? building.dates?.completion)) {
    missing.push("Construction or opening date");
  }
  if (!building.architecture?.building_type) missing.push("Building type");
  if (!building.use?.original?.length && !building.use?.current?.length) missing.push("Use");
  if (!building.cultural_history?.length) missing.push("History");
  if (!building.architecture?.materials?.length) missing.push("Materials");
  return missing;
}

export function buildBuildingReference(id: string): BuildingReference | null {
  const building = getBuilding(id);
  if (!building) return null;

  const { point, evidence: locationEvidence } = getLocation(building);
  const mapped = Boolean(point && Number.isFinite(point.lat) && Number.isFinite(point.lon));
  const [leadPhoto, ...galleryPhotos] = getBuildingPhotos(id);
  const allEvidence = collectEvidence(building, locationEvidence);
  const numbered = buildNumbered(allEvidence);
  const derived = atlasDerived();
  const { key: architectKey, name: architectName } = primaryArchitect(building);
  const styleKeys = styleKeysFor(building);
  const primaryStyleKey = styleKeys[0] ?? null;

  let primaryStyle: StyleNav | null = null;
  if (primaryStyleKey) {
    const chain = derived.styleYear[primaryStyleKey]?.[building.id];
    const nameOf = (peerId: string | null) => {
      if (!peerId) return null;
      const peer = getBuilding(peerId);
      return peer ? { id: peerId, name: peer.canonical_name } : null;
    };
    primaryStyle = {
      styleKey: primaryStyleKey,
      styleName: styleNameForKey(primaryStyleKey, building),
      year: chain?.year ?? yearFor(building),
      prev: nameOf(chain?.prev ?? null),
      next: nameOf(chain?.next ?? null),
    };
  }

  const nearby: NearbyRow[] = [];
  if (mapped && point) {
    for (const peerId of derived.nearby[building.id] ?? []) {
      if (peerId === building.id) continue;
      const peer = getBuilding(peerId);
      const peerLoc = peer ? getLocation(peer).point : null;
      if (!peer || !peerLoc) continue;
      const meters = distanceMeters(
        { lat: point.lat, lon: point.lon },
        { lat: peerLoc.lat, lon: peerLoc.lon },
      );
      nearby.push({
        id: peerId,
        name: peer.canonical_name,
        meters,
        walkMinutes: Math.max(1, Math.round(meters / 80)),
      });
    }
  }

  const infobox: ReferenceField[] = [];
  const push = (field: ReferenceField) => { infobox.push(field); };

  const status = building.status?.value ?? "unknown";
  push({
    id: "status",
    label: "Status",
    value: statusLabel(status) + (showDate(building.status?.as_of) ? ` (${showDate(building.status?.as_of)})` : ""),
    sourceNums: sourceNumsFor(numbered, citationsFor(building, "/status")),
  });

  const address = building.addresses?.[0]?.text;
  if (address) {
    push({
      id: "address",
      label: "Address",
      value: displayAddress(address),
      sourceNums: sourceNumsFor(numbered, citationsFor(building, "/addresses/0")),
    });
  }

  push({
    id: "borough",
    label: "Borough",
    value: building.borough,
    sourceNums: sourceNumsFor(numbered, citationsFor(building, "/borough")),
  });

  push({
    id: "neighborhood",
    label: "Neighborhood",
    value: building.neighborhood ?? notRecorded,
    sourceNums: [],
    muted: !building.neighborhood,
  });

  if (architectName) {
    push({
      id: "architect",
      label: "Architect",
      value: architectName,
      sourceNums: sourceNumsFor(numbered, [
        ...(building.people ?? []).flatMap((_, i) => citationsFor(building, `/people/${i}`)),
        ...citationsFor(building, "/people/0"),
      ]),
    });
  } else {
    push({ id: "architect", label: "Architect", value: notRecorded, sourceNums: [], muted: true });
  }

  if (styleKeys.length) {
    push({
      id: "style",
      label: "Style",
      value: styleKeys.map((key) => styleNameForKey(key, building)).join(", "),
      sourceNums: sourceNumsFor(numbered, citationsFor(building, "/architecture/styles")),
    });
  } else {
    push({ id: "style", label: "Style", value: notRecorded, sourceNums: [], muted: true });
  }

  const era = building.era;
  push({
    id: "era",
    label: "Era",
    value: era ? (eraNames[era] ?? humanize(era)) : notRecorded,
    sourceNums: era ? sourceNumsFor(numbered, citationsFor(building, "/era")) : [],
    muted: !era,
  });

  const opened = showDate(building.dates?.opening ?? building.dates?.completion ?? building.dates?.construction);
  push({
    id: "dates",
    label: "Date",
    value: opened ?? notRecorded,
    sourceNums: opened ? sourceNumsFor(numbered, [
      ...citationsFor(building, "/dates/opening"),
      ...citationsFor(building, "/dates/completion"),
      ...citationsFor(building, "/dates/construction"),
    ]) : [],
    muted: !opened,
  });

  const height = roofHeightText(building);
  if (height) {
    push({
      id: "height",
      label: "Height",
      value: height,
      sourceNums: sourceNumsFor(numbered, citationsFor(building, "/measurements/heights/0")),
    });
  }

  const floors = floorText(building);
  if (floors) {
    push({
      id: "floors",
      label: "Floors",
      value: floors.value,
      sourceNums: sourceNumsFor(numbered, citationsFor(building, floors.paths[0])),
      checkFact: floors.checkFact,
    });
  }

  if (building.architecture?.building_type) {
    push({
      id: "type",
      label: "Building type",
      value: building.architecture.building_type,
      sourceNums: sourceNumsFor(numbered, citationsFor(building, "/architecture/building_type")),
    });
  }

  push({
    id: "mapped",
    label: "Map",
    value: mapped ? "On the city map" : "Not mapped",
    sourceNums: mapped ? sourceNumsFor(numbered, citationsFor(building, "/spatial")) : [],
    muted: !mapped,
  });

  const missing = listMissing(building, Boolean(leadPhoto));
  const sparse = building.research.stage === "source_indexed" || missing.length >= 4;

  const notes: BuildingReference["notes"] = [];
  const addNoteSection = (id: string, title: string, field: string, lines: string[] | null | undefined) => {
    if (!lines?.length) return;
    notes.push({
      id,
      title,
      lines: lines.map((text, index) => ({
        text,
        paths: [`${field}/${index}`],
      })),
    });
  };
  addNoteSection("history", "History", "/cultural_history", building.cultural_history);
  addNoteSection("look-for", "What to look for", "/visual_identifiers", building.visual_identifiers);
  addNoteSection("design", "Design", "/architecture/design_features", building.architecture?.design_features);
  addNoteSection("engineering", "Engineering", "/architecture/engineering_features", building.architecture?.engineering_features);

  const timeline: BuildingReference["timeline"] = [];
  for (const [index, event] of (building.chronology ?? []).entries()) {
    timeline.push({
      date: showDate(event.date),
      text: event.description,
      paths: [`/chronology/${index}`],
    });
  }
  for (const [index, event] of getStatusEvents(building.id).entries()) {
    const text = !event.basis || event.basis.startsWith("The cited ") ? humanize(event.event) : event.basis;
    if (timeline.some((item) => item.text === text)) continue;
    timeline.push({
      date: showDate(event.date),
      text,
      paths: [`status-${index}`],
    });
  }
  timeline.sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));

  const sections: { id: string; label: string }[] = [];
  const profiled = building.research.stage !== "source_indexed" && building.significance.reason;
  if (profiled) sections.push({ id: "summary", label: "Summary" });
  if (sparse && missing.length) sections.push({ id: "gaps", label: "Not yet recorded" });
  sections.push({ id: "article", label: "Article" });
  if (notes.length) sections.push({ id: "notes", label: "Notes" });
  const publicRows = publicRecordRows(officialFactsFor(building.id), {
    hasOwnFloors: Boolean(building.measurements?.floor_counts?.length),
  });
  if (publicRows.length) sections.push({ id: "records", label: "Public records" });
  if (timeline.length) sections.push({ id: "timeline", label: "Timeline" });
  sections.push({ id: "nearby", label: "Nearby" });
  sections.push({ id: "sources", label: "Sources" });

  const architectPeers = architectKey ? (derived.groupings.architect[architectKey]?.length ?? 0) : 0;
  const eraPeers = era ? (derived.groupings.era[era]?.length ?? 0) : 0;

  return {
    building,
    mapped,
    point: mapped && point ? { lat: point.lat, lon: point.lon } : null,
    leadPhoto,
    galleryPhotos,
    numbered,
    infobox,
    missing,
    sparse,
    nearby,
    nextNearest: nearby[0] ?? null,
    architectKey,
    architectName,
    architectPeers,
    styleKeys,
    primaryStyle,
    era,
    eraLabel: era ? (eraNames[era] ?? humanize(era)) : null,
    eraPeers,
    sections,
    notes,
    timeline,
    publicRows,
  };
}

export function mapHomeHref(id: string, point: { lat: number; lon: number } | null) {
  if (!point) return null;
  const at = `${point.lon},${point.lat},16,55,-15`;
  return `/?sel=${encodeURIComponent(id)}&at=${at}`;
}

export function architectIndexPath(key: string) {
  return `/architects/${encodeURIComponent(key)}`;
}

export function styleIndexPath(key: string) {
  return `/styles/${encodeURIComponent(key)}`;
}

export function eraIndexPath(era: string) {
  return `/eras/${encodeURIComponent(era)}`;
}

export function claimsForPaths(building: Building, paths: string[]): Evidence[] {
  if (paths[0]?.startsWith("status-")) {
    const index = Number.parseInt(paths[0].slice("status-".length), 10);
    return getStatusEvents(building.id)[index]?.evidence ?? [];
  }
  return paths.flatMap((path) => citationsFor(building, path));
}