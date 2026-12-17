import type { Map as MapLibreMap } from "maplibre-gl";

// Feature state belongs to a specific source instance, replaced on style changes.
const dimmedBySource = new WeakMap<object, Set<string>>();

export function syncAtlasFilterDimming(map: MapLibreMap, next: Set<string>) {
  const source = map.getSource("catalog");
  if (!source) return;
  const previous = dimmedBySource.get(source) ?? new Set<string>();
  for (const id of previous) {
    if (!next.has(id)) map.setFeatureState({ source: "catalog", id }, { dimmed: false });
  }
  for (const id of next) {
    if (!previous.has(id)) map.setFeatureState({ source: "catalog", id }, { dimmed: true });
  }
  dimmedBySource.set(source, next);
}
