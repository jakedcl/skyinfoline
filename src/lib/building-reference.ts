import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  citationsFor, getBuilding, getBuildingPhotos, getLocation, getStatusEvents, publicBuildings, sourceLink,
  uniqueReferences,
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

export type NearbyRow = {
  id: string;
  name: string;
  meters: number;
  walkMinutes: number;
  year: number | null;
  styleLabel: string | null;
  photoPath: string | null;
  photoAlt: string;
};

export type PeerCard = {
  id: string;
  name: string;
  year: number | null;
  photoPath: string | null;
  photoAlt: string;
};

export type StyleNav = {
  styleKey: string;
  styleName: string;
  year: number | null;
  position: number;
  total: number;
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
  nextLandmark: { id: string; name: string; designation: string } | null;
  architectKey: string | null;
  architectName: string | null;
  architectVariants: string[];
  architectPeers: number;
  architectCards: PeerCard[];
  styleKeys: string[];
  primaryStyle: StyleNav | null;
  styleCards: PeerCard[];
  era: string | null;
  eraLabel: string | null;
  eraPeers: number;
  eraCards: PeerCard[];
  sections: { id: string; label: string }[];
  notes: { id: string; title: string; lines: { text: string; paths: string[] }[] }[];
  timeline: { date: string | null; text: string; paths: string[] }[];
  taxLotRows: ReturnType<typeof publicRecordRows>;
  catalogRows: ReturnType<typeof publicRecordRows>;
  landmarkDesignation: string | null;
};

function yearFor(record: Building): number | null {
  const date = record.dates?.opening ?? record.dates?.completion ?? record.dates?.construction;
  if (!date?.start) return null;
  const year = Number.parseInt(date.start.slice(0, 4), 10);
  return Number.isFinite(year) ? year : null;
}

function catalogStyleKeysFor(record: Building): string[] {
  const keys = new Set<string>();
  for (const raw of record.architecture?.styles ?? []) {
    for (const style of parseStyles(raw)) {
      const key = keyOf(style.name);
      if (key) keys.add(key);
    }
  }
  return [...keys];
}

function styleKeysFor(record: Building): string[] {
  const keys = new Set(catalogStyleKeysFor(record));
  const recorded = officialFactsFor(record.id).find((fact) => fact.field === "style")?.value;
  if (typeof recorded === "string") {
    for (const style of parseStyles(recorded)) {
      const key = keyOf(style.name);
      if (key) keys.add(key);
    }
  }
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

const dataDir = existsSync(path.join(process.cwd(), ".catalog", "buildings.jsonl")) ? ".catalog" : "catalog";

type ArchitectAliasEntry = { alias: string; canonical: string };

function loadArchitectAliases(): { byAliasKey: Map<string, string>; entries: ArchitectAliasEntry[] } {
  const file = path.join(process.cwd(), dataDir, "architect-aliases.json");
  const fallback = path.join(process.cwd(), "catalog", "architect-aliases.json");
  const text = readFileSync(existsSync(file) ? file : fallback, "utf8");
  const json = JSON.parse(text) as { entries: ArchitectAliasEntry[] };
  const byAliasKey = new Map<string, string>();
  for (const { alias, canonical } of json.entries) byAliasKey.set(keyOf(alias), canonical);
  return { byAliasKey, entries: json.entries };
}

const { byAliasKey: architectAliasMap } = loadArchitectAliases();

function creditCountsAsArchitect(role: string | null) {
  if (!role) return true;
  if (role === "builder" || role === "contractor" || role === "engineer" || role === "landscape architect") return false;
  return true;
}

function architectKeyForName(name: string): string | null {
  const canonical = architectAliasMap.get(keyOf(name)) ?? name;
  const key = keyOf(canonical);
  return key || null;
}

function rawCreditMentionsArchitect(raw: string, architectKey: string, personRole?: string | null) {
  for (const credit of parseDesigners(raw)) {
    const role = credit.role ?? personRole ?? null;
    if (!creditCountsAsArchitect(role)) continue;
    if (architectKeyForName(credit.name) === architectKey) return true;
  }
  return false;
}

function architectVariantLabels(
  architectKey: string | null,
  derived: ReturnType<typeof atlasDerived>,
): string[] {
  if (!architectKey) return [];
  const variants = new Set<string>();

  for (const id of derived.groupings.architect[architectKey] ?? []) {
    const record = getBuilding(id);
    if (!record) continue;
    for (const person of record.people ?? []) {
      const raw = person.name?.trim();
      if (raw && rawCreditMentionsArchitect(raw, architectKey, person.role)) variants.add(raw);
    }
    const recorded = officialFactsFor(record.id).find((fact) => fact.field === "architect_as_recorded")?.value;
    if (typeof recorded === "string") {
      const raw = recorded.trim();
      if (raw && rawCreditMentionsArchitect(raw, architectKey)) variants.add(raw);
    }
  }

  return [...variants].sort((a, b) => a.localeCompare(b));
}

/** Match phase 6 style pages: `architecture.styles` must include the style label as recorded. */
function catalogStyleYearSequence(styleName: string, buildingId: string) {
  const collator = new Intl.Collator("en-US", { numeric: true });
  const ordered = publicBuildings
    .filter((record) => (record.architecture?.styles ?? []).includes(styleName))
    .map((record) => ({
      id: record.id,
      year: yearFor(record),
      name: record.canonical_name,
    }))
    .sort((a, b) => {
      const ya = a.year ?? Number.POSITIVE_INFINITY;
      const yb = b.year ?? Number.POSITIVE_INFINITY;
      return ya - yb || collator.compare(a.name, b.name) || a.id.localeCompare(b.id);
    });
  const index = ordered.findIndex((item) => item.id === buildingId);
  if (index < 0) return null;
  return {
    position: index + 1,
    total: ordered.length,
    prev: index > 0 ? ordered[index - 1] : null,
    next: index < ordered.length - 1 ? ordered[index + 1] : null,
  };
}

function peerCardsFor(ids: string[], excludeId: string, limit = 4): PeerCard[] {
  const cards: PeerCard[] = [];
  for (const peerId of ids) {
    if (peerId === excludeId) continue;
    const peer = getBuilding(peerId);
    if (!peer) continue;
    const [photo] = getBuildingPhotos(peerId);
    cards.push({
      id: peerId,
      name: peer.canonical_name,
      year: yearFor(peer),
      photoPath: photo?.path ?? null,
      photoAlt: photo?.alt ?? peer.canonical_name,
    });
    if (cards.length >= limit) break;
  }
  return cards;
}

function landmarkDesignation(building: Building): string | null {
  const lp = officialFactsFor(building.id).find((fact) => fact.field === "lpc_designation")?.value;
  if (lp && typeof lp === "object" && lp !== null && "type" in lp) {
    const type = (lp as { type?: string }).type;
    if (type && type !== "Historic District") return type;
  }
  if (building.significance?.tags?.includes("individual_landmark")) return "Individual Landmark";
  if (building.chronology?.some((event) => /individual designation/i.test(event.description))) {
    return "Individual Landmark";
  }
  return null;
}

function sameLandmarkDesignation(a: string | null, b: string | null) {
  if (!a || !b) return false;
  return a.toLowerCase() === b.toLowerCase();
}

function styleLabelForPeer(peer: Building): string | null {
  const keys = styleKeysFor(peer);
  return keys[0] ? styleNameForKey(keys[0], peer) : null;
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

function heightText(building: Building): string | null {
  const roof = building.measurements?.heights?.find((height) =>
    height.type === "roof" && height.unit === "ft" && height.condition === "observed" &&
    height.reference === "lowest_building_ground" && height.value > 0,
  );
  if (roof) return `${roof.value.toLocaleString("en-US")} ft (mapped roof)`;
  const reported = building.measurements?.heights?.[0];
  if (reported?.type !== "reported" || reported.unit !== "ft" || !(reported.value > 0)) return null;
  return `${reported.value.toLocaleString("en-US")} ft (${reported.condition === "planned" ? "planned" : "reported"})`;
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
  const catalogStyleKeys = catalogStyleKeysFor(building);
  const sequenceStyleKey = catalogStyleKeys[0] ?? null;

  let primaryStyle: StyleNav | null = null;
  if (sequenceStyleKey) {
    const sequenceStyleName = styleNameForKey(sequenceStyleKey, building);
    const sequence = catalogStyleYearSequence(sequenceStyleName, building.id);
    primaryStyle = {
      styleKey: sequenceStyleKey,
      styleName: sequenceStyleName,
      year: yearFor(building),
      position: sequence?.position ?? 0,
      total: sequence?.total ?? 0,
      prev: sequence?.prev ? { id: sequence.prev.id, name: sequence.prev.name } : null,
      next: sequence?.next ? { id: sequence.next.id, name: sequence.next.name } : null,
    };
  }

  const nearby: NearbyRow[] = [];
  if (mapped && point) {
    for (const peerId of derived.nearbyFor(building.id)) {
      if (peerId === building.id) continue;
      const peer = getBuilding(peerId);
      const peerLoc = peer ? getLocation(peer).point : null;
      if (!peer || !peerLoc) continue;
      const meters = distanceMeters(
        { lat: point.lat, lon: point.lon },
        { lat: peerLoc.lat, lon: peerLoc.lon },
      );
      const [photo] = getBuildingPhotos(peerId);
      nearby.push({
        id: peerId,
        name: peer.canonical_name,
        meters,
        walkMinutes: Math.max(1, Math.round(meters / 80)),
        year: yearFor(peer),
        styleLabel: styleLabelForPeer(peer),
        photoPath: photo?.path ?? null,
        photoAlt: photo?.alt ?? peer.canonical_name,
      });
    }
  }

  const designation = landmarkDesignation(building);
  let nextLandmark: BuildingReference["nextLandmark"] = null;
  if (designation) {
    const match = nearby.find((row) => {
      const peer = getBuilding(row.id);
      return peer && sameLandmarkDesignation(landmarkDesignation(peer), designation);
    });
    if (match) nextLandmark = { id: match.id, name: match.name, designation };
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

  const height = heightText(building);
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
  const allPublicRows = publicRecordRows(officialFactsFor(building.id), {
    hasOwnFloors: Boolean(building.measurements?.floor_counts?.length),
  });
  const taxLotRows = allPublicRows.filter((row) => row.note === "tax lot record");
  const catalogRows = allPublicRows.filter((row) => row.note !== "tax lot record");
  if (taxLotRows.length) sections.push({ id: "tax-lot", label: "Tax lot record" });
  if (catalogRows.length) sections.push({ id: "records", label: "Public records" });
  if (timeline.length) sections.push({ id: "timeline", label: "Timeline" });
  if (architectKey && architectName) sections.push({ id: "same-architect", label: "Same architect" });
  if (sequenceStyleKey ?? styleKeys[0]) sections.push({ id: "same-style", label: "Same style" });
  if (era) sections.push({ id: "same-era", label: "Same era" });
  sections.push({ id: "nearby", label: "Nearby" });
  sections.push({ id: "sources", label: "Sources" });

  const architectPeers = architectKey ? (derived.groupings.architect[architectKey]?.length ?? 0) : 0;
  const eraPeers = era ? (derived.groupings.era[era]?.length ?? 0) : 0;
  const architectVariants = architectVariantLabels(architectKey, derived);
  const architectCards = architectKey ? peerCardsFor(derived.groupings.architect[architectKey] ?? [], building.id) : [];
  const styleGroupKey = styleKeys[0] ?? null;
  const styleCards = styleGroupKey ? peerCardsFor(derived.groupings.style[styleGroupKey] ?? [], building.id) : [];
  const eraCards = era ? peerCardsFor(derived.groupings.era[era] ?? [], building.id) : [];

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
    nextLandmark,
    architectKey,
    architectName,
    architectVariants,
    architectPeers,
    architectCards,
    styleKeys,
    primaryStyle,
    styleCards,
    era,
    eraLabel: era ? (eraNames[era] ?? humanize(era)) : null,
    eraPeers,
    eraCards,
    sections,
    notes,
    timeline,
    taxLotRows,
    catalogRows,
    landmarkDesignation: designation,
  };
}

export function mapHomeHref(id: string, point: { lat: number; lon: number } | null) {
  if (!point) return null;
  const at = `${point.lon},${point.lat},16,55,-15`;
  return `/?sel=${encodeURIComponent(id)}&at=${at}`;
}

/** Phase 6 index routes: vocabulary keys with spaces become hyphen slugs. */
export function atlasSlugFromKey(key: string) {
  return key.trim().replace(/\s+/g, "-");
}

export function architectIndexPath(key: string) {
  return `/architects/${encodeURIComponent(atlasSlugFromKey(key))}`;
}

export function styleIndexPath(key: string) {
  return `/styles/${encodeURIComponent(atlasSlugFromKey(key))}`;
}

export function formatRecordedArchitectSpellings(variants: string[]): string | undefined {
  if (!variants.length) return undefined;
  const body = variants.join("; ");
  if (body.endsWith(".")) return `Recorded spellings include ${body}`;
  return `Recorded spellings include ${body}.`;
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