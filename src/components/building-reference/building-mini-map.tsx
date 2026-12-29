"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  applyExplore3dCamera,
  EXPLORE_3D_PITCH,
  setExplore3dHighlight,
  syncExplore3dLayers,
  withExploreBasemapBuildings,
} from "@/lib/map-basemap-3d";
import { addCatalogPinLayers, attachCatalogPinHandlers } from "@/lib/map-pins";
import { bootstrapLegacyMap } from "@/lib/map-bootstrap";
import type { CatalogMarkers, CatalogOutlines } from "@/lib/types";
import type { Map as MapLibreMap } from "maplibre-gl";

type Props = {
  markers: CatalogMarkers;
  outlines?: CatalogOutlines;
  buildingId: string;
  mapHref: string;
};

export function BuildingMiniMap({ markers, outlines, buildingId, mapHref }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "fallback">("loading");

  useEffect(() => {
    const element = container.current;
    if (!element) return;

    let detachPins: (() => void) | undefined;
    const feature = markers.features[0];
    const coordinates: [number, number] = feature?.geometry.type === "Point"
      ? [feature.geometry.coordinates[0], feature.geometry.coordinates[1]]
      : [-74, 40.7];

    return bootstrapLegacyMap({
      options: () => ({
        container: element,
        center: coordinates,
        zoom: 16.2,
        pitch: EXPLORE_3D_PITCH,
        bearing: -24,
        maxPitch: 68,
        scrollZoom: false,
        cooperativeGestures: true,
        touchPitch: false,
        attributionControl: { compact: true },
      }),
      setup(map, _maplibre, lifecycle) {
        map.dragRotate.enable();
        map.touchZoomRotate.enableRotation();

        let initialized = false;

        const apply3d = (target: MapLibreMap) => {
          syncExplore3dLayers(target, true, null);
          applyExplore3dCamera(target, true, false);
          setExplore3dHighlight(target, null);
        };

        const addLayers = () => {
          if (map.getSource("catalog")) return;
          if (outlines) {
            map.addSource("catalog-outline", { type: "geojson", data: outlines });
            map.addLayer({
              id: "catalog-outline-fill", source: "catalog-outline", type: "fill",
              paint: { "fill-color": "#ae4d30", "fill-opacity": 0.22 },
            });
            map.addLayer({
              id: "catalog-outline-line", source: "catalog-outline", type: "line",
              paint: { "line-color": "#8c3521", "line-width": 1.5 },
            });
          }
          map.addSource("catalog", {
            type: "geojson",
            data: markers,
            promoteId: "id",
          });
          addCatalogPinLayers(map);
          detachPins = attachCatalogPinHandlers(map, "catalog", { initialSelectedId: buildingId });
          apply3d(map);
        };

        const ready = () => {
          if (lifecycle.cancelled || initialized) return;
          initialized = true;
          addLayers();
          setLoadState(lifecycle.failed ? "fallback" : "ready");
        };

        map.on("style.load", ready);

      },
      transformStyle: withExploreBasemapBuildings,
      onFallback: () => setLoadState("fallback"),
      onError: () => setLoadState("fallback"),
      onDispose: () => detachPins?.(),
    });
  }, [buildingId, markers, outlines]);

  return (
    <div className="ref-mini-map">
      <div className="map-panel map-detail" role="region" aria-label="Building location preview">
        <div className="map-canvas" ref={container} />
        {loadState === "loading" && <p className="map-notice" role="status">Loading map…</p>}
        {loadState === "fallback" && <p className="map-notice" role="status">Map preview unavailable.</p>}
      </div>
      <Link className="ref-mini-map-link" href={mapHref}>Open on the map</Link>
    </div>
  );
}