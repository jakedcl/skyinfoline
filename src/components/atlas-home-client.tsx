"use client";

import Link from "next/link";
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
import type { RasterMap } from "@/lib/atlas-raster";
import type { AtlasCamera } from "@/lib/atlas-camera";
import {
  parseAtlasCamera,
  boroughFlyCamera,
  DEFAULT_ATLAS_CAMERA,
  serializeAtlasCamera,
} from "@/lib/atlas-camera";
import { ATLAS_BOROUGH_LAYER } from "@/lib/atlas-columns";
import { ATLAS_SLOW_START_MS, webglUnavailable } from "@/lib/atlas-device";
import type { AtlasListBuilding } from "@/lib/atlas-home-data";
import {
  boroughLabelGeoJsonFromPoints,
  markersGeoJsonFromPoints,
  summariesByIdFromPoints,
} from "@/lib/atlas-home-map-data";
import { addAtlasBoroughLabels } from "@/lib/atlas-map-layers";
import {
  applyBuildingHighlightState,
  attachContextBuildingMapHandlers,
  clearBuildingHighlightState,
  planBasemapSelection,
  resolveCatalogBuildingBid,
  runWhenBuildingTilesReady,
  sharedBasemapFootprint,
  usesNycBuildingExtrusions,
  type BuildingBid,
  type TileFeatureId,
} from "@/lib/atlas-basemap-selection";
import { loadAtlasPointsPayload } from "@/lib/atlas-client-data";
import { loadBasemapStyle, loadMapLibre, warmAtlasHome } from "@/lib/atlas-home-warmup";
import {
  ensurePmtilesProtocol,
  NYC_BUILDINGS_SOURCE,
} from "@/lib/nyc-buildings-tiles";
import {
  addAtlasFootprintLayers,
  ATLAS_FOOTPRINT_MIN_ZOOM,
  ATLAS_ROWHOUSE_BUMP_M,
  footprintFeature,
  matchOsmFootprintAt,
  setHighlightCollection,
  setHighlightLayerVisibility,
  setNeighborPins,
  setSelectionLabel,
} from "@/lib/atlas-map-footprints";
import type { AtlasSelectionDetail } from "@/lib/atlas-selection-detail";
import { atlasSelectionPlaceholder } from "@/lib/atlas-selection-placeholder";
import {
  atlasHomePath,
  readAtlasHomeParams,
  type AtlasPanelTab,
} from "@/lib/atlas-selection-url";
import type { AtlasPoint } from "@/lib/atlas";
import {
  architectFacetOptions,
  boroughFacetOptions,
  eraFacetOptions,
  styleFacetOptions,
  toggleFacetOptions,
} from "@/lib/atlas-filter-facets";
import { syncAtlasFilterDimming } from "@/lib/atlas-filter-map";
import {
  EMPTY_ATLAS_FILTERS,
  filtersActive,
  pointMatchesFilters,
  type AtlasFilters,
} from "@/lib/atlas-filters";
import { eraNames, statusGroupNames } from "@/lib/presentation";
import {
  addCatalogPinLayers,
  attachCatalogPinHandlers,
  syncCatalogPinPitchAlignment,
  syncCatalogPinSelection,
} from "@/lib/map-pins";
import {
  applyExplore3dCamera,
  replaceContextBuildingsWithOpenFreeMap,
  syncExplore3dLayers,
  withExploreBasemapBuildings,
} from "@/lib/map-basemap-3d";
import {
  applyMapAtmosphere,
  readMapBasemapSurface,
  readMapLightingMode,
  storeMapBasemapSurface,
  storeMapLightingMode,
  type MapBasemapSurface,
  type MapLightingMode,
} from "@/lib/map-atmosphere";
import { blankStyle } from "@/lib/map-style";
import type { CatalogMarkers } from "@/lib/types";
import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import type { Map as MapLibreMap } from "maplibre-gl";

type SheetStop = "closed" | "peek" | "half" | "full";

type Props = {
  initialCamera: AtlasCamera;
  initialSel: string | null;
  initialTab: AtlasPanelTab;
  initialFilters: AtlasFilters;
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
  const bounds = map.getBounds();
  const { clientWidth, clientHeight } = map.getContainer();
  const ids: string[] = [];
  for (const point of points) {
    if (!bounds.contains([point.lng, point.lat])) continue;
    const { x, y } = map.project([point.lng, point.lat]);
    if (x < 0 || x > clientWidth || y < 0 || y > clientHeight) continue;
    if (!pointMatchesFilters(point, filters)) continue;
    ids.push(point.id);
  }
  ids.sort((a, b) => (summaries[a]?.name ?? a).localeCompare(summaries[b]?.name ?? "", "en-US"));
  return { count: ids.length, ids };
}

function fitFilteredPoints(
  map: MapLibreMap | null,
  raster: RasterMap | null,
  points: AtlasPoint[],
  filters: AtlasFilters,
  duration: number,
) {
  const matches = points.filter(point => pointMatchesFilters(point, filters));
  if (!matches.length) return;
  if (raster) raster.fit(matches);
  if (map) {
    const lng = matches.map(point => point.lng);
    const lat = matches.map(point => point.lat);
    map.fitBounds([[Math.min(...lng), Math.min(...lat)], [Math.max(...lng), Math.max(...lat)]],
      { padding: 65, maxZoom: 16, duration, linear: true });
  }
}

function pointById(points: AtlasPoint[]) {
  return new Map(points.map((point) => [point.id, point]));
}

export function AtlasHomeClient({
  initialCamera,
  initialSel,
  initialTab,
  initialFilters,
  styleNames,
  architectNames,
}: Props) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const rasterRef = useRef<RasterMap | null>(null);
  const byIdRef = useRef(new Map<string, AtlasPoint>());
  const detailRequest = useRef<AbortController | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const pointsRef = useRef<AtlasPoint[]>([]);
  const markersRef = useRef<CatalogMarkers | null>(null);
  const boroughLabelsRef = useRef<FeatureCollection<import("geojson").Point> | null>(null);
  const summariesRef = useRef<Record<string, AtlasListBuilding>>({});
  const [summariesById, setSummariesById] = useState<Record<string, AtlasListBuilding>>({});
  const mode3dRef = useRef(initialCamera.pitch > 0);

  const loadStartedRef = useRef(0);
  const slowFallbackAppliedRef = useRef(false);
  const highlightGenerationRef = useRef(0);
  const selectedHighlightIdsRef = useRef<(TileFeatureId | BuildingBid)[]>([]);
  const hoveredHighlightIdsRef = useRef<(TileFeatureId | BuildingBid)[]>([]);
  const nycBuildingsEnabledRef = useRef(false);
  const selectedBidOnlyRef = useRef<BuildingBid | null>(null);
  const disposeTilesReadyRef = useRef<(() => void) | null>(null);
  const detachContextHandlersRef = useRef<(() => void) | null>(null);
  const selectedIdRef = useRef<string | null>(initialSel);
  const hoverIdRef = useRef<string | null>(null);
  const tabRef = useRef<AtlasPanelTab>(initialTab);
  const filtersRef = useRef<AtlasFilters>(initialFilters);
  const cameraAtRef = useRef(serializeAtlasCamera(initialCamera));
  const detachPinHandlersRef = useRef<(() => void) | null>(null);
  const selectionDetailRef = useRef<AtlasSelectionDetail | null>(null);
  const inViewSnapshotRef = useRef("");

  const [loadState, setLoadState] = useState<"loading" | "ready" | "fallback" | "error">("loading");
  const [raster, setRaster] = useState(false);
  const [mode3d, setMode3d] = useState(initialCamera.pitch > 0);
  const [mapLighting, setMapLighting] = useState<MapLightingMode>(() => readMapLightingMode());
  const [basemapSurface, setBasemapSurface] = useState<MapBasemapSurface>(() => readMapBasemapSurface());
  const syncAtmosphere = useCallback(
    (map: MapLibreMap) => {
      applyMapAtmosphere(map, mapLighting, { basemapSurface });
      syncExplore3dLayers(
        map,
        mode3d,
        null,
        mapLighting,
        nycBuildingsEnabledRef.current,
      );
    },
    [basemapSurface, mapLighting, mode3d],
  );
  const [forced2dReason, setForced2dReason] = useState<string | null>(null);
  const [inView, setInView] = useState<{ count: number; ids: string[] }>({
    count: 0,
    ids: [],
  });
  const [narrowLayout, setNarrowLayout] = useState(false);
  const [sheetStop, setSheetStop] = useState<SheetStop>(initialSel ? "half" : "closed");
  const [selectedId, setSelectedId] = useState<string | null>(initialSel);
  const [panelTab, setPanelTab] = useState<AtlasPanelTab>(initialTab);
  const [selectionDetail, setSelectionDetail] = useState<AtlasSelectionDetail | null>(null);
  const [shareMessage, setShareMessage] = useState("");
  const [detailFailed, setDetailFailed] = useState(false);
  const [selectionLoading, setSelectionLoading] = useState(false);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [hoverPointer, setHoverPointer] = useState<{ x: number; y: number } | null>(null);
  const [filters, setFilters] = useState<AtlasFilters>(initialFilters);
  const [catalogPoints, setCatalogPoints] = useState<AtlasPoint[]>([]);
  const [section, setSection] = useState<FilterChip["id"]>("all");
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
    const previous = history.scrollRestoration;
    history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    return () => {
      history.scrollRestoration = previous;
    };
  }, []);

  useEffect(() => {
    summariesRef.current = summariesById;
  }, [summariesById]);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 48rem)");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- post-mount layout breakpoint
    setNarrowLayout(mq.matches);
    const onMq = () => setNarrowLayout(mq.matches);
    mq.addEventListener("change", onMq);
    return () => mq.removeEventListener("change", onMq);
  }, []);

  useEffect(() => {
    mode3dRef.current = mode3d;
  }, [mode3d]);

  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  const syncFilterMapState = useCallback((map: MapLibreMap, activeFilters: AtlasFilters) => {
    const dimmed = new Set<string>();
    if (filtersActive(activeFilters)) {
      for (const point of pointsRef.current) {
        if (!pointMatchesFilters(point, activeFilters)) dimmed.add(point.id);
      }
    }
    syncAtlasFilterDimming(map, dimmed);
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

  const roofMetersForPoint = useCallback((point: AtlasPoint) => (
    Math.max(Math.round(Math.max(point.roofFt, 12) * FEET_TO_METERS * 10) / 10, 3)
  ), []);

  const syncMapSelectionGraphicsRef = useRef<(map: MapLibreMap) => void>(() => {});

  const syncMapSelectionGraphics = useCallback((map: MapLibreMap) => {
    disposeTilesReadyRef.current?.();
    disposeTilesReadyRef.current = null;

    clearBuildingHighlightState(
      map,
      selectedHighlightIdsRef.current,
      hoveredHighlightIdsRef.current,
    );
    selectedHighlightIdsRef.current = [];
    hoveredHighlightIdsRef.current = [];

    const selected = selectedIdRef.current;
    const hover = hoverIdRef.current;
    const detail = selectionDetailRef.current;
    const zoomOk = map.getZoom() >= ATLAS_FOOTPRINT_MIN_ZOOM;
    const mode3d = mode3dRef.current;
    const byId = byIdRef.current;
    const features: ReturnType<typeof footprintFeature>[] = [];

    const applyRole = (catalogId: string, role: "selected" | "hover") => {
      const point = byId.get(catalogId);
      if (!point || !zoomOk) return;
      const lngLat: [number, number] = [point.lng, point.lat];
      const outline = catalogId === selected && detail?.id === catalogId ? detail.outline : null;

      if (mode3d && usesNycBuildingExtrusions(map)) {
        const bid = resolveCatalogBuildingBid(map, catalogId, lngLat);
        if (bid) {
          const key = role === "selected" ? "selected" : "hovered";
          applyBuildingHighlightState(map, [bid], key, true);
          if (role === "selected") selectedHighlightIdsRef.current = [bid];
          else hoveredHighlightIdsRef.current = [bid];
        }
        return;
      }

      const plan = planBasemapSelection(map, lngLat, outline);
      const sharedFootprint = mode3d && sharedBasemapFootprint(map, lngLat, pointsRef.current);
      const usesBasemapTiles =
        mode3d &&
        plan.tileIds.length > 0 &&
        !plan.geoJsonPolygon &&
        !sharedFootprint;
      const waitingForBasemapTiles =
        mode3d &&
        Boolean(outline) &&
        plan.tileIds.length === 0 &&
        !plan.geoJsonPolygon &&
        !sharedFootprint;

      if (usesBasemapTiles) {
        const key = role === "selected" ? "selected" : "hovered";
        applyBuildingHighlightState(map, plan.tileIds, key, true);
        if (role === "selected") selectedHighlightIdsRef.current = plan.tileIds;
        else hoveredHighlightIdsRef.current = plan.tileIds;
      }

      const needsGeoJson =
        !usesBasemapTiles &&
        !waitingForBasemapTiles &&
        (!mode3d ||
          plan.geoJsonPolygon !== null ||
          sharedFootprint ||
          (!outline && plan.tileIds.length === 0));
      if (!needsGeoJson) return;

      let geometry: Polygon | MultiPolygon | null = plan.geoJsonPolygon;
      if (!geometry && sharedFootprint) geometry = matchOsmFootprintAt(map, lngLat);
      if (!geometry && !mode3d) {
        geometry = outline ?? matchOsmFootprintAt(map, lngLat);
      }
      if (!geometry) return;

      const rowhouseFallback = plan.geoJsonPolygon !== null;
      features.push(
        footprintFeature(
          catalogId,
          rowhouseFallback ? plan.geoJsonPolygon! : geometry,
          roofMetersForPoint(point),
          role === "selected" ? "selected" : "hover",
          rowhouseFallback
            ? {
                baseBumpM: ATLAS_ROWHOUSE_BUMP_M,
                inflateM: 0.3,
                roofExtraM: ATLAS_ROWHOUSE_BUMP_M,
              }
            : undefined,
        ),
      );
    };

    let pendingBasemapTiles = false;
  if (mode3d && zoomOk && usesNycBuildingExtrusions(map) && selectedBidOnlyRef.current && !selected) {
      const bid = selectedBidOnlyRef.current;
      applyBuildingHighlightState(map, [bid], "selected", true);
      selectedHighlightIdsRef.current = [bid];
    }
    if (selected) {
      applyRole(selected, "selected");
      if (mode3d && zoomOk && selectedHighlightIdsRef.current.length === 0) {
        const point = byId.get(selected);
        if (point) {
          if (usesNycBuildingExtrusions(map)) {
            pendingBasemapTiles = true;
          } else {
            const outline = detail?.id === selected ? detail.outline : null;
            const plan = planBasemapSelection(map, [point.lng, point.lat], outline);
            pendingBasemapTiles = !plan.geoJsonPolygon && plan.tileIds.length === 0;
          }
        }
      }
    }
    if (hover && hover !== selected) applyRole(hover, "hover");

    setHighlightCollection(map, { type: "FeatureCollection", features });
    setHighlightLayerVisibility(map, {
      flat2d: !mode3d && features.length > 0,
      extrusionFallback: mode3d && features.length > 0,
    });

    if (zoomOk && selected && detail?.id === selected) {
      const point = byId.get(selected);
      const label = summariesRef.current[selected]?.name ?? selected;
      setSelectionLabel(map, label, point ? [point.lng, point.lat] : null);
      const neighbors: Feature<Point, { n: number; id: string }>[] = [];
      detail.nearby.forEach((row, index) => {
        const neighborPoint = byId.get(row.id);
        if (!neighborPoint) return;
        neighbors.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [neighborPoint.lng, neighborPoint.lat] },
          properties: { n: index + 1, id: row.id },
        });
      });
      setNeighborPins(map, neighbors);
    } else {
      setSelectionLabel(map, null, null);
      setNeighborPins(map, []);
    }

    if (pendingBasemapTiles) {
      const generation = highlightGenerationRef.current;
      disposeTilesReadyRef.current = runWhenBuildingTilesReady(
        map,
        generation,
        () => highlightGenerationRef.current,
        () => syncMapSelectionGraphicsRef.current(map),
      );
    }

    if (typeof window !== "undefined") {
      const win = window as typeof window & {
        __atlasMapSelection?: {
          selectedBuildingIds: (TileFeatureId | BuildingBid)[];
          highlightFeatures: number;
          nycBuildings: boolean;
        };
      };
      win.__atlasMapSelection = {
        selectedBuildingIds: [...selectedHighlightIdsRef.current],
        highlightFeatures: features.length,
        nycBuildings: usesNycBuildingExtrusions(map),
      };
    }
  }, [roofMetersForPoint]);

  useEffect(() => {
    syncMapSelectionGraphicsRef.current = syncMapSelectionGraphics;
  }, [syncMapSelectionGraphics]);

  const refreshList = useCallback((map: MapLibreMap) => {
    const next = buildingsInMapBounds(pointsRef.current, map, summariesRef.current, filtersRef.current);
    const snapshot = next.ids.join("\0");
    if (snapshot !== inViewSnapshotRef.current) {
      inViewSnapshotRef.current = snapshot;
      setInView(next);
    }
  }, []);

  const applyFilters = useCallback((next: AtlasFilters) => {
    filtersRef.current = next;
    setFilters(next);
    rasterRef.current?.refresh();
    syncHistoryUrl(false);
    const map = mapRef.current;
    if (map) {
      refreshList(map);
      syncFilterMapState(map, next);
    }
  }, [refreshList, syncFilterMapState, syncHistoryUrl]);

  const loadSelectionDetail = useCallback(async (id: string | null) => {
    detailRequest.current?.abort();
    setDetailFailed(false);
    if (!id) {
      setSelectionDetail(null);
      setSelectionLoading(false);
      return;
    }
    const request = new AbortController();
    detailRequest.current = request;
    setSelectionLoading(true);
    try {
      const response = await fetch(`/data/selection?id=${encodeURIComponent(id)}`, { signal: request.signal });
      if (!response.ok) throw new Error("selection");
      const json = (await response.json()) as AtlasSelectionDetail;
      if (!request.signal.aborted) setSelectionDetail(json);
    } catch {
      if (!request.signal.aborted) {
        setSelectionDetail(null);
        setDetailFailed(true);
      }
    } finally {
      if (!request.signal.aborted) setSelectionLoading(false);
    }
  }, [setSelectionDetail]);

  const applySelection = useCallback((
    id: string | null,
    tab: AtlasPanelTab,
    options?: { push?: boolean; fly?: boolean },
  ) => {
    setShareMessage("");
    const previous = selectedIdRef.current;
    selectedBidOnlyRef.current = null;
    hoverIdRef.current = null;
    setHoverId(null);
    selectedIdRef.current = id;
    if (id) setFilterPanelOpen(false);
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
    highlightGenerationRef.current += 1;
    const map = mapRef.current;
    if (map?.getSource("catalog")) {
      syncCatalogPinSelection(map, "catalog", previous, id);
      syncMapSelectionGraphics(map);
    }
    void loadSelectionDetail(id);
    syncHistoryUrl(options?.push ?? false);
    if (rasterRef.current) {
      const point = id && byIdRef.current.get(id);
      if (options?.fly && point) rasterRef.current.focus(point);
      else rasterRef.current.refresh();
    }
    if (options?.fly && id && map) {
      const point = byIdRef.current.get(id);
      if (point) {
        map.flyTo({
          center: [point.lng, point.lat],
          zoom: Math.max(map.getZoom(), 16),
          duration: 450,
          essential: false,
        });
      }
    }
  }, [loadSelectionDetail, setPanelTab, setSelectedId, setSheetStop, syncHistoryUrl, syncMapSelectionGraphics]);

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
    if (!map) return;
    syncMapSelectionGraphics(map);
  }, [selectionDetail, syncMapSelectionGraphics]);

  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname !== "/") return;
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
        highlightGenerationRef.current += 1;
      }
      if (params.sel) setSheetStop("half");
      const camera = parseAtlasCamera(params.at) ?? initialCamera;
      mode3dRef.current = camera.pitch > 0 && !rasterRef.current;
      setMode3d(mode3dRef.current);
      cameraAtRef.current = serializeAtlasCamera(camera);
      setBackAt(window.location.pathname + window.location.search);
      rasterRef.current?.jump(camera);
      void loadSelectionDetail(params.sel);
      const map = mapRef.current;
      if (map?.getSource("catalog")) {
        map.jumpTo({ center: [camera.lng, camera.lat], zoom: camera.zoom, bearing: camera.bearing, pitch: camera.pitch });
        refreshList(map);
        syncFilterMapState(map, params.filters);
        syncCatalogPinSelection(map, "catalog", previousSel, params.sel);
        syncMapSelectionGraphics(map);
      }
    };
    // Next can restore the original server props when returning from a detail page.
    // The current history entry has the camera, filters and tab chosen since then.
    onPopState();
    window.addEventListener("popstate", onPopState);
    return () => {
      detailRequest.current?.abort();
      window.removeEventListener("popstate", onPopState);
    };
  }, [initialCamera, loadSelectionDetail, refreshList, syncFilterMapState, syncMapSelectionGraphics]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape") return;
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
  }, [refreshList, syncHistoryUrl]);

  const setHover = useCallback((id: string | null, pointer?: { x: number; y: number }) => {
    const map = mapRef.current;
    if (hoverIdRef.current === id || (id && (map?.isMoving() || selectedIdRef.current))) return;
    hoverIdRef.current = id;
    setHoverId(id);
    setHoverPointer(pointer ?? null);
    if (map) syncMapSelectionGraphics(map);
  }, [setHoverId, setHoverPointer, syncMapSelectionGraphics]);

  const mountLayers = useCallback((map: MapLibreMap) => {
    const markers = markersRef.current;
    const boroughLabels = boroughLabelsRef.current;
    if (!markers || !boroughLabels) return;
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

    detachContextHandlersRef.current?.();
    detachContextHandlersRef.current = attachContextBuildingMapHandlers(map, {
      getPoints: () => pointsRef.current,
      onSelectCatalog: (catalogId) => {
        selectedBidOnlyRef.current = null;
        applySelection(catalogId, tabRef.current, { push: true, fly: false });
      },
      onHighlightBidOnly: (bid) => {
        applySelection(null, "nearby");
        selectedBidOnlyRef.current = bid;
        highlightGenerationRef.current += 1;
        syncMapSelectionGraphics(map);
      },
      onHoverCatalog: (catalogId) => {
        setHover(catalogId);
      },
      isNarrow: () => window.matchMedia("(max-width: 48rem)").matches,
    });

    const onPinMove = (event: import("maplibre-gl").MapMouseEvent & { features?: import("maplibre-gl").MapGeoJSONFeature[] }) => {
      if (window.matchMedia("(max-width: 48rem)").matches) return;
      const feature = event.features?.[0];
      const id = feature?.id;
      if (typeof id === "string") {
        const rect = map.getContainer().getBoundingClientRect();
        setHover(id, { x: event.point.x + rect.left, y: event.point.y + rect.top });
      }
    };
    const onPinLeave = () => setHover(null);
    const detachPins = detachPinHandlersRef.current;
    map.on("mousemove", "pin-dot", onPinMove);
    map.on("mouseleave", "pin-dot", onPinLeave);
    detachPinHandlersRef.current = () => {
      map.off("mousemove", "pin-dot", onPinMove);
      map.off("mouseleave", "pin-dot", onPinLeave);
      detachPins?.();
    };

    const enabled = mode3dRef.current;
    syncAtmosphere(map);
    syncCatalogPinPitchAlignment(map, enabled);
    if (!enabled) applyExplore3dCamera(map, false, false);
    map.resize();
    refreshList(map);
    syncFilterMapState(map, filtersRef.current);
    syncMapSelectionGraphics(map);
  }, [applySelection, refreshList, setHover, syncAtmosphere, syncFilterMapState, syncMapSelectionGraphics]);

  useEffect(() => {
    const element = mapContainer.current;
    if (!element) return;

    let cancelled = false;
    let dispose: (() => void) | undefined;
    let resizeObserver: ResizeObserver | undefined;
    loadStartedRef.current = performance.now();
    warmAtlasHome();

    const params = readAtlasHomeParams(window.location.search);
    const camera = parseAtlasCamera(params.at) ?? initialCamera;
    const fitOnLoad = !params.at && !params.sel && filtersActive(params.filters);
    const map3dInitial = camera.pitch > 0;
    const useRaster = webglUnavailable();
    const engine = useRaster ? Promise.resolve(null) : loadMapLibre().catch(() => null);

    const applyPointsPayload = (pointsPayload: Awaited<ReturnType<typeof loadAtlasPointsPayload>>) => {
      pointsRef.current = pointsPayload.points;
      const summaries = summariesByIdFromPoints(pointsPayload.points);
      summariesRef.current = summaries;
      setSummariesById(summaries);
      byIdRef.current = pointById(pointsPayload.points);
      setCatalogPoints(pointsPayload.points);
      markersRef.current = markersGeoJsonFromPoints(pointsPayload.points);
      boroughLabelsRef.current = boroughLabelGeoJsonFromPoints(pointsPayload.points);
      const map = mapRef.current;
      if (map?.isStyleLoaded()) mountLayers(map);
    };

    const startRaster = async () => {
      const { createRasterMap } = await import("@/lib/atlas-raster");
      if (cancelled) return;
      element.replaceChildren();
      element.classList.remove("maplibregl-map");
      const rasterMap = createRasterMap(element, camera, pointsRef.current,
        () => ({ filters: filtersRef.current, selected: selectedIdRef.current }),
        id => applySelection(id, tabRef.current, { push: true, fly: true }),
        (camera, ids) => {
          ids.sort((a, b) => summariesRef.current[a].name.localeCompare(summariesRef.current[b].name, "en-US"));
          setInView({ count: ids.length, ids });
          cameraAtRef.current = serializeAtlasCamera(camera);
          syncHistoryUrl(false);
        });
      rasterRef.current = rasterMap;
      if (fitOnLoad) fitFilteredPoints(null, rasterMap, pointsRef.current, filtersRef.current, 0);
      dispose = () => {
        rasterMap.remove();
        rasterRef.current = null;
      };
      setRaster(true);
      setMode3d(false);
      setLoadState("ready");
    };
    const pointsPromise = loadAtlasPointsPayload();

    void engine.then(async (maplibre) => {
      if (cancelled) return;
      if (!maplibre) {
        const pointsPayload = await pointsPromise;
        if (cancelled) return;
        applyPointsPayload(pointsPayload);
        return startRaster();
      }

      maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());
      ensurePmtilesProtocol(maplibre);
      nycBuildingsEnabledRef.current = true;

      let map: MapLibreMap;
      try {
        map = new maplibre.Map({
          container: element,
          style: blankStyle,
          center: [camera.lng, camera.lat],
          zoom: camera.zoom,
          pitch: map3dInitial ? camera.pitch : 0,
          bearing: map3dInitial ? camera.bearing : 0,
          maxPitch: 68,
          attributionControl: { compact: true },
          pixelRatio: Math.min(window.devicePixelRatio, 2),
          minZoom: 8,
          maxZoom: 19,
        });
      } catch {
        const pointsPayload = await pointsPromise;
        if (cancelled) return;
        applyPointsPayload(pointsPayload);
        return startRaster();
      }
      setRaster(false);
      mapRef.current = map;
      map.getCanvas().setAttribute("tabindex", "-1");
      if (typeof window !== "undefined") {
        const win = window as typeof window & {
          __atlasMap?: MapLibreMap;
          __atlasStyleErrors?: string[];
        };
        win.__atlasMap = map;
        win.__atlasStyleErrors = [];
        map.on("error", (event) => {
          if ((win.__atlasStyleErrors?.length ?? 0) < 30) win.__atlasStyleErrors?.push(event.error?.message ?? "map error");
        });
      }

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

      void pointsPromise.then((pointsPayload) => {
        if (cancelled) return;
        applyPointsPayload(pointsPayload);
        if (fitOnLoad) fitFilteredPoints(map, null, pointsPayload.points, filtersRef.current, 0);
      });

      map.on("style.load", () => {
        mountLayers(map);
        syncAtmosphere(map);
        markReady();
      });

      map.on("movestart", () => setHover(null));
      map.on("moveend", () => {
        onCameraMove(map);
        if (selectedIdRef.current || selectedBidOnlyRef.current) syncMapSelectionGraphics(map);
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
          duration: 550,
          essential: false,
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

      const basemapTimeout = window.setTimeout(() => {
        basemapFailed = true;
        if (!cancelled) setLoadState("fallback");
      }, 8000);

      void loadBasemapStyle()
        .then((style) => {
          if (cancelled) return;
          detachPinHandlersRef.current?.();
          detachPinHandlersRef.current = null;
          detachContextHandlersRef.current?.();
          detachContextHandlersRef.current = null;
          map.setStyle(
            withExploreBasemapBuildings(style, { nycBuildings: true }),
            { diff: false },
          );
        })
        .catch(() => {
          if (cancelled) return;
          basemapFailed = true;
          setLoadState("fallback");
        })
        .finally(() => window.clearTimeout(basemapTimeout));

      map.on("error", (event) => {
        const message = event.error?.message ?? "map error";
        const sourceId = "sourceId" in event ? String(event.sourceId ?? "") : "";
        if (process.env.NODE_ENV !== "production") {
          console.warn("[atlas-map]", message);
        }
        if (
          nycBuildingsEnabledRef.current &&
          (sourceId === NYC_BUILDINGS_SOURCE || /pmtiles|nyc-buildings/i.test(message))
        ) {
          nycBuildingsEnabledRef.current = false;
          replaceContextBuildingsWithOpenFreeMap(map);
          mountLayers(map);
        }
        if (/webgl/i.test(message)) {
          setLoadState("error");
          setMode3d(false);
          setForced2dReason("WebGL error");
        }
      });

      dispose = () => {
        window.clearTimeout(basemapTimeout);
        resizeObserver?.disconnect();
        detachPinHandlersRef.current?.();
        detachContextHandlersRef.current?.();
        disposeTilesReadyRef.current?.();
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
    applySelection,
    setHover,
    syncHistoryUrl,
    initialCamera,
    mountLayers,
    onCameraMove,
    refreshList,
    syncAtmosphere,
    syncMapSelectionGraphics,
  ]);

  useEffect(() => {
    storeMapLightingMode(mapLighting);
  }, [mapLighting]);

  useEffect(() => {
    storeMapBasemapSurface(basemapSurface);
  }, [basemapSurface]);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.isStyleLoaded()) syncAtmosphere(map);
  }, [syncAtmosphere]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getSource("catalog")) return;
    syncCatalogPinPitchAlignment(map, mode3d);
    applyExplore3dCamera(map, mode3d, true);
    syncMapSelectionGraphics(map);
  }, [mode3d, syncMapSelectionGraphics]);

  const resetView = () => {
    rasterRef.current?.jump(DEFAULT_ATLAS_CAMERA);
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({
      center: [DEFAULT_ATLAS_CAMERA.lng, DEFAULT_ATLAS_CAMERA.lat],
      zoom: DEFAULT_ATLAS_CAMERA.zoom,
      pitch: mode3d ? DEFAULT_ATLAS_CAMERA.pitch : 0,
      bearing: mode3d ? DEFAULT_ATLAS_CAMERA.bearing : 0,
      duration: 550,
      essential: false,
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
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareMessage("Link copied");
    } catch {
      setShareMessage("Copy the URL from your browser");
    }
    window.setTimeout(() => setShareMessage(""), 3000);
  };

  const closePanel = () => {
    closeSelection();
  };

  const pickBuilding = useCallback((id: string) => {
    applySelection(id, tabRef.current, { push: true, fly: true });
  }, [applySelection]);

  const fitMatches = () => {
    if (selectedIdRef.current) closeSelection();
    fitFilteredPoints(mapRef.current, rasterRef.current, catalogPoints, filters, 450);
    setSheetStop("closed");
    setFilterPanelOpen(false);
    setFilterSheetOpen(false);
  };

  const showBasemapNotice = loadState === "fallback";
  const showListThumbnails = loadState === "ready" || loadState === "fallback";
  const hoverBuilding = hoverId ? summariesById[hoverId] : null;

  const listHeading = selectedId ? "Building" : "In view";
  const listIntro = loadState === "error" ? "Map unavailable" : !catalogPoints.length ? "Loading buildings…" : selectedId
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
    if (id === "landmark") return applyFilters({ ...filters, landmark: !filters.landmark });
    if (id === "photo") return applyFilters({ ...filters, photo: !filters.photo, photoNo: false });
    if (id === "photoNo") return applyFilters({ ...filters, photoNo: !filters.photoNo, photo: false });
    setSection(id);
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
        {!catalogPoints.length ? listIntro : activeFilters
          ? `${buildingsMatchCountLabel(facetToggles.total)} the current filters. ${inView.count.toLocaleString("en-US")} in view.`
          : inView.count === 1
            ? "1 building in view."
            : `${inView.count.toLocaleString("en-US")} buildings in view.`}
      </div>
      {!narrowLayout && (
        <aside className="atlas-home-sidebar" aria-label={selectedId ? "Selected building" : "Buildings in view"}>
          <FilterPanel
            section={section}
            onShow={fitMatches}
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
              detailLoading={selectionLoading}
              onRetry={detailFailed ? () => void loadSelectionDetail(selectedId) : undefined}
              onTab={(tab) => {
                tabRef.current = tab;
                setPanelTab(tab);
                syncHistoryUrl(false);
              }}
              onClose={closePanel}
              shareMessage={shareMessage}
              onShare={() => void shareSelection()}
              onPickBuilding={pickBuilding}
            />
          ) : null}
          <div className="atlas-home-sidebar-stack" hidden={!desktopListLive}>
            {desktopListLive && (
              <header className="atlas-home-sidebar-head">
                <h2>{listHeading}</h2>
                <p>{listIntro}</p>
                {catalogPoints.length > 0 && !inView.count && (
                  <p>{activeFilters ? facetToggles.total ? "Choose Show matches to see results elsewhere." : "Try removing a filter." : "Zoom out or reset the map to find buildings."}</p>
                )}
              </header>
            )}
            <AtlasHomeVirtualList
              buildingIds={inView.ids}
              summariesById={summariesById}
              back={backAt}
              selectedId={selectedId}
              onSelect={pickBuilding}
              measureHeights={desktopListLive}
              showThumbnails={showListThumbnails}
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
          section={section}
          onShow={fitMatches}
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
        <details className="atlas-home-legend">
          <summary className="atlas-home-legend-title">Map key</summary>
          <ul>
            <li><span className="atlas-swatch atlas-swatch-standing" aria-hidden="true" /> Standing</li>
            <li><span className="atlas-swatch atlas-swatch-lost" aria-hidden="true" /> Lost or demolished</li>
            <li><span className="atlas-swatch atlas-swatch-project" aria-hidden="true" /> Under construction or planned</li>
            <li><span className="atlas-swatch" style={{ background: "#667085" }} aria-hidden="true" /> Other or unknown</li>
          </ul>
        </details>
        <div className="atlas-home-map-tools">
          {!raster && mode3d && (loadState === "ready" || loadState === "fallback") && (
            <div className="atlas-map-atmosphere" role="group" aria-label="Map lighting">
              {(
                [
                  ["day", "Day"],
                  ["golden-hour", "Golden"],
                  ["blue-hour", "Blue"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className="atlas-tool-btn atlas-tool-btn-compact"
                  aria-pressed={mapLighting === mode}
                  onClick={() => setMapLighting(mode)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {!raster && mode3d && (loadState === "ready" || loadState === "fallback") && (
            <div className="atlas-map-atmosphere" role="group" aria-label="Basemap">
              {(
                [
                  ["map", "Map"],
                  ["satellite", "Sat"],
                ] as const
              ).map(([surface, label]) => (
                <button
                  key={surface}
                  type="button"
                  className="atlas-tool-btn atlas-tool-btn-compact"
                  aria-pressed={basemapSurface === surface}
                  onClick={() => setBasemapSurface(surface)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {activeFilters && facetToggles.total > 0 && inView.count < facetToggles.total && <button className="atlas-tool-btn" onClick={fitMatches}>Show matches</button>}
          {!raster && (loadState === "ready" || loadState === "fallback") && (
            <button type="button" className="atlas-tool-btn" aria-label={mode3d ? "Switch to 2D" : "Switch to 3D"} onClick={toggle3d}>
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
        {forced2dReason && loadState === "ready" && !raster && (
          <p className="atlas-map-status" role="status">Showing 2D pins ({forced2dReason}).</p>
        )}
        {loadState === "error" && (
          <p className="atlas-map-status" role="status">Map unavailable. <Link href="/buildings">Browse buildings</Link> or <button onClick={() => window.location.reload()}>retry</button>.</p>
        )}
      </div>

      {narrowLayout && (
        <button
          type="button"
          className="atlas-home-sheet-trigger"
          aria-expanded={sheetStop !== "closed"}
          onClick={() => setSheetStop((stop) => (stop === "closed" ? "half" : "closed"))}
        >
          <span>{!catalogPoints.length ? "Loading…" : selectedId ? summariesById[selectedId]?.name ?? "Building" : `${inView.count.toLocaleString("en-US")} in view`}</span>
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
              detailLoading={selectionLoading}
              onRetry={detailFailed ? () => void loadSelectionDetail(selectedId) : undefined}
              onTab={(tab) => {
                tabRef.current = tab;
                setPanelTab(tab);
                syncHistoryUrl(false);
              }}
              onClose={() => {
                closePanel();
                setSheetStop("closed");
              }}
              shareMessage={shareMessage}
              onShare={() => void shareSelection()}
              onPickBuilding={pickFromSheet}
            />
          ) : null}
          <div className="atlas-home-sidebar-stack" hidden={!sheetListLive}>
            {sheetListLive && (
              <div className="atlas-home-sheet-head">
                <h2>In view</h2>
                <p role="status">{listIntro}</p>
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
                showThumbnails={showListThumbnails}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}