"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AtlasHomeVirtualList } from "@/components/atlas-home-virtual-list";
import { AtlasHoverCard } from "@/components/atlas-hover-card";
import {
  FilterBar,
  buildingsMatchCountLabel,
  clearAtlasFilterChip,
  filterChipHasActiveValue,
  filterChipsFromState,
  type FilterChip,
} from "@/components/filter-bar";
import { FilterPanel } from "@/components/filter-panel";
import { AtlasSelectionPanel } from "@/components/atlas-selection-panel";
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
  boroughLabelGeoJsonFromPoints,
  markersGeoJsonFromPoints,
  summariesByIdFromPoints,
} from "@/lib/atlas-home-map-data";
import {
  addAtlasBoroughLabels,
  addAtlasColumnLayer,
  updateAtlasColumnExaggeration,
} from "@/lib/atlas-map-layers";
import {
  addAtlasFootprintLayers,
  ATLAS_FOOTPRINT_LAYER,
  ATLAS_FOOTPRINT_MIN_ZOOM,
  footprintCollectionKey,
  footprintFeature,
  matchOsmFootprintAt,
  setFootprintCollection,
  setNeighborPins,
  setSelectionFootprintLabel,
  syncFootprintFeatureState,
} from "@/lib/atlas-map-footprints";
import type { AtlasSelectionDetail } from "@/lib/atlas-selection-detail";
import { atlasSelectionPlaceholder } from "@/lib/atlas-selection-placeholder";
import {
  atlasHomePath,
  readAtlasHomeParams,
  type AtlasPanelTab,
} from "@/lib/atlas-selection-url";
import { loadAtlasOutlines, loadAtlasPointsPayload } from "@/lib/atlas-client-data";
import type { AtlasPoint } from "@/lib/atlas";
import {
  architectFacetOptions,
  boroughFacetOptions,
  eraFacetOptions,
  styleFacetOptions,
  toggleFacetOptions,
} from "@/lib/atlas-filter-facets";
import {
  syncAtlasFilterDimming,
  syncAtlasFilterDimmingForIds,
} from "@/lib/atlas-filter-map";
import {
  EMPTY_ATLAS_FILTERS,
  filtersActive,
  pointMatchesFilters,
  type AtlasFilters,
} from "@/lib/atlas-filters";
import { boundsFromMap, pointInLngLatBounds } from "@/lib/atlas-viewport";
import { eraNames, statusGroupNames } from "@/lib/presentation";
import {
  addCatalogPinLayers,
  attachCatalogPinHandlers,
  syncCatalogPinPitchAlignment,
  syncCatalogPinSelection,
} from "@/lib/map-pins";
import {
  applyExplore3dCamera,
  CONTEXT_BUILDINGS_LAYER_ID,
  osmFootprintContextReady,
  syncExplore3dLayers,
  withExploreBasemapBuildings,
} from "@/lib/map-basemap-3d";
import { baseStyle, blankStyle } from "@/lib/map-style";
import type { CatalogMarkers } from "@/lib/types";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import type { Map as MapLibreMap } from "maplibre-gl";

type SheetStop = "closed" | "peek" | "half" | "full";

type Props = {
  initialCamera: AtlasCamera;
  initialSel: string | null;
  initialTab: AtlasPanelTab;
  initialFilters: AtlasFilters;
  /** True when the document URL included `at=` (do not override camera for `sel` alone). */
  initialAtFromUrl: boolean;
  styleNames: Record<string, string>;
  architectNames: Record<string, string>;
};

const FEET_TO_METERS = 0.3048;

function buildingsInMapBounds(
  points: AtlasPoint[],
  map: MapLibreMap,
  summaries: Record<string, AtlasListBuilding>,
  filters: AtlasFilters,
) {
  const bounds = boundsFromMap(map);
  const ids: string[] = [];
  for (const point of points) {
    if (!pointInLngLatBounds(point.lng, point.lat, bounds)) continue;
    if (!pointMatchesFilters(point, filters)) continue;
    ids.push(point.id);
  }
  ids.sort((a, b) => (summaries[a]?.name ?? a).localeCompare(summaries[b]?.name ?? "", "en-US"));
  return { count: ids.length, ids };
}

function pointById(points: AtlasPoint[]) {
  return new Map(points.map((point) => [point.id, point]));
}

export function AtlasHomeClient({
  initialCamera,
  initialSel,
  initialTab,
  initialFilters,
  initialAtFromUrl,
  styleNames,
  architectNames,
}: Props) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const pointsRef = useRef<AtlasPoint[]>([]);
  const markersRef = useRef<CatalogMarkers | null>(null);
  const boroughLabelsRef = useRef<FeatureCollection<import("geojson").Point> | null>(null);
  const summariesRef = useRef<Record<string, AtlasListBuilding>>({});
  const [summariesById, setSummariesById] = useState<Record<string, AtlasListBuilding>>({});
  const mode3dRef = useRef(true);
  const exaggeratedRef = useRef(3);
  const columnsRef = useRef<ReturnType<typeof atlasColumnsGeoJson> | null>(null);
  const loadStartedRef = useRef(0);
  const slowFallbackAppliedRef = useRef(false);
  const catalogGeomRef = useRef(new Map<string, Polygon | MultiPolygon>());
  const osmGeomRef = useRef(new Map<string, Polygon | MultiPolygon>());
  const osmGeomRevisionRef = useRef(new Map<string, number>());
  const osmMatchMissRef = useRef(new Set<string>());
  const footprintMatchInFlightRef = useRef(false);
  const osmMatchArmedRef = useRef(false);
  const runOsmFootprintMatchRef = useRef<(map: MapLibreMap) => void>(() => undefined);
  const scheduleOsmFootprintMatchRef = useRef<(map: MapLibreMap) => void>(() => undefined);
  const footprintCollectionKeyRef = useRef("");
  const visibleFootprintIdsRef = useRef<Set<string>>(new Set());
  const lastFiltersActiveRef = useRef(filtersActive(initialFilters));
  const selectedIdRef = useRef<string | null>(initialSel);
  /** Last footprint/pin selection rendered on the map (for clearing feature-state on close). */
  const lastMapSelectionRef = useRef<string | null>(initialSel);
  const hoverIdRef = useRef<string | null>(null);
  const tabRef = useRef<AtlasPanelTab>(initialTab);
  const filtersRef = useRef<AtlasFilters>(initialFilters);
  const cameraAtRef = useRef(serializeAtlasCamera(initialCamera));
  const detachPinHandlersRef = useRef<(() => void) | null>(null);
  const selectionDetailRef = useRef<AtlasSelectionDetail | null>(null);
  const inViewSnapshotRef = useRef("");

  const [loadState, setLoadState] = useState<"loading" | "ready" | "fallback" | "error">("loading");
  const [mode3d, setMode3d] = useState(() => !webglUnavailable());
  const [forced2dReason, setForced2dReason] = useState<string | null>(() =>
    (webglUnavailable() ? "WebGL unavailable" : null),
  );
  const [columnFactor, setColumnFactor] = useState(3);
  const [clientReady, setClientReady] = useState(false);
  const [inView, setInView] = useState<{ count: number; ids: string[] }>({
    count: 0,
    ids: [],
  });
  const [narrowLayout, setNarrowLayout] = useState(false);
  const [sheetStop, setSheetStop] = useState<SheetStop>(initialSel ? "half" : "closed");
  const [selectedId, setSelectedId] = useState<string | null>(initialSel);
  const [panelTab, setPanelTab] = useState<AtlasPanelTab>(initialTab);
  const [selectionDetail, setSelectionDetail] = useState<AtlasSelectionDetail | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [hoverPointer, setHoverPointer] = useState<{ x: number; y: number } | null>(null);
  const [filters, setFilters] = useState<AtlasFilters>(initialFilters);
  const [catalogPoints, setCatalogPoints] = useState<AtlasPoint[]>([]);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [backAt, setBackAt] = useState(
    atlasHomePath({
      at: serializeAtlasCamera(initialCamera),
      sel: initialSel,
      tab: initialTab,
      filters: initialFilters,
    }),
  );

  const filterLabels = useMemo(() => {
    let style: string | undefined;
    if (filters.styleRec) style = filters.styleRec;
    else if (filters.styleSlug) {
      const key = filters.styleSlug.replace(/-/g, " ");
      style = styleNames[key] ?? filters.styleSlug;
    } else if (filters.style) style = styleNames[filters.style];
    const designation =
      filters.designation === "district" ? "Historic district"
        : filters.designation === "nrhp" ? "National Register"
          : undefined;
  return {
    era: filters.era ? eraNames[filters.era] : undefined,
    status: filters.status ? statusGroupNames[filters.status] : undefined,
    style,
    architect: filters.arch ? architectNames[filters.arch] : undefined,
    designation,
  };
  }, [architectNames, filters.arch, filters.designation, filters.era, filters.status, filters.style, filters.styleRec, filters.styleSlug, styleNames]);

  const chips = useMemo(
    () => filterChipsFromState(filters, filterLabels),
    [filterLabels, filters],
  );

  const facetToggles = useMemo(
    () => toggleFacetOptions(catalogPoints, filters),
    [catalogPoints, filters],
  );

  const facetOptions = useMemo(() => ({
    boroughs: boroughFacetOptions(catalogPoints, filters),
    eras: eraFacetOptions(catalogPoints, filters),
    styles: styleFacetOptions(catalogPoints, filters, styleNames),
    architects: architectFacetOptions(catalogPoints, filters, architectNames),
  }), [architectNames, catalogPoints, filters, styleNames]);

  const activeFilters = filtersActive(filters);

  useEffect(() => {
    summariesRef.current = summariesById;
  }, [summariesById]);

  useEffect(() => {
    document.documentElement.classList.add("js");
    const narrow = window.matchMedia("(max-width: 48rem)").matches;
    const factor = narrow ? 4 : 3;
    exaggeratedRef.current = factor;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- post-mount device factor; SSR legend stays 3×
    setColumnFactor(factor);
    setClientReady(true);
    setNarrowLayout(narrow);
    const mq = window.matchMedia("(max-width: 48rem)");
    const onMq = () => setNarrowLayout(mq.matches);
    mq.addEventListener("change", onMq);
    return () => mq.removeEventListener("change", onMq);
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

  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  const matchingIdsForFilters = useCallback((activeFilters: AtlasFilters) => {
    return new Set(
      pointsRef.current
        .filter((point) => pointMatchesFilters(point, activeFilters))
        .map((point) => point.id),
    );
  }, []);

  const syncFilterMapState = useCallback((map: MapLibreMap, activeFilters: AtlasFilters) => {
    const active = filtersActive(activeFilters);
    const wasActive = lastFiltersActiveRef.current;
    if (!active) {
      if (wasActive) {
        syncAtlasFilterDimming(
          map,
          pointsRef.current.map((point) => point.id),
          new Set(),
          false,
        );
      }
      lastFiltersActiveRef.current = false;
      return;
    }
    lastFiltersActiveRef.current = true;
    syncAtlasFilterDimming(
      map,
      pointsRef.current.map((point) => point.id),
      matchingIdsForFilters(activeFilters),
      true,
    );
  }, [matchingIdsForFilters]);

  const reapplyFootprintFeatureStates = useCallback((map: MapLibreMap, featureIds: string[]) => {
    if (filtersActive(filtersRef.current)) {
      syncAtlasFilterDimmingForIds(
        map,
        featureIds,
        matchingIdsForFilters(filtersRef.current),
      );
    }
    for (const id of featureIds) {
      if (id === hoverIdRef.current) {
        map.setFeatureState({ source: "atlas-footprints", id }, { hover: true });
      }
      if (id === selectedIdRef.current) {
        map.setFeatureState({ source: "atlas-footprints", id }, { selected: true });
      }
    }
  }, [matchingIdsForFilters]);

  const syncSelectionLabel = useCallback((map: MapLibreMap) => {
    const id = selectedIdRef.current;
    if (!id) {
      setSelectionFootprintLabel(map, null, null);
      return;
    }
    const point = pointsRef.current.find((item) => item.id === id);
    if (!point) {
      setSelectionFootprintLabel(map, null, null);
      return;
    }
    const label = summariesRef.current[id]?.name ?? id;
    setSelectionFootprintLabel(map, [point.lng, point.lat], label);
  }, []);

  const syncNeighborPinsFromDetail = useCallback((map: MapLibreMap) => {
    if (!selectedIdRef.current || !selectionDetailRef.current) {
      setNeighborPins(map, []);
      return;
    }
    const byId = pointById(pointsRef.current);
    const neighbors = selectionDetailRef.current.nearby.map((row, index) => {
      const point = byId.get(row.id);
      if (!point) return null;
      return {
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [point.lng, point.lat] as [number, number] },
        properties: { n: index + 1, id: row.id },
      };
    }).filter((feature): feature is NonNullable<typeof feature> => Boolean(feature));
    setNeighborPins(map, neighbors);
  }, []);

  const syncHistoryUrl = useCallback((push: boolean) => {
    if (window.location.pathname !== "/") return;
    const path = atlasHomePath({
      at: cameraAtRef.current,
      sel: selectedIdRef.current,
      tab: tabRef.current,
      filters: filtersRef.current,
    });
    setBackAt(path);
    const current = window.location.pathname + window.location.search;
    if (current === path) return;
    if (push) {
      window.history.pushState({ atlasSelection: true }, "", path);
      return;
    }
    const replaceState =
      selectedIdRef.current && window.history.state?.atlasSelection === true
        ? { atlasSelection: true as const }
        : null;
    window.history.replaceState(replaceState, "", path);
  }, []);

  const refreshList = useCallback((map: MapLibreMap) => {
    const next = buildingsInMapBounds(pointsRef.current, map, summariesRef.current, filtersRef.current);
    const snapshot = `${next.count}\0${next.ids.length}\0${next.ids[0] ?? ""}\0${next.ids[next.ids.length - 1] ?? ""}`;
    if (snapshot !== inViewSnapshotRef.current) {
      inViewSnapshotRef.current = snapshot;
      setInView(next);
    }
  }, []);

  const applyFilters = useCallback((next: AtlasFilters) => {
    filtersRef.current = next;
    setFilters(next);
    syncHistoryUrl(false);
    const map = mapRef.current;
    if (map) {
      refreshList(map);
      syncFilterMapState(map, next);
    }
  }, [refreshList, syncFilterMapState, syncHistoryUrl]);

  /** Push viewport footprints to the map; returns ids newly present after setData (empty if unchanged). */
  const syncFootprintsForViewport = useCallback((map: MapLibreMap): string[] => {
    if (map.getZoom() < ATLAS_FOOTPRINT_MIN_ZOOM) {
      if (footprintCollectionKeyRef.current !== "") {
        footprintCollectionKeyRef.current = "";
        visibleFootprintIdsRef.current = new Set();
        setFootprintCollection(map, { type: "FeatureCollection", features: [] });
      }
      return [];
    }
    const bounds = boundsFromMap(map);
    const features = [];
    for (const point of pointsRef.current) {
      if (!pointInLngLatBounds(point.lng, point.lat, bounds)) continue;
      const geometry = catalogGeomRef.current.get(point.id) ?? osmGeomRef.current.get(point.id);
      if (!geometry) continue;
      const roofM = Math.max(Math.round(Math.max(point.roofFt, 12) * FEET_TO_METERS * 10) / 10, 3);
      features.push(
        footprintFeature(
          point.id,
          geometry,
          roofM,
          catalogGeomRef.current.has(point.id),
        ),
      );
    }
    const key = footprintCollectionKey(features, (id, fromCatalog) => {
      if (fromCatalog) return 0;
      return osmGeomRevisionRef.current.get(id) ?? 0;
    });
    if (key === footprintCollectionKeyRef.current) return [];

    const previousVisible = visibleFootprintIdsRef.current;
    const nextIds = features.map((feature) => String(feature.id));
    const addedIds = nextIds.filter((id) => !previousVisible.has(id));

    footprintCollectionKeyRef.current = key;
    visibleFootprintIdsRef.current = new Set(nextIds);
    setFootprintCollection(map, { type: "FeatureCollection", features });
    reapplyFootprintFeatureStates(map, nextIds);
    return addedIds;
  }, [reapplyFootprintFeatureStates]);

  const runOsmFootprintMatch = useCallback((map: MapLibreMap) => {
    if (map.getZoom() < ATLAS_FOOTPRINT_MIN_ZOOM || footprintMatchInFlightRef.current) return;
    if (!osmFootprintContextReady(map)) return;
    footprintMatchInFlightRef.current = true;
    try {
      let changed = false;
      const bounds = boundsFromMap(map);
      for (const point of pointsRef.current) {
        if (!pointInLngLatBounds(point.lng, point.lat, bounds)) continue;
        if (catalogGeomRef.current.has(point.id)) continue;
        if (osmGeomRef.current.has(point.id)) continue;
        if (osmMatchMissRef.current.has(point.id)) continue;
        const geometry = matchOsmFootprintAt(map, [point.lng, point.lat]);
        if (geometry) {
          osmGeomRef.current.set(point.id, geometry);
          osmGeomRevisionRef.current.set(
            point.id,
            (osmGeomRevisionRef.current.get(point.id) ?? 0) + 1,
          );
          changed = true;
        } else {
          osmMatchMissRef.current.add(point.id);
        }
      }
      if (!changed) return;
      const added = syncFootprintsForViewport(map);
      if (added.length > 0 && filtersActive(filtersRef.current)) {
        syncAtlasFilterDimmingForIds(
          map,
          added,
          matchingIdsForFilters(filtersRef.current),
        );
      }
    } finally {
      footprintMatchInFlightRef.current = false;
    }
  }, [matchingIdsForFilters, syncFootprintsForViewport]);

  const scheduleOsmFootprintMatch = useCallback((map: MapLibreMap) => {
    if (osmMatchArmedRef.current) return;
    osmMatchArmedRef.current = true;
    map.once("idle", () => {
      osmMatchArmedRef.current = false;
      if (!map.getLayer(CONTEXT_BUILDINGS_LAYER_ID)) return;
      if (!osmFootprintContextReady(map)) {
        if (map.getSource("openmaptiles")) scheduleOsmFootprintMatchRef.current(map);
        return;
      }
      runOsmFootprintMatchRef.current(map);
    });
  }, []);

  useEffect(() => {
    runOsmFootprintMatchRef.current = runOsmFootprintMatch;
    scheduleOsmFootprintMatchRef.current = scheduleOsmFootprintMatch;
  }, [runOsmFootprintMatch, scheduleOsmFootprintMatch]);

  const loadSelectionDetail = useCallback(async (id: string | null) => {
    if (!id) {
      setSelectionDetail(null);
      return;
    }
    try {
      const response = await fetch(`/data/selection?id=${encodeURIComponent(id)}`);
      if (!response.ok) throw new Error("selection");
      const json = (await response.json()) as AtlasSelectionDetail;
      setSelectionDetail(json);
    } catch {
      setSelectionDetail(null);
    }
  }, [setSelectionDetail]);

  const applySelection = useCallback((
    id: string | null,
    tab: AtlasPanelTab,
    options?: { push?: boolean; fly?: boolean },
  ) => {
    const previous = selectedIdRef.current;
    selectedIdRef.current = id;
    tabRef.current = tab;
    setSelectedId(id);
    setPanelTab(tab);
    if (id) {
      if (typeof window !== "undefined" && window.matchMedia("(max-width: 48rem)").matches) {
        setSheetStop((stop) => (stop === "closed" ? "half" : stop));
      }
    } else {
      setSheetStop("closed");
      selectionDetailRef.current = null;
      setSelectionDetail(null);
    }
    const map = mapRef.current;
    if (map) {
      const previousMapSel = lastMapSelectionRef.current;
      syncCatalogPinSelection(map, "catalog", previous, id);
      syncFootprintFeatureState(
        map,
        hoverIdRef.current,
        hoverIdRef.current,
        previousMapSel,
        id,
      );
      lastMapSelectionRef.current = id;
      if (id) {
        syncSelectionLabel(map);
        syncNeighborPinsFromDetail(map);
      } else {
        setSelectionFootprintLabel(map, null, null);
        setNeighborPins(map, []);
      }
    }
    void loadSelectionDetail(id);
    syncHistoryUrl(options?.push ?? false);
    if (options?.fly && id && map) {
      const point = pointsRef.current.find((item) => item.id === id);
      if (point) {
        map.flyTo({
          center: [point.lng, point.lat],
          zoom: Math.max(map.getZoom(), 16),
          duration: 900,
          essential: true,
        });
      }
    }
  }, [
    loadSelectionDetail,
    syncNeighborPinsFromDetail,
    syncSelectionLabel,
    setPanelTab,
    setSelectedId,
    setSheetStop,
    syncHistoryUrl,
  ]);

  const closeSelection = useCallback(() => {
    applySelection(null, "nearby", { push: false });
  }, [applySelection]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
    tabRef.current = panelTab;
  }, [selectedId, panelTab]);

  useEffect(() => {
    selectionDetailRef.current = selectionDetail;
    const map = mapRef.current;
    if (map && selectionDetail) syncNeighborPinsFromDetail(map);
  }, [selectionDetail, syncNeighborPinsFromDetail]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate panel for ?sel= on first paint
    void loadSelectionDetail(initialSel);
  }, [initialSel, loadSelectionDetail]);

  useEffect(() => {
    const onPopState = () => {
      const params = readAtlasHomeParams(window.location.search);
      const previousSel = selectedIdRef.current;
      selectedIdRef.current = params.sel;
      tabRef.current = params.tab;
      filtersRef.current = params.filters;
      setSelectedId(params.sel);
      setPanelTab(params.tab);
      setFilters(params.filters);
      if (!params.sel) {
        setSheetStop("closed");
        selectionDetailRef.current = null;
        setSelectionDetail(null);
      }
      void loadSelectionDetail(params.sel);
      const map = mapRef.current;
      if (map) {
        refreshList(map);
        syncFilterMapState(map, params.filters);
        syncCatalogPinSelection(map, "catalog", previousSel, params.sel);
        syncFootprintFeatureState(
          map,
          hoverIdRef.current,
          hoverIdRef.current,
          lastMapSelectionRef.current,
          params.sel,
        );
        lastMapSelectionRef.current = params.sel;
        if (params.sel) {
          syncSelectionLabel(map);
          syncNeighborPinsFromDetail(map);
        } else {
          setSelectionFootprintLabel(map, null, null);
          setNeighborPins(map, []);
        }
        syncFootprintsForViewport(map);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [
    loadSelectionDetail,
    refreshList,
    syncFilterMapState,
    syncFootprintsForViewport,
    syncNeighborPinsFromDetail,
    syncSelectionLabel,
  ]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (filterPanelOpen || filterSheetOpen) {
        event.preventDefault();
        setFilterPanelOpen(false);
        setFilterSheetOpen(false);
        return;
      }
      if (!selectedIdRef.current) return;
      event.preventDefault();
      closeSelection();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeSelection, filterPanelOpen, filterSheetOpen]);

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
  }, [setForced2dReason, setMode3d]);

  const onCameraMove = useCallback((map: MapLibreMap) => {
    const center = map.getCenter();
    cameraAtRef.current = serializeAtlasCamera({
      lng: center.lng,
      lat: center.lat,
      zoom: map.getZoom(),
      pitch: map.getPitch(),
      bearing: map.getBearing(),
    });
    syncHistoryUrl(false);
    refreshList(map);
    const added = syncFootprintsForViewport(map);
    if (added.length > 0 && filtersActive(filtersRef.current)) {
      syncAtlasFilterDimmingForIds(
        map,
        added,
        matchingIdsForFilters(filtersRef.current),
      );
    }
    scheduleOsmFootprintMatch(map);
  }, [matchingIdsForFilters, refreshList, scheduleOsmFootprintMatch, syncFootprintsForViewport, syncHistoryUrl]);

  const setHover = useCallback((id: string | null, pointer?: { x: number; y: number }) => {
    const map = mapRef.current;
    const previous = hoverIdRef.current;
    hoverIdRef.current = id;
    setHoverId(id);
    setHoverPointer(pointer ?? null);
    if (map) syncFootprintFeatureState(map, previous, id, null, selectedIdRef.current);
  }, [setHoverId, setHoverPointer]);

  const syncMapLayersAfterStyleLoad = useCallback((map: MapLibreMap) => {
    refreshList(map);
    syncFilterMapState(map, filtersRef.current);
    const added = syncFootprintsForViewport(map);
    if (added.length > 0 && filtersActive(filtersRef.current)) {
      syncAtlasFilterDimmingForIds(
        map,
        added,
        matchingIdsForFilters(filtersRef.current),
      );
    }
    if (selectedIdRef.current) {
      syncFootprintFeatureState(
        map,
        hoverIdRef.current,
        hoverIdRef.current,
        null,
        selectedIdRef.current,
      );
      lastMapSelectionRef.current = selectedIdRef.current;
      syncSelectionLabel(map);
    }
    syncNeighborPinsFromDetail(map);
  }, [
    matchingIdsForFilters,
    refreshList,
    syncFilterMapState,
    syncFootprintsForViewport,
    syncNeighborPinsFromDetail,
    syncSelectionLabel,
  ]);

  const mountLayers = useCallback((map: MapLibreMap) => {
    const markers = markersRef.current;
    const boroughLabels = boroughLabelsRef.current;
    if (!markers || !boroughLabels) return;

    footprintCollectionKeyRef.current = "";
    visibleFootprintIdsRef.current = new Set();
    osmMatchMissRef.current.clear();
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
      detachPinHandlersRef.current?.();
      detachPinHandlersRef.current = attachCatalogPinHandlers(map, "catalog", {
        initialSelectedId: selectedIdRef.current,
        onSelect: (marker) => {
          if (!marker?.id) return;
          applySelection(marker.id, tabRef.current, { push: true, fly: true });
        },
      });
    }
    addAtlasFootprintLayers(map);

    const pointerHover = (
      event: import("maplibre-gl").MapMouseEvent & { features?: import("maplibre-gl").MapGeoJSONFeature[] },
      idFrom: "properties" | "feature",
    ) => {
      if (window.matchMedia("(max-width: 48rem)").matches) return;
      const feature = event.features?.[0];
      const id = idFrom === "properties"
        ? feature?.properties?.id
        : feature?.id;
      if (typeof id === "string") {
        const rect = map.getContainer().getBoundingClientRect();
        setHover(id, { x: event.point.x + rect.left, y: event.point.y + rect.top });
      }
    };
    const onFootprintMove = (event: import("maplibre-gl").MapMouseEvent & { features?: import("maplibre-gl").MapGeoJSONFeature[] }) => {
      pointerHover(event, "properties");
    };
    const onPinMove = (event: import("maplibre-gl").MapMouseEvent & { features?: import("maplibre-gl").MapGeoJSONFeature[] }) => {
      pointerHover(event, "feature");
    };
    const onFootprintLeave = () => setHover(null);
    const onFootprintClick = (event: import("maplibre-gl").MapMouseEvent & { features?: import("maplibre-gl").MapGeoJSONFeature[] }) => {
      const id = event.features?.[0]?.properties?.id;
      if (typeof id === "string") applySelection(id, tabRef.current, { push: true, fly: false });
    };

    map.on("mousemove", ATLAS_FOOTPRINT_LAYER, onFootprintMove);
    map.on("mouseleave", ATLAS_FOOTPRINT_LAYER, onFootprintLeave);
    map.on("mousemove", "pin-dot", onPinMove);
    map.on("mouseleave", "pin-dot", onFootprintLeave);
    map.on("click", ATLAS_FOOTPRINT_LAYER, onFootprintClick);

    const enabled = mode3dRef.current;
    syncExplore3dLayers(map, enabled, null);
    syncCatalogPinPitchAlignment(map, enabled);
    applyExplore3dCamera(map, enabled, false);
    map.resize();
    syncMapLayersAfterStyleLoad(map);
  }, [
    applySelection,
    setHover,
    syncMapLayersAfterStyleLoad,
  ]);

  useEffect(() => {
    const element = mapContainer.current;
    if (!element) return;

    let cancelled = false;
    let dispose: (() => void) | undefined;
    let resizeObserver: ResizeObserver | undefined;
    loadStartedRef.current = performance.now();

    const map3dInitial = mode3dRef.current;
    void Promise.all([
      import("maplibre-gl"),
      loadAtlasPointsPayload(),
      loadAtlasOutlines(),
    ]).then(([maplibre, pointsPayload, outlines]) => {
      if (cancelled) return;
      pointsRef.current = pointsPayload.points;
      const summaries = summariesByIdFromPoints(pointsPayload.points);
      summariesRef.current = summaries;
      setSummariesById(summaries);
      markersRef.current = markersGeoJsonFromPoints(pointsPayload.points);
      boroughLabelsRef.current = boroughLabelGeoJsonFromPoints(pointsPayload.points);
      setCatalogPoints(pointsPayload.points);
      columnsRef.current = atlasColumnsGeoJson(pointsPayload.points);
      catalogGeomRef.current.clear();
      for (const feature of outlines.features) {
        const id = feature.properties?.id ?? feature.id;
        if (typeof id === "string" && feature.geometry) catalogGeomRef.current.set(id, feature.geometry);
      }

      maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());

      const map = new maplibre.Map({
        container: element,
        style: blankStyle,
        center: [initialCamera.lng, initialCamera.lat],
        zoom: initialCamera.zoom,
        pitch: map3dInitial ? initialCamera.pitch : 0,
        bearing: map3dInitial ? initialCamera.bearing : 0,
        maxPitch: 68,
        attributionControl: { compact: true },
      });
      mapRef.current = map;

      if (map3dInitial) {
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
        map.once("idle", () => {
          markReady();
          scheduleOsmFootprintMatch(map);
          if (initialSel && !initialAtFromUrl) {
            const point = pointsRef.current.find((item) => item.id === initialSel);
            if (point) {
              map.flyTo({
                center: [point.lng, point.lat],
                zoom: Math.max(map.getZoom(), 16),
                duration: 900,
                essential: true,
              });
            }
          }
        });
      });

      map.on("moveend", () => onCameraMove(map));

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
        detachPinHandlersRef.current?.();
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
  }, [
    applySlowFallbackIfNeeded,
    initialAtFromUrl,
    initialCamera,
    initialSel,
    mountLayers,
    onCameraMove,
    refreshList,
    scheduleOsmFootprintMatch,
  ]);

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

  const shareSelection = async () => {
    const url = window.location.href;
    try {
      if (navigator.share && selectionDetail) {
        await navigator.share({ title: selectionDetail.name, url });
        return;
      }
    } catch {
      // User cancelled share sheet.
    }
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard blocked.
    }
  };

  const closePanel = () => {
    closeSelection();
  };

  const easeMapToBuilding = useCallback((id: string) => {
    const map = mapRef.current;
    const point = pointsRef.current.find((item) => item.id === id);
    if (!map || !point) return;
    map.easeTo({
      center: [point.lng, point.lat],
      zoom: Math.max(map.getZoom(), 16),
      duration: 450,
      essential: true,
    });
  }, []);

  const pickBuilding = useCallback((id: string) => {
    applySelection(id, tabRef.current, { push: true, fly: false });
    window.requestAnimationFrame(() => easeMapToBuilding(id));
  }, [applySelection, easeMapToBuilding]);

  const showBasemapNotice = loadState === "fallback";
  const hoverBuilding = hoverId ? summariesById[hoverId] : null;

  const listHeading = selectedId ? "Building" : "In view";
  const listIntro = selectedId
    ? summariesById[selectedId]?.name ?? "Selected building"
  : activeFilters
    ? `${inView.count.toLocaleString("en-US")} matching in view · ${facetToggles.total.toLocaleString("en-US")} citywide`
    : `${inView.count.toLocaleString("en-US")} ${inView.count === 1 ? "building" : "buildings"}`;

  const openFilters = (sheet: boolean) => {
    if (sheet) {
      setFilterSheetOpen(true);
      setFilterPanelOpen(false);
    } else {
      setFilterPanelOpen(true);
      setFilterSheetOpen(false);
    }
  };

  const onChip = (id: FilterChip["id"]) => {
    const sheet = typeof window !== "undefined" && window.matchMedia("(max-width: 48rem)").matches;
    if (id === "all") {
      openFilters(sheet);
      return;
    }
    const chip = chips.find((row) => row.id === id);
    if (chip && filterChipHasActiveValue(chip, filters)) {
      applyFilters(clearAtlasFilterChip(filters, id));
      return;
    }
    openFilters(sheet);
  };

  const mapPanelClass = ["atlas-home-map-panel", activeFilters ? "is-filtered" : ""].filter(Boolean).join(" ");

  const sheetClass = [
    "atlas-home-sheet",
    sheetStop !== "closed" ? "is-open" : "",
    sheetStop !== "closed" ? `is-${sheetStop}` : "",
  ].filter(Boolean).join(" ");

  const panelDetail = useMemo((): AtlasSelectionDetail | null => {
    if (!selectedId) return null;
    if (selectionDetail?.id === selectedId) return selectionDetail;
    const summary = summariesById[selectedId];
    if (!summary) return null;
    const point = catalogPoints.find((item) => item.id === selectedId);
    return atlasSelectionPlaceholder(summary, point);
  }, [catalogPoints, selectedId, selectionDetail, summariesById]);

  const showSelectionPanel = Boolean(selectedId && panelDetail);
  const desktopListLive = !narrowLayout && !showSelectionPanel;
  const sheetListLive = narrowLayout && sheetStop !== "closed" && !showSelectionPanel;

  const pickFromSheet = (id: string) => {
    pickBuilding(id);
    setSheetStop("half");
  };

  return (
    <div className="atlas-home-shell">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {activeFilters
          ? `${buildingsMatchCountLabel(facetToggles.total)} the current filters. ${inView.count.toLocaleString("en-US")} are in view.`
          : inView.count === 1
            ? "1 building in view."
            : `${inView.count.toLocaleString("en-US")} buildings in view.`}
      </div>
      {!narrowLayout && (
        <aside className="atlas-home-sidebar" aria-label={selectedId ? "Selected building" : "Buildings in view"}>
          <FilterPanel
            open={filterPanelOpen}
            variant="desktop"
            filters={filters}
            totalCount={facetToggles.total}
            boroughs={facetOptions.boroughs}
            eras={facetOptions.eras}
            styles={facetOptions.styles}
            architects={facetOptions.architects}
            landmarkCount={facetToggles.landmark}
            photoCount={facetToggles.photo}
            onChange={applyFilters}
            onClose={() => setFilterPanelOpen(false)}
          />
          {showSelectionPanel && panelDetail ? (
            <AtlasSelectionPanel
              detail={panelDetail}
              tab={panelTab}
              back={backAt}
              onTab={(tab) => {
                tabRef.current = tab;
                setPanelTab(tab);
                syncHistoryUrl(false);
              }}
              onClose={closePanel}
              onShare={() => void shareSelection()}
              onPickBuilding={pickBuilding}
            />
          ) : null}
          <div className="atlas-home-sidebar-stack" hidden={!desktopListLive}>
            {desktopListLive && (
              <header className="atlas-home-sidebar-head">
                <h2>{listHeading}</h2>
                <p>{listIntro}</p>
              </header>
            )}
            <AtlasHomeVirtualList
              buildingIds={inView.ids}
              summariesById={summariesById}
              back={backAt}
              selectedId={selectedId}
              onSelect={pickBuilding}
              measureHeights={desktopListLive}
            />
          </div>
        </aside>
      )}

      <div className={mapPanelClass}>
        <FilterBar
          chips={chips}
          filtersActive={activeFilters}
          onChip={onChip}
          onClear={() => applyFilters(EMPTY_ATLAS_FILTERS)}
        />
        <FilterPanel
          open={filterSheetOpen}
          variant="sheet"
          filters={filters}
          totalCount={facetToggles.total}
          boroughs={facetOptions.boroughs}
          eras={facetOptions.eras}
          styles={facetOptions.styles}
          architects={facetOptions.architects}
          landmarkCount={facetToggles.landmark}
          photoCount={facetToggles.photo}
          onChange={applyFilters}
          onClose={() => setFilterSheetOpen(false)}
        />
        <div className="atlas-home-map-canvas" ref={mapContainer} role="region" aria-label="New York City building map" />
        {hoverBuilding && hoverPointer && !selectedId && (
          <AtlasHoverCard building={hoverBuilding} pointer={hoverPointer} />
        )}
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

      {narrowLayout && (
        <button
          type="button"
          className="atlas-home-sheet-trigger"
          aria-expanded={sheetStop !== "closed"}
          onClick={() => setSheetStop((stop) => (stop === "closed" ? "peek" : "closed"))}
        >
          <span>{selectedId ? summariesById[selectedId]?.name ?? "Building" : `${inView.count.toLocaleString("en-US")} in view`}</span>
        </button>
      )}

      {narrowLayout && (
        <div className={sheetClass} aria-hidden={sheetStop === "closed"}>
          <div className="atlas-sheet-grab" aria-hidden="true" />
          <div className="atlas-home-sheet-stops" role="group" aria-label="Sheet height">
            {(["peek", "half", "full"] as const).map((stop) => (
              <button
                key={stop}
                type="button"
                className={sheetStop === stop ? "is-active" : undefined}
                onClick={() => setSheetStop(stop)}
              >
                {stop === "peek" ? "Peek" : stop === "half" ? "Half" : "Full"}
              </button>
            ))}
            <button type="button" className="atlas-sheet-close" onClick={() => setSheetStop("closed")} aria-label="Close sheet">
              ×
            </button>
          </div>
          {showSelectionPanel && panelDetail ? (
            <AtlasSelectionPanel
              detail={panelDetail}
              tab={panelTab}
              back={backAt}
              onTab={(tab) => {
                tabRef.current = tab;
                setPanelTab(tab);
                syncHistoryUrl(false);
              }}
              onClose={() => {
                closePanel();
                setSheetStop("closed");
              }}
              onShare={() => void shareSelection()}
              onPickBuilding={pickFromSheet}
            />
          ) : null}
          <div className="atlas-home-sidebar-stack" hidden={!sheetListLive}>
            {sheetListLive && (
              <div className="atlas-home-sheet-head">
                <h2>In view</h2>
                <p role="status">{inView.count.toLocaleString("en-US")} buildings</p>
              </div>
            )}
            {sheetListLive && (
              <AtlasHomeVirtualList
                buildingIds={inView.ids}
                summariesById={summariesById}
                back={backAt}
                selectedId={selectedId}
                onSelect={pickFromSheet}
                measureHeights={sheetListLive}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}