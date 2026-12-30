import { parseAtlasFilters, writeAtlasFilters, type AtlasFilters } from "./atlas-filters";
import { parseTimeYear } from "./play-time";
import type { Look } from "./sightlines";
import { wrap, type Viewpoint } from "./skyline-view";

export type AtlasPanelTab = "nearby" | "architect" | "style" | "era" | "sources";

const TABS: AtlasPanelTab[] = ["nearby", "architect", "style", "era", "sources"];

export function parseAtlasPanelTab(value: string | undefined): AtlasPanelTab {
  if (value && TABS.includes(value as AtlasPanelTab)) return value as AtlasPanelTab;
  return "nearby";
}

/** Where the little person stands on the map, and the way they face. */
export type StreetStand = Viewpoint & { bearing: number };
const LOOK_KEYS: Look[] = ["whole", "close", "far"];

/** "-73.98565,40.74844,29" */
export function parseStand(value: string | null): StreetStand | null {
  const parts = value?.split(",") ?? [];
  const [lng, lat, bearing] = parts.map(Number);
  if (parts.length !== 3 || parts.some((part) => !part.trim()) || ![lng, lat, bearing].every(Number.isFinite) || Math.abs(lng) > 180 || Math.abs(lat) > 85) return null;
  return { lng, lat, bearing: wrap(bearing) };
}

export type AtlasHomeParams = {
  sel: string | null;
  tab: AtlasPanelTab;
  at: string | undefined;
  filters: AtlasFilters;
  /** Year on the time slider; null means today. */
  year: number | null;
  stand: StreetStand | null;
  /** Which view the chosen building is lit up for; null while it is not lit. */
  light: Look | null;
};

export function readAtlasHomeParams(search: string): AtlasHomeParams {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const sel = params.get("sel");
  return {
    sel: sel && sel.length > 0 ? sel : null,
    tab: parseAtlasPanelTab(params.get("tab") ?? undefined),
    at: params.get("at") ?? undefined,
    filters: parseAtlasFilters(params),
    year: parseTimeYear(params.get("year")),
    stand: parseStand(params.get("stand")),
    light: LOOK_KEYS.find((look) => look === params.get("light")) ?? null,
  };
}

export function buildAtlasHomeSearch(input: {
  sel?: string | null;
  tab?: AtlasPanelTab;
  at?: string;
  filters?: AtlasFilters;
  year?: number | null;
  stand?: StreetStand | null;
  light?: Look | null;
}): string {
  const params = new URLSearchParams();
  if (input.at) params.set("at", input.at);
  if (input.sel) {
    params.set("sel", input.sel);
    if (input.tab && input.tab !== "nearby") params.set("tab", input.tab);
    if (input.light) params.set("light", input.light);
  }
  if (input.filters) writeAtlasFilters(params, input.filters);
  if (input.year) params.set("year", String(input.year));
  if (input.stand) params.set("stand", `${input.stand.lng.toFixed(5)},${input.stand.lat.toFixed(5)},${Math.round(wrap(input.stand.bearing)) % 360}`);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function atlasHomePath(input: {
  sel?: string | null;
  tab?: AtlasPanelTab;
  at?: string;
  filters?: AtlasFilters;
  year?: number | null;
  stand?: StreetStand | null;
  light?: Look | null;
}) {
  return `/${buildAtlasHomeSearch(input)}`;
}