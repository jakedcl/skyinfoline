import type { AtlasListBuilding } from "@/lib/atlas-home-data";
import type { AtlasPoint } from "@/lib/atlas";
import type { AtlasSelectionDetail } from "@/lib/atlas-selection-detail";

/** Minimal detail for instant panel paint while `/data/selection` loads. */
export function atlasSelectionPlaceholder(
  summary: AtlasListBuilding,
  point: AtlasPoint | undefined,
): AtlasSelectionDetail {
  return {
    id: summary.id,
    name: summary.name,
    borough: summary.borough ?? "",
    address: summary.address,
    status: summary.status,
    year: summary.year ?? null,
    roofFt: null,
    photoUrl: summary.photoUrl,
    architectName: null,
    styleLabel: null,
    eraLabel: null,
    lng: point?.lng ?? 0,
    lat: point?.lat ?? 0,
    outline: null,
    nearby: [],
    architect: [],
    style: [],
    era: [],
    sources: [],
    emptyTabs: ["nearby", "architect", "style", "era", "sources"],
  };
}