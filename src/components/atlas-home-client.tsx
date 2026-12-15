"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AtlasHomeListRow } from "@/components/atlas-home-list-row";
import type { AtlasCamera } from "@/lib/atlas-camera";
import {
  boroughFlyCamera,
  DEFAULT_ATLAS_CAMERA,
  serializeAtlasCamera,
} from "@/lib/atlas-camera";
import {
  ATLAS_BOROUGH_LAYER,
  ATLAS_COLUMNS_LAYER,
  ATLAS_COLUMNS_SOURCE,
  atlasColumnsGeoJson,
} from "@/lib/atlas-columns";
import { ATLAS_SLOW_START_MS, webglUnavailable } from "@/lib/atlas-device";
import type { AtlasListBuilding } from "@/lib/atlas-home-data";
import {
  addAtlasBoroughLabels,
  addAtlasColumnLayer,
  updateAtlasColumnExaggeration,
} from "@/lib/atlas-map-layers";
import type { AtlasPoint, AtlasPointsPayload } from "@/lib/atlas";
import { boundsFromMap, pointInLngLatBounds } from "@/lib/atlas-viewport";
import { addCatalogPinLayers, syncCatalogPinPitchAlignment } from "@/lib/map-pins";
import {
  applyExplore3dCamera,
  syncExplore3dLayers,
  withExploreBasemapBuildings,
} from "@/lib/map-basemap-3d";
import { baseStyle, blankStyle } from "@/lib/map-style";
import type { CatalogMarkers } from "@/lib/types";
import type { FeatureCollection, Point } from "geojson";
import type { Map as MapLibreMap } from "maplibre-gl";

type Props = {
  initialCamera: AtlasCamera;
  initialBuildings: AtlasListBuilding[];
  initialCount: number;
  markers: CatalogMarkers;
  boroughLabels: FeatureCollection<Point>;
  summariesById: Record<string, AtlasListBuilding>;
};

function buildingsInMapBounds(
  points: AtlasPoint[],
  map: MapLibreMap,
  summaries: Record<string, AtlasListBuilding>,
) {
  const bounds = boundsFromMap(map);
  const ids: string[] = [];
  for (const point of points) {
    if (pointInLngLatBounds(point.lng, point.lat, bounds)) ids.push(point.id);
  }
  ids.sort((a, b) => (summaries[a]?.name ?? a).localeCompare(summaries[b]?.name ?? "", "en-US"));
  return {
    count: ids.length,
    buildings: ids.flatMap((id) => {
      const row = summaries[id];
      return row ? [row] : [];
    }),
  };
}

export function AtlasHomeClient({
  initialCamera,
  initialBuildings,
  initialCount,
  markers,
  boroughLabels,
  summariesById,
}: Props) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const pointsRef = useRef<AtlasPoint[]>([]);
  const summariesRef = useRef(summariesById);
  const mode3dRef = useRef(true);
  const exaggeratedRef = useRef(3);
  const columnsRef = useRef<ReturnType<typeof atlasColumnsGeoJson> | null>(null);
  const loadStartedRef = useRef(0);
  const slowFallbackAppliedRef = useRef(false);

  const [loadState, setLoadState] = useState<"loading" | "ready" | "fallback" | "error">("loading");
  const [mode3d, setMode3d] = useState(() => !webglUnavailable());
  const [forced2dReason, setForced2dReason] = useState<string | null>(() =>
    (webglUnavailable() ? "WebGL unavailable" : null),
  );
  const [columnFactor, setColumnFactor] = useState(3);
  const [clientReady, setClientReady] = useState(false);
  const [inView, setInView] = useState({ count: initialCount, buildings: initialBuildings });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [backAt, setBackAt] = useState(`/?at=${serializeAtlasCamera(initialCamera)}`);

  useEffect(() => {
    document.documentElement.classList.add("js");
    const narrow = window.matchMedia("(max-width: 48rem)").matches;
    const factor = narrow ? 4 : 3;
    exaggeratedRef.current = factor;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- post-mount device factor; SSR legend stays 3×
    setColumnFactor(factor);
    setClientReady(true);
  }, []);

  useEffect(() => {
    if (!clientReady) return;
    exaggeratedRef.current = columnFactor;
    const map = mapRef.current;
    if (map) updateAtlasColumnExaggeration(map, columnFactor);
  }, [clientReady, columnFactor]);

  useEffect(() => {
    mode3dRef.current = mode3d;
    const map = mapRef.current;
    if (!map?.getLayer(ATLAS_COLUMNS_LAYER)) return;
    map.setLayoutProperty(ATLAS_COLUMNS_LAYER, "visibility", mode3d ? "visible" : "none");
  }, [mode3d]);

  const applySlowFallbackIfNeeded = useCallback((elapsedMs: number) => {
    if (slowFallbackAppliedRef.current || elapsedMs <= ATLAS_SLOW_START_MS || !mode3dRef.current) return;
    slowFallbackAppliedRef.current = true;
    mode3dRef.current = false;
    setMode3d(false);
    setForced2dReason("map load exceeded 6 seconds");
    const map = mapRef.current;
    if (map) {
      syncExplore3dLayers(map, false, null);
      syncCatalogPinPitchAlignment(map, false);
      applyExplore3dCamera(map, false, true);
      if (map.getLayer(ATLAS_COLUMNS_LAYER)) {
        map.setLayoutProperty(ATLAS_COLUMNS_LAYER, "visibility", "none");
      }
    }
  }, []);

  const syncUrl = useCallback((camera: AtlasCamera) => {
    const at = serializeAtlasCamera(camera);
    setBackAt(`/?at=${at}`);
    const next = `${window.location.pathname}?at=${at}`;
    if (window.location.pathname + window.location.search !== next) {
      window.history.replaceState(null, "", next);
    }
  }, []);

  const refreshList = useCallback((map: MapLibreMap) => {
    setInView(buildingsInMapBounds(pointsRef.current, map, summariesRef.current));
  }, []);

  const mountLayers = useCallback((map: MapLibreMap) => {
    if (columnsRef.current && !map.getSource(ATLAS_COLUMNS_SOURCE) && mode3dRef.current) {
      addAtlasColumnLayer(map, columnsRef.current, exaggeratedRef.current);
    }
    if (!map.getSource("atlas-boroughs")) {
      addAtlasBoroughLabels(map, boroughLabels);
    }
    if (!map.getSource("catalog")) {
      map.addSource("catalog", {
        type: "geojson",
        data: markers,
        promoteId: "id",
        attribution: "Building locations: SkyInfoLine catalog sources",
      });
      addCatalogPinLayers(map);
    }
    const enabled = mode3dRef.current;
    syncExplore3dLayers(map, enabled, null);
    syncCatalogPinPitchAlignment(map, enabled);
    applyExplore3dCamera(map, enabled, false);
    map.resize();
    refreshList(map);
  }, [boroughLabels, markers, refreshList]);

  useEffect(() => {
    const element = mapContainer.current;
    if (!element) return;

    let cancelled = false;
    let dispose: (() => void) | undefined;
    let resizeObserver: ResizeObserver | undefined;
    mode3dRef.current = mode3d;
    const initial3d = mode3d;
    loadStartedRef.current = performance.now();

    void Promise.all([
      import("maplibre-gl"),
      fetch("/data/points.json").then((response) => response.json() as Promise<AtlasPointsPayload>),
    ]).then(([maplibre, pointsPayload]) => {
      if (cancelled) return;
      pointsRef.current = pointsPayload.points;
      columnsRef.current = atlasColumnsGeoJson(pointsPayload.points);

      maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());

      const map = new maplibre.Map({
        container: element,
        style: blankStyle,
        center: [initialCamera.lng, initialCamera.lat],
        zoom: initialCamera.zoom,
        pitch: initial3d ? initialCamera.pitch : 0,
        bearing: initial3d ? initialCamera.bearing : 0,
        maxPitch: 68,
        cooperativeGestures: true,
        attributionControl: { compact: true },
      });
      mapRef.current = map;

      if (initial3d) {
        map.dragRotate.enable();
        map.touchZoomRotate.enableRotation();
        map.touchPitch.enable();
      }

      map.addControl(new maplibre.NavigationControl({ showCompass: true, visualizePitch: true }), "top-right");

      let basemapFailed = false;

      const markReady = () => {
        const elapsed = performance.now() - loadStartedRef.current;
        applySlowFallbackIfNeeded(elapsed);
        setLoadState(basemapFailed ? "fallback" : "ready");
      };

      map.on("style.load", () => {
        mountLayers(map);
        map.once("idle", markReady);
      });

      map.on("moveend", () => {
        const center = map.getCenter();
        syncUrl({
          lng: center.lng,
          lat: center.lat,
          zoom: map.getZoom(),
          pitch: map.getPitch(),
          bearing: map.getBearing(),
        });
        refreshList(map);
      });

      map.on("click", ATLAS_BOROUGH_LAYER, (event) => {
        const name = event.features?.[0]?.properties?.name;
        if (typeof name !== "string") return;
        const target = boroughFlyCamera(name);
        if (!target) return;
        map.flyTo({
          center: [target.lng, target.lat],
          zoom: target.zoom,
          pitch: mode3dRef.current ? target.pitch : 0,
          bearing: mode3dRef.current ? target.bearing : 0,
          duration: 1400,
          essential: true,
        });
      });
      map.on("mouseenter", ATLAS_BOROUGH_LAYER, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", ATLAS_BOROUGH_LAYER, () => {
        map.getCanvas().style.cursor = "";
      });

      resizeObserver = new ResizeObserver(() => {
        map.resize();
        refreshList(map);
      });
      resizeObserver.observe(element);
      requestAnimationFrame(() => map.resize());

      const basemapRequest = new AbortController();
      const basemapTimeout = window.setTimeout(() => {
        basemapRequest.abort();
        basemapFailed = true;
        if (!cancelled) setLoadState("fallback");
      }, 8000);

      void fetch(baseStyle, { signal: basemapRequest.signal })
        .then((response) => {
          if (!response.ok) throw new Error("basemap");
          return response.json() as Promise<import("maplibre-gl").StyleSpecification>;
        })
        .then((style) => {
          if (cancelled) return;
          map.setStyle(withExploreBasemapBuildings(style), { diff: false });
        })
        .catch(() => {
          if (cancelled) return;
          basemapFailed = true;
          setLoadState("fallback");
        })
        .finally(() => window.clearTimeout(basemapTimeout));

      map.on("error", ({ error }) => {
        if (/webgl/i.test(error.message)) {
          setLoadState("error");
          setMode3d(false);
          setForced2dReason("WebGL error");
        }
      });

      dispose = () => {
        basemapRequest.abort();
        window.clearTimeout(basemapTimeout);
        resizeObserver?.disconnect();
        map.remove();
        mapRef.current = null;
      };
    }).catch(() => {
      if (!cancelled) setLoadState("error");
    });

    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [applySlowFallbackIfNeeded, boroughLabels, initialCamera, markers, mode3d, mountLayers, refreshList, syncUrl]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getSource("catalog")) return;
    syncExplore3dLayers(map, mode3d, null);
    syncCatalogPinPitchAlignment(map, mode3d);
    applyExplore3dCamera(map, mode3d, true);
    if (map.getLayer(ATLAS_COLUMNS_LAYER)) {
      map.setLayoutProperty(ATLAS_COLUMNS_LAYER, "visibility", mode3d ? "visible" : "none");
    }
  }, [mode3d]);

  const resetView = () => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({
      center: [DEFAULT_ATLAS_CAMERA.lng, DEFAULT_ATLAS_CAMERA.lat],
      zoom: DEFAULT_ATLAS_CAMERA.zoom,
      pitch: mode3d ? DEFAULT_ATLAS_CAMERA.pitch : 0,
      bearing: mode3d ? DEFAULT_ATLAS_CAMERA.bearing : 0,
      duration: 1200,
      essential: true,
    });
  };

  const toggle3d = () => {
    slowFallbackAppliedRef.current = false;
    setForced2dReason(null);
    setMode3d((value) => !value);
  };

  const showBasemapNotice = loadState === "fallback";

  return (
    <div className="atlas-home-shell">
      <aside className="atlas-home-sidebar" aria-label="Buildings in view">
        <header className="atlas-home-sidebar-head">
          <h2>In view</h2>
          <p role="status" aria-live="polite">
            <strong>{inView.count.toLocaleString("en-US")}</strong>
            {inView.count === 1 ? " building" : " buildings"}
          </p>
        </header>
        <div className="atlas-home-list">
          {inView.buildings.map((building) => (
            <AtlasHomeListRow key={building.id} building={building} back={backAt} />
          ))}
        </div>
      </aside>

      <div className="atlas-home-map-panel">
        <div className="atlas-home-map-canvas" ref={mapContainer} role="region" aria-label="New York City building map" />
        <div className="atlas-home-legend" aria-label="Map legend">
          <p className="atlas-home-legend-title">Catalog columns</p>
          <ul>
            <li><span className="atlas-swatch atlas-swatch-photo" aria-hidden="true" /> With photo</li>
            <li><span className="atlas-swatch atlas-swatch-nophoto" aria-hidden="true" /> No photo yet</li>
          </ul>
          <p className="atlas-home-legend-note">
            Below zoom 13, column heights are exaggerated {clientReady ? columnFactor : 3}× on this device. Street level uses surveyed roof heights.
          </p>
        </div>
        <div className="atlas-home-map-tools">
          {(loadState === "ready" || loadState === "fallback") && (
            <button type="button" className="atlas-tool-btn" aria-pressed={mode3d} onClick={toggle3d}>
              {mode3d ? "2D" : "3D"}
            </button>
          )}
          <button type="button" className="atlas-tool-btn" onClick={resetView}>
            Reset view
          </button>
        </div>
        {loadState === "loading" && <p className="atlas-map-status" role="status">Loading map…</p>}
        {showBasemapNotice && (
          <p className="atlas-map-status" role="status">Basemap unavailable. Pins and list still work.</p>
        )}
        {forced2dReason && (
          <p className="atlas-map-status" role="status">Showing 2D pins ({forced2dReason}).</p>
        )}
        {loadState === "error" && (
          <p className="atlas-map-status" role="status">Map unavailable on this device. Use the building list.</p>
        )}
      </div>

      <button
        type="button"
        className="atlas-home-sheet-trigger"
        aria-expanded={sheetOpen}
        onClick={() => setSheetOpen((open) => !open)}
      >
        <span>{inView.count.toLocaleString("en-US")} in view</span>
      </button>
      <div className={`atlas-home-sheet${sheetOpen ? " is-open" : ""}`} aria-hidden={!sheetOpen}>
        <div className="atlas-home-sheet-head">
          <h2>In view</h2>
          <button type="button" className="atlas-sheet-close" onClick={() => setSheetOpen(false)} aria-label="Close list">×</button>
        </div>
        <div className="atlas-home-list">
          {inView.buildings.map((building) => (
            <AtlasHomeListRow key={building.id} building={building} back={backAt} />
          ))}
        </div>
      </div>
    </div>
  );
}