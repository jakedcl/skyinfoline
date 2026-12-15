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
import { baseStyle, blankStyle } from "@/lib/map-style";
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

    let cancelled = false;
    let dispose: (() => void) | undefined;
    const basemapRequest = new AbortController();

    void import("maplibre-gl").then((maplibre) => {
      if (cancelled) return;
      maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());

      const feature = markers.features[0];
      const coordinates: [number, number] = feature?.geometry.type === "Point"
        ? [feature.geometry.coordinates[0], feature.geometry.coordinates[1]]
        : [-74, 40.7];

      const map = new maplibre.Map({
        container: element,
        style: blankStyle,
        center: coordinates,
        zoom: 16.2,
        pitch: EXPLORE_3D_PITCH,
        bearing: -24,
        maxPitch: 68,
        scrollZoom: false,
        cooperativeGestures: true,
        touchPitch: false,
        attributionControl: { compact: true },
      });
      map.dragRotate.enable();
      map.touchZoomRotate.enableRotation();

      let failed = false;
      let initialized = false;

      dispose = () => {
        basemapRequest.abort();
        window.clearTimeout(basemapTimeout);
        detachPins?.();
        map.remove();
      };

      const apply3d = (target: MapLibreMap) => {
        syncExplore3dLayers(target, true, null);
        applyExplore3dCamera(target, true, false);
        setExplore3dHighlight(target, null);
      };

      let detachPins: (() => void) | undefined;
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
        if (cancelled || initialized) return;
        initialized = true;
        addLayers();
        setLoadState(failed ? "fallback" : "ready");
      };

      map.on("style.load", ready);

      const fallBack = () => {
        if (cancelled || failed) return;
        failed = true;
        setLoadState("fallback");
      };

      const basemapTimeout = window.setTimeout(() => {
        basemapRequest.abort();
        fallBack();
      }, 3500);

      void fetch(baseStyle, { signal: basemapRequest.signal }).then((response) => {
        if (!response.ok) throw new Error("Basemap unavailable");
        return response.json() as Promise<import("maplibre-gl").StyleSpecification>;
      }).then((style) => {
        if (cancelled || failed) return;
        map.setStyle(withExploreBasemapBuildings(style), { diff: false });
      }).catch(fallBack).finally(() => window.clearTimeout(basemapTimeout));
    });

    return () => {
      cancelled = true;
      dispose?.();
    };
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