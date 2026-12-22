import { loadAtlasPointsPayload } from "@/lib/atlas-client-data";
import { baseStyle } from "@/lib/map-style";
import type { StyleSpecification } from "maplibre-gl";

let maplibrePromise: Promise<typeof import("maplibre-gl")> | null = null;
let basemapPromise: Promise<StyleSpecification> | null = null;

export function loadMapLibre() {
  if (!maplibrePromise) {
    maplibrePromise = import("maplibre-gl");
  }
  return maplibrePromise;
}

export function loadBasemapStyle() {
  if (!basemapPromise) {
    basemapPromise = fetch(baseStyle).then((response) => {
      if (!response.ok) throw new Error("basemap");
      return response.json() as Promise<StyleSpecification>;
    });
  }
  return basemapPromise;
}

/** Start map engine, catalog points, and basemap JSON as soon as the home page loads. */
export function warmAtlasHome() {
  // PlayMap handles failures when it consumes these cached requests.
  void Promise.allSettled([loadAtlasPointsPayload(), loadMapLibre(), loadBasemapStyle()]);
}