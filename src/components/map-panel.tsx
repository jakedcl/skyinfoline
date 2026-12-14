"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  addCatalogPinLayers,
  attachCatalogPinHandlers,
  syncCatalogPinSelection,
} from "@/lib/map-pins";
import { blankStyle, baseStyle } from "@/lib/map-style";
import { buildingPath } from "@/lib/presentation";
import { StatusLabel } from "./building-row";
import type { CatalogMarkers, CatalogOutlines, MapMarker } from "@/lib/types";
import type { Map as MapLibreMap } from "maplibre-gl";

type Camera = { center: [number, number]; zoom: number };
type Props = {
  markers: CatalogMarkers;
  outlines?: CatalogOutlines;
  back?: string;
  detail?: boolean;
};

function readCamera(key: string): Camera | null {
  try {
    const text = sessionStorage.getItem(key);
    return text ? JSON.parse(text) as Camera : null;
  } catch {
    return null;
  }
}

function storeCamera(key: string, camera: Camera) {
  try {
    sessionStorage.setItem(key, JSON.stringify(camera));
  } catch {
    // Private browsing can block session storage.
  }
}

export function MapPanel({ markers, outlines, back, detail }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const selectedOnMapRef = useRef<string | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "fallback" | "error">("loading");
  const [selection, setSelection] = useState<MapMarker | null>(null);

  useEffect(() => {
    const element = container.current;
    if (!element) return;

    let cancelled = false;
    let dispose: (() => void) | undefined;
    let detachPins: (() => void) | undefined;

    void import("maplibre-gl").then((maplibre) => {
      if (cancelled) return;
      maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());
      const first = markers.features[0];
      const storageKey = back ? "skyinfoline-map:" + back : null;
      const saved = storageKey ? readCamera(storageKey) : null;
      const coordinates = first?.geometry.coordinates as [number, number] | undefined;
      const detailId = detail && markers.features.length === 1
        ? (markers.features[0].properties?.id ?? null)
        : null;

      const map = new maplibre.Map({
        container: element,
        style: blankStyle,
        center: saved?.center ?? coordinates ?? [-73.975, 40.704],
        zoom: saved?.zoom ?? (markers.features.length === 1 ? 15.3 : 10),
        scrollZoom: false,
        cooperativeGestures: true,
        attributionControl: { compact: true },
      });
      mapRef.current = map;
      let failed = false;
      let initialized = false;
      let online = false;
      const basemapRequest = new AbortController();
      dispose = () => {
        basemapRequest.abort();
        window.clearTimeout(basemapTimeout);
        detachPins?.();
        map.remove();
        mapRef.current = null;
      };

      map.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");

      const addCatalogLayers = () => {
        if (map.getSource("catalog")) return;
        if (outlines) {
          map.addSource("catalog-outline", { type: "geojson", data: outlines });
          map.addLayer({
            id: "catalog-outline-fill", source: "catalog-outline", type: "fill",
            paint: { "fill-color": "#ae4d30", "fill-opacity": 0.24 },
          });
          map.addLayer({
            id: "catalog-outline-line", source: "catalog-outline", type: "line",
            paint: { "line-color": "#8c3521", "line-width": 2 },
          });
        }
        map.addSource("catalog", {
          type: "geojson",
          data: markers,
          promoteId: "id",
          attribution: "Building locations: SkyInfoLine catalog sources",
        });
        addCatalogPinLayers(map);
        detachPins?.();
        if (!detail) {
          detachPins = attachCatalogPinHandlers(map, "catalog", {
            initialSelectedId: null,
            onSelect: (marker) => {
              selectedOnMapRef.current = marker?.id ?? null;
              setSelection(marker);
            },
          });
        } else if (detailId) {
          selectedOnMapRef.current = detailId;
          detachPins = attachCatalogPinHandlers(map, "catalog", {
            initialSelectedId: detailId,
          });
        }
      };

      const layerReady = () => {
        if (cancelled) return;
        addCatalogLayers();
        if (initialized) return;
        initialized = true;
        if (!saved && markers.features.length > 1) {
          const bounds = new maplibre.LngLatBounds();
          for (const feature of markers.features) {
            bounds.extend(feature.geometry.coordinates as [number, number]);
          }
          map.fitBounds(bounds, { padding: 52, maxZoom: 14, duration: 0 });
        }
        setLoadState(failed ? "fallback" : "ready");
      };

      map.on("style.load", layerReady);

      if (storageKey) {
        map.on("moveend", () => {
          const center = map.getCenter();
          storeCamera(storageKey, { center: [center.lng, center.lat], zoom: map.getZoom() });
        });
      }

      const fallBack = () => {
        if (cancelled || failed) return;
        failed = true;
        setLoadState("fallback");
        if (online) map.setStyle(blankStyle, { diff: false });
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
        online = true;
        map.setStyle(style, { diff: false });
      }).catch(fallBack).finally(() => window.clearTimeout(basemapTimeout));

      map.on("error", ({ error }) => {
        if (/worker failed to load|webgl/i.test(error.message)) {
          setLoadState("error");
          return;
        }
        if (online && !map.getSource("catalog")) fallBack();
      });
    }).catch(() => {
      if (!cancelled) setLoadState("error");
    });

    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [back, detail, markers, outlines]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getSource("catalog")) return;
    const previous = selectedOnMapRef.current;
    const next = selection?.id ?? null;
    if (previous === next) return;
    syncCatalogPinSelection(map, "catalog", previous, next);
    selectedOnMapRef.current = next;
  }, [selection]);

  return (
    <div className={detail ? "map-panel map-detail" : "map-panel"}>
      <div className="map-canvas" ref={container} role="region" aria-label={detail ? "Building location map" : "Building results map"} />
      {loadState === "loading" && <p className="map-notice" role="status">Loading map…</p>}
      {loadState === "fallback" && <p className="map-notice" role="status">Basemap unavailable. Catalog locations are still shown.</p>}
      {loadState === "error" && <p className="map-notice" role="status">The map couldn’t load on this device.</p>}
      {selection && (
        <div className="map-selection" aria-live="polite">
          <StatusLabel status={selection.status} />
          <p>{selection.name}</p>
          <Link className="text-link" href={buildingPath(selection.id, back)}>Open building page</Link>
          <button type="button" className="close-selection" onClick={() => setSelection(null)} aria-label="Clear selection">×</button>
        </div>
      )}
    </div>
  );
}