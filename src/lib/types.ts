import type { FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";

export type CatalogDate = {
  start: string | null;
  end: string | null;
  precision: string;
  approximate: boolean;
};

export type Evidence = {
  source_id: string;
  locator: string | null;
  url: string | null;
  source_date: string | null;
  accessed_on: string | null;
  paths?: string[];
};

export type Source = {
  source_id: string;
  title: string;
  owner: string;
  url: string;
  reuse?: string;
};

export type BuildingPhoto = {
  entity_id: string;
  url: string;
  title: string;
  creator: string | null;
  credit: string | null;
  rights: string;
  license_url: string | null;
  depicted_date: CatalogDate | null;
  path: string;
  width: number;
  height: number;
  alt: string;
  caption: string;
  changes: string | null;
};

export type CatalogPoint = {
  lon: number;
  lat: number;
  method: string;
  accuracy_m: number | null;
  as_of: string | null;
};

export type CatalogGeometry = {
  entity_id: string;
  geometry: MultiPolygon | Polygon;
  condition: string;
  role: string;
  evidence: Evidence[];
};

export type TimelineEvent = { type: string; date: CatalogDate | null; description: string };
export type StatusEvent = {
  entity_id: string;
  status: string;
  event: string;
  date: CatalogDate | null;
  date_role: string;
  is_catalog_summary: boolean;
  basis: string | null;
  evidence: Evidence[];
};

export type Relationship = { type: string; target_id: string; description: string | null };

export type Building = {
  id: string;
  canonical_name: string;
  aliases: { name: string; kind: string }[] | null;
  borough: string;
  neighborhood: string | null;
  addresses: { text: string; kind: string }[] | null;
  status: { value: string; as_of: CatalogDate | null; basis: string | null } | null;
  dates: Record<string, CatalogDate | null>;
  era: string | null;
  spatial: { point: CatalogPoint | null } | null;
  measurements: {
    heights: { type: string; value: number; unit: string; reference: string | null; condition: string }[] | null;
    floor_counts: { type: string; value: number; condition: string; note: string | null }[] | null;
  } | null;
  architecture: {
    building_type: string | null;
    styles: string[] | null;
    materials: string[] | null;
    structural_systems: string[] | null;
    design_features: string[] | null;
    engineering_features: string[] | null;
  } | null;
  use: { original: string[] | null; current: string[] | null; as_of: CatalogDate | null } | null;
  people: { name: string; role: string }[] | null;
  chronology: TimelineEvent[] | null;
  records_and_firsts: string[] | null;
  cultural_history: string[] | null;
  fun_facts: string[] | null;
  visual_identifiers: string[] | null;
  viewing: string[] | null;
  relationships: Relationship[] | null;
  significance: { tier: string; tags: string[] | null; reason: string };
  research: { stage: string; flags: string[] | null };
  evidence: Evidence[];
  alternatives: { path: string; value: unknown; source_id: string; locator: string | null; reason_for_preference: string | null }[] | null;
};

export type BuildingSummary = {
  id: string;
  name: string;
  borough: string;
  address: string | null;
  status: string;
  year: string | null;
  type: string | null;
  alias: string | null;
};

export type MapMarker = {
  id: string;
  name: string;
  status: string;
  tier: string;
  /** Mapped roof height in feet for draw order; 0 when unknown. */
  h: number;
};
export type CatalogMarkers = FeatureCollection<Point, MapMarker>;
export type CatalogOutlines = FeatureCollection<Polygon | MultiPolygon>;

export type ImageBox = { left: number; top: number; right: number; bottom: number };

export type VisualTarget = {
  entity_id: string;
  identification: "source_identified" | "visually_identified" | "tentative";
  image_box: ImageBox | null;
  confidence: number | null;
  notes: string;
  evidence: Evidence[];
};

export type ViewObservation = {
  id: string;
  kind: string;
  captured_on: CatalogDate | null;
  media: { title: string; item_url: string; creator: string | null; rights: string; license_url: string | null } | null;
  targets: VisualTarget[];
  evidence: Evidence[];
  notes: string | null;
};

export type Viewpoint = {
  id: string;
  name: string;
  kind: string;
  location_description: string;
  evidence: Evidence[];
  observations: ViewObservation[];
};
