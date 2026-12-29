"use client";

import Image from "next/image";
import Link from "next/link";
import { Dices, Minus, Plus, Search, Telescope, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAtlasSearch } from "@/components/atlas-search-provider";
import { BuildingCard, type NextStop } from "@/components/play/building-card";
import { PlaceCard } from "@/components/play/place-card";
import { catalogIdExpression, mapFeatureId } from "@/lib/tower-shapes";
import { bridgePlace, mapClickTarget, type MapPlace } from "@/lib/map-places";
import { TimeBar } from "@/components/play/time-bar";
import { MainTabs, Wordmark } from "@/components/site-header";
import { placeCallouts, type Roof, type MapSpace } from "@/lib/play-callouts";
import type { AtlasPoint } from "@/lib/atlas";
import { parseAtlasCamera, serializeAtlasCamera, type AtlasCamera } from "@/lib/atlas-camera";
import { loadAtlasPointsPayload } from "@/lib/atlas-client-data";
import { webglUnavailable } from "@/lib/atlas-device";
import { EMPTY_ATLAS_FILTERS, filtersActive, pointMatchesFilters, type AtlasFilters } from "@/lib/atlas-filters";
import { loadBasemapStyle, loadMapLibre } from "@/lib/atlas-home-warmup";
import type { RasterMap } from "@/lib/atlas-raster";
import type { AtlasSelectionDetail } from "@/lib/atlas-selection-detail";
import { atlasHomePath, readAtlasHomeParams } from "@/lib/atlas-selection-url";
import { ensurePmtilesProtocol, NYC_BUILDINGS_SOURCE, NYC_BUILDINGS_SOURCE_LAYER } from "@/lib/nyc-buildings-tiles";
import {
  BUILDINGS_LAYER, BRIDGES_LAYER, bridgePaint, buildingPaint, dotCollection, dotRadius, DOTS_LAYER, DOTS_SOURCE, loneDotsFilter, LONE_DOTS_LAYER, mapYear, playMapStyle,
} from "@/lib/play-map";
import { finishedYear, TIME_END, TIME_START } from "@/lib/play-time";
import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent } from "maplibre-gl";

type Props = {
  initialCamera: AtlasCamera;
  initialSel: string | null;
  initialFilters: AtlasFilters;
  initialYear: number | null;
  filterLabel: string | null;
  totalCount: number;
};

const PHONE = "(max-width: 48rem)";
const BASEMAP_WAIT_MS = 6000;
/** One year on screen while playing. The whole run takes about 25 seconds. */
const PLAY_TICK_MS = 110;
/** Repainting the buildings is slower than the year counter, so the map follows in bigger steps. */
const MAP_YEAR_MS = 320;
/** While time travelling, buildings this new are called out as they go up. */
const NEW_FOR_YEARS = 6;
const PICKS = 4;
const WALK_METERS = 900;
const SURPRISE_POOL = 400;

const isPhone = () => window.matchMedia(PHONE).matches;

/** Map area left uncovered by the panels, so buildings are centered where they can be seen. */
function viewPadding(card: boolean) {
  if (!isPhone()) return { left: 420, right: 24, top: 24, bottom: window.innerWidth < 1184 ? 170 : 130 };
  return { left: 0, right: 0, top: 80, bottom: card ? Math.round(window.innerHeight * 0.56) : 250 };
}

function meters(a: AtlasPoint, b: AtlasPoint) {
  const x = (a.lng - b.lng) * 84_300;
  const y = (a.lat - b.lat) * 111_000;
  return Math.hypot(x, y);
}

/** Camera for one building. Tall towers need more room above them. */
function buildingView(point: AtlasPoint) {
  const zoom = point.roofFt > 700 ? 15.3 : point.roofFt > 350 ? 15.8 : 16.4;
  return {
    center: [point.lng, point.lat] as [number, number],
    zoom: isPhone() && point.roofFt > 350 ? zoom - 0.8 : zoom,
    pitch: 58,
    padding: viewPadding(true),
  };
}

/** Screen position of a building's roof. MapLibre only projects ground points, so the height is added by hand. */
function roofPosition(map: MapLibreMap, point: AtlasPoint) {
  const ground = map.project([point.lng, point.lat]);
  const bearing = (map.getBearing() * Math.PI) / 180;
  const sideways = map.project([
    point.lng + (100 * Math.cos(bearing)) / 84_300,
    point.lat - (100 * Math.sin(bearing)) / 111_000,
  ]);
  const pixelsPerMeter = Math.hypot(sideways.x - ground.x, sideways.y - ground.y) / 100;
  const rise = map.getZoom() < 13 ? 0 : point.roofFt * 0.3048 * pixelsPerMeter * Math.sin((map.getPitch() * Math.PI) / 180);
  return { x: ground.x, y: ground.y - rise };
}

function wasThere(point: AtlasPoint, year: number) {
  if (year >= TIME_END) return true;
  const built = mapYear(point);
  return built !== null && built <= year;
}

/** Best place to walk to next: close, well known, with a photo, and not already visited. */
function nextStop(from: AtlasPoint, points: AtlasPoint[], visited: Set<string>): NextStop | null {
  let best: NextStop | null = null;
  let bestScore = -Infinity;
  for (const point of points) {
    if (point.id === from.id || visited.has(point.id) || !point.photoUrl || point.statusGroup !== "standing") continue;
    const distance = meters(from, point);
    if (distance > WALK_METERS) continue;
    const score = point.fame - distance / 120;
    if (score > bestScore) {
      bestScore = score;
      best = { point, meters: distance };
    }
  }
  return best;
}

export function PlayMap({ initialCamera: camera0, initialSel, initialFilters, initialYear, filterLabel, totalCount }: Props) {
  const { openSearch, setMapTarget } = useAtlasSearch();
  // A new object on every server render; only the first one may start a map.
  const [initialCamera] = useState(camera0);
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const rasterRef = useRef<RasterMap | null>(null);
  const hoveredRef = useRef<{ bid: string; id: string } | null>(null);
  /** Left out of the address until the map has moved. */
  const cameraRef = useRef<string | undefined>(undefined);
  const visitedRef = useRef(new Set<string>(initialSel ? [initialSel] : []));
  /** Names for the filters seen this visit, so Back can label them again. */
  const filterNames = useRef(new Map([[JSON.stringify(initialFilters), filterLabel]]));
  const loneRef = useRef({ checked: new Set<string>(), without: new Set<string>() });

  const [points, setPoints] = useState<AtlasPoint[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "flat" | "error">("loading");
  const [selectedId, setSelectedId] = useState(initialSel);
  const [place, setPlace] = useState<MapPlace | null>(null);
  const [detail, setDetail] = useState<AtlasSelectionDetail | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [filters, setFilters] = useState(initialFilters);
  const [filterName, setFilterName] = useState(filterLabel);
  const [year, setYear] = useState(initialYear ?? TIME_END);
  const [playing, setPlaying] = useState(false);
  const [hover, setHover] = useState<Roof | null>(null);
  const [moving, setMoving] = useState(false);
  const [inView, setInView] = useState<AtlasPoint[]>([]);
  const [layout, setLayout] = useState<{ roofs: Roof[]; space: MapSpace } | null>(null);
  const [back, setBack] = useState("/");

  const byId = useMemo(() => new Map(points.map((point) => [point.id, point])), [points]);
  const filtered = filtersActive(filters);
  const shown = useMemo(
    () => (filtered ? points.filter((point) => pointMatchesFilters(point, filters)) : points),
    [filtered, filters, points],
  );
  const selected = selectedId ? byId.get(selectedId) ?? null : null;

  // Event handlers registered once on the map read the latest values from here.
  const live = useRef({ points, shown, byId, filters, year, selectedId, place });
  useEffect(() => {
    live.current = { points, shown, byId, filters, year, selectedId, place };
  });

  const syncUrl = useCallback((push = false) => {
    if (window.location.pathname !== "/") return;
    const { filters: nextFilters, year: nextYear, selectedId: sel } = live.current;
    const path = atlasHomePath({
      at: cameraRef.current, sel, filters: nextFilters, year: nextYear < TIME_END ? nextYear : null,
    });
    setBack(path);
    if (path === window.location.pathname + window.location.search) return;
    if (push) window.history.pushState(null, "", path);
    else window.history.replaceState(null, "", path);
  }, []);

  const refreshView = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const { clientWidth, clientHeight } = map.getContainer();
    const pad = map.getPadding();
    const bounds = map.getBounds();
    const visible = live.current.shown.filter((point) => {
      if (!bounds.contains([point.lng, point.lat])) return false;
      const { x, y } = map.project([point.lng, point.lat]);
      return x > (pad.left ?? 0) && x < clientWidth - (pad.right ?? 0) &&
        y > (pad.top ?? 0) + 40 && y < clientHeight - (pad.bottom ?? 0);
    });
    setInView(visible);
    const root = map.getContainer().parentElement;
    const panel = root?.querySelector(".pl-top")?.getBoundingClientRect();
    const time = root?.querySelector(".pl-time")?.getBoundingClientRect();
    const credits = root?.querySelector(".maplibregl-ctrl-attrib")?.getBoundingClientRect();
    const phone = isPhone();
    const space = {
      phone,
      left: phone ? 12 : (panel?.right ?? 396) + 20,
      right: clientWidth - (phone ? 12 : 90),
      top: phone ? (panel?.bottom ?? 80) + 16 : 16,
      bottom: Math.min(time?.top ?? clientHeight, credits?.height ? credits.top : clientHeight) - 18,
    };
    const roofs = visible.map(point => ({ point, ...roofPosition(map, point) }));
    roofs.sort((a, b) => b.point.fame - a.point.fame + (b.point.roofFt - a.point.roofFt) / 100);
    setLayout({ roofs, space });
  }, []);

  const flyTo = useCallback((point: AtlasPoint) => {
    rasterRef.current?.focus(point);
    const map = mapRef.current;
    if (!map) return;
    const far = map.getZoom() < 12 || !map.getBounds().contains([point.lng, point.lat]);
    map.flyTo({
      ...buildingView(point),
      duration: far ? 1800 : 900,
      essential: false,
    });
  }, []);

  const pick = useCallback((id: string, options?: { stay?: boolean }) => {
    const point = live.current.byId.get(id);
    if (!point) return;
    visitedRef.current.add(id);
    setPlaying(false);
    setHover(null);
    if (!wasThere(point, live.current.year)) {
      live.current.year = TIME_END;
      setYear(TIME_END);
    }
    live.current.selectedId = id;
    live.current.place = null;
    setSelectedId(id);
    setPlace(null);
    syncUrl(true);
    if (!options?.stay || isPhone()) flyTo(point);
  }, [flyTo, syncUrl]);

  const pickPlace = useCallback((next: MapPlace) => {
    setPlaying(false);
    setHover(null);
    if (next.year !== null && live.current.year < next.year) {
      live.current.year = TIME_END;
      setYear(TIME_END);
    }
    live.current.selectedId = null;
    live.current.place = next;
    setSelectedId(null);
    setPlace(next);
    mapRef.current?.setPadding(viewPadding(true));
  }, []);

  const close = useCallback(() => {
    live.current.selectedId = null;
    live.current.place = null;
    setSelectedId(null);
    setPlace(null);
    syncUrl(true);
    mapRef.current?.easeTo({ padding: viewPadding(false), duration: 350, essential: false });
  }, [syncUrl]);

  const showFilter = useCallback((next: AtlasFilters, name: string | null) => {
    live.current.filters = next;
    live.current.selectedId = null;
    live.current.place = null;
    setFilters(next);
    setFilterName(name);
    filterNames.current.set(JSON.stringify(next), name);
    setSelectedId(null);
    setPlace(null);
    syncUrl(true);
    const matches = live.current.points.filter((point) => pointMatchesFilters(point, next));
    if (!filtersActive(next) || !matches.length) return;
    rasterRef.current?.fit(matches);
    fitPoints(mapRef.current, matches, 900);
  }, [syncUrl]);

  const surprise = useCallback(() => {
    const { shown: pool, selectedId: current } = live.current;
    const known = pool.filter((point) => point.photoUrl && point.statusGroup === "standing" && point.id !== current)
      .sort((a, b) => b.fame - a.fame).slice(0, SURPRISE_POOL);
    const fresh = known.filter((point) => !visitedRef.current.has(point.id));
    const choices = fresh.length ? fresh : known;
    const choice = choices[Math.floor(Math.random() * choices.length)];
    if (choice) pick(choice.id);
  }, [pick]);

  // Search opens buildings and filters on this map instead of leaving it.
  useEffect(() => {
    setMapTarget({ building: pick, filter: showFilter });
    return () => setMapTarget(null);
  }, [pick, setMapTarget, showFilter]);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let cancelled = false;
    let dispose = () => {};

    const params = readAtlasHomeParams(window.location.search);
    const camera = parseAtlasCamera(params.at) ?? initialCamera;
    cameraRef.current = params.at;
    const home = !params.at && !params.sel;
    const pointsLoaded = loadAtlasPointsPayload().then((payload) => {
      if (!cancelled) setPoints(payload.points);
      return payload.points;
    });
    pointsLoaded.catch(() => { if (!cancelled) setStatus("error"); });

    const startFlat = async () => {
      const [{ createRasterMap }, loaded] = await Promise.all([import("@/lib/atlas-raster"), pointsLoaded]);
      if (cancelled) return;
      element.replaceChildren();
      const raster = createRasterMap(
        element, camera, loaded,
        () => ({ filters: live.current.filters, selected: live.current.selectedId }),
        (id) => pick(id),
        (nextCamera, ids) => {
          const visible = new Set(ids);
          setInView(loaded.filter((point) => visible.has(point.id)));
          cameraRef.current = serializeAtlasCamera(nextCamera);
          syncUrl();
        },
      );
      rasterRef.current = raster;
      dispose = () => { raster.remove(); rasterRef.current = null; };
      setStatus("flat");
    };

    const start = async () => {
      const maplibre = webglUnavailable() ? null : await loadMapLibre().catch(() => null);
      if (cancelled) return;
      if (!maplibre) return startFlat();
      maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());
      ensurePmtilesProtocol(maplibre);
      const basemap = await Promise.race([
        loadBasemapStyle().catch(() => null),
        new Promise<null>((resolve) => { window.setTimeout(() => resolve(null), BASEMAP_WAIT_MS); }),
      ]);
      if (cancelled) return;
      let map: MapLibreMap;
      try {
        map = new maplibre.Map({
          container: element,
          style: playMapStyle(basemap),
          center: [camera.lng, camera.lat + (home && isPhone() ? 0.002 : 0)],
          zoom: home && isPhone() ? camera.zoom - 0.55 : camera.zoom,
          pitch: camera.pitch,
          bearing: camera.bearing,
          minZoom: 9,
          maxZoom: 18.5,
          maxPitch: 70,
          attributionControl: { compact: true },
          pixelRatio: Math.min(window.devicePixelRatio, 2),
        });
      } catch {
        return startFlat();
      }
      map.jumpTo({ padding: viewPadding(Boolean(params.sel)) });
      mapRef.current = map;
      (window as typeof window & { __playMap?: MapLibreMap }).__playMap = map;

      const canHover = window.matchMedia("(hover: hover)").matches;
      const setHovered = (bid: string | null, id = "") => {
        const previous = hoveredRef.current;
        if (previous?.bid === bid && previous.id === id) return;
        const target = (id: string) => ({ source: NYC_BUILDINGS_SOURCE, sourceLayer: NYC_BUILDINGS_SOURCE_LAYER, id });
        if (previous) map.removeFeatureState(target(previous.bid), "hoveredId");
        if (bid) map.setFeatureState(target(bid), { hoveredId: id });
        hoveredRef.current = bid ? { bid, id } : null;
      };
      const catalogIdAt = (event: MapLayerMouseEvent) => {
        const feature = event.features?.[0];
        const id = mapFeatureId(feature?.properties ?? {});
        return typeof id === "string" && live.current.byId.has(id) ? { id, bid: feature?.properties?.bid as string | undefined } : null;
      };
      const layers = [BUILDINGS_LAYER, BRIDGES_LAYER, DOTS_LAYER, LONE_DOTS_LAYER];
      map.on("click", layers, (event) => {
        const feature = event.features?.[0];
        if (feature?.layer.id === BRIDGES_LAYER) {
          const next = bridgePlace(String(feature.properties?.key ?? ""));
          if (next) pickPlace(next);
          return;
        }
        const hit = catalogIdAt(event);
        if (hit) {
          pick(hit.id, { stay: map.getZoom() >= 15 });
          return;
        }
        const target = mapClickTarget(feature?.properties ?? {}, live.current.byId);
        if (target?.type === "place") pickPlace(target.place);
      });
      if (canHover) {
        map.on("mousemove", layers, (event) => {
          if (map.isMoving()) return;
          const feature = event.features?.[0];
          const hit = feature?.layer.id === BRIDGES_LAYER ? null : catalogIdAt(event);
          const placeHit = feature?.layer.id === BRIDGES_LAYER
            ? bridgePlace(String(feature.properties?.key ?? ""))
            : mapClickTarget(feature?.properties ?? {}, live.current.byId);
          map.getCanvas().style.cursor = hit || placeHit ? "pointer" : "";
          const point = hit && live.current.byId.get(hit.id);
          if (point && wasThere(point, live.current.year)) {
            const roof = roofPosition(map, point);
            setHover(previous => previous?.point === point ? previous : { point, ...roof });
          } else setHover(null);
          setHovered(hit?.bid ?? null, hit?.id);
        });
        map.on("mouseleave", layers, () => {
          map.getCanvas().style.cursor = "";
          setHover(null);
          setHovered(null);
        });
      }
      map.on("movestart", () => { setMoving(true); setHover(null); setHovered(null); });
      map.on("moveend", () => {
        setMoving(false);
        const center = map.getCenter();
        cameraRef.current = serializeAtlasCamera({
          lng: center.lng, lat: center.lat, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(),
        });
        refreshView();
        syncUrl();
      });
      // Catalog buildings with no 3D shape get a dot. Each building in view is looked up once.
      map.on("idle", () => {
        if (map.getZoom() < 14) return;
        const { checked, without } = loneRef.current;
        const bounds = map.getBounds();
        const unknown = live.current.points.filter((point) => !checked.has(point.id) && bounds.contains([point.lng, point.lat])).map((point) => point.id);
        if (!unknown.length) return;
        const found = new Set(map.querySourceFeatures(NYC_BUILDINGS_SOURCE, {
          sourceLayer: NYC_BUILDINGS_SOURCE_LAYER,
          filter: ["in", catalogIdExpression, ["literal", unknown]],
        }).map((feature) => mapFeatureId(feature.properties)));
        const before = without.size;
        for (const id of unknown) {
          checked.add(id);
          if (!found.has(id)) without.add(id);
        }
        if (without.size > before) map.setFilter(LONE_DOTS_LAYER, loneDotsFilter([...without]));
      });
      map.on("load", () => {
        if (window.innerWidth < 1184) element.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
        if (!cancelled) setStatus("ready");
      });
      map.on("error", (event) => {
        if (process.env.NODE_ENV !== "production") console.warn("[map]", event.error?.message);
      });

      const observer = new ResizeObserver(entries => {
        if (entries.some(entry => entry.target === element)) {
          map.resize();
          map.setPadding(viewPadding(Boolean(live.current.selectedId)));
        }
        refreshView();
      });
      observer.observe(element);
      element.parentElement?.querySelectorAll(".pl-top, .pl-time, .maplibregl-ctrl-attrib").forEach(panel => observer.observe(panel));
      dispose = () => {
        observer.disconnect();
        map.remove();
        mapRef.current = null;
      };

      const loaded = await pointsLoaded.catch(() => null);
      if (cancelled || !loaded) return;
      const linked = params.at ? undefined : loaded.find((point) => point.id === params.sel);
      if (linked) map.jumpTo(buildingView(linked));
      const loadedFilters = live.current.filters;
      if (!params.at && !params.sel && filtersActive(loadedFilters)) {
        fitPoints(map, loaded.filter((point) => pointMatchesFilters(point, loadedFilters)), 0);
      }
    };
    start().catch(() => { if (!cancelled) setStatus("error"); });

    return () => {
      cancelled = true;
      dispose();
    };
  }, [initialCamera, pick, pickPlace, refreshView, syncUrl]);

  // Colors, heights and dots follow the loaded catalog and the filter.
  useEffect(() => {
    rasterRef.current?.refresh();
    const map = mapRef.current;
    if (!map || status !== "ready" || !points.length) return;
    for (const [name, value] of Object.entries(buildingPaint(shown))) {
      map.setPaintProperty(BUILDINGS_LAYER, name as "fill-extrusion-color", value);
    }
    for (const [name, value] of Object.entries(bridgePaint())) {
      map.setPaintProperty(BRIDGES_LAYER, name as "fill-extrusion-color", value);
    }
    map.getSource<GeoJSONSource>(DOTS_SOURCE)?.setData(dotCollection(shown));
    map.setPaintProperty(DOTS_LAYER, "circle-radius", dotRadius(shown.length));
    refreshView();
  }, [points.length, refreshView, shown, status]);

  useEffect(() => {
    rasterRef.current?.refresh();
    if (status === "ready") {
      mapRef.current?.setGlobalStateProperty("picked", selectedId ?? "");
      mapRef.current?.setGlobalStateProperty("place", place?.id ?? "");
    }
  }, [place, selectedId, status]);

  // The map repaints at its own pace, always ending on the year shown.
  const repaint = useRef({ timer: 0, at: 0 });
  useEffect(() => {
    const state = repaint.current;
    if (state.timer || status !== "ready") return;
    state.timer = window.setTimeout(() => {
      state.timer = 0;
      state.at = performance.now();
      mapRef.current?.setGlobalStateProperty("year", live.current.year);
    }, Math.max(0, state.at + MAP_YEAR_MS - performance.now()));
  }, [status, year]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setYear((value) => Math.min(TIME_END, value + 1));
    }, PLAY_TICK_MS);
    return () => window.clearInterval(timer);
  }, [playing]);

  const running = playing && year < TIME_END;
  useEffect(() => {
    if (!running) syncUrl();
  }, [running, syncUrl, year]);

  const togglePlay = () => {
    if (running) return setPlaying(false);
    if (selectedId || place) close();
    if (year >= TIME_END) setYear(TIME_START);
    setPlaying(true);
  };

  useEffect(() => {
    if (!selectedId) return;
    const request = new AbortController();
    fetch(`/data/selection?id=${encodeURIComponent(selectedId)}`, { signal: request.signal })
      .then((response) => {
        if (!response.ok) throw new Error("selection");
        return response.json() as Promise<AtlasSelectionDetail>;
      })
      .then((json) => { setDetail(json); setFailedId(null); })
      .catch(() => { if (!request.signal.aborted) setFailedId(selectedId); });
    return () => request.abort();
  }, [attempt, selectedId]);

  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname !== "/") return;
      const params = readAtlasHomeParams(window.location.search);
      const nextYear = params.year ?? TIME_END;
      live.current = { ...live.current, filters: params.filters, year: nextYear, selectedId: params.sel };
      setPlaying(false);
      setSelectedId(params.sel);
      setFilters(params.filters);
      setFilterName(filterNames.current.get(JSON.stringify(params.filters)) ?? null);
      setYear(nextYear);
      setBack(window.location.pathname + window.location.search);
      const camera = parseAtlasCamera(params.at);
      if (!camera) return;
      rasterRef.current?.jump(camera);
      mapRef.current?.jumpTo({
        center: [camera.lng, camera.lat], zoom: camera.zoom, pitch: camera.pitch, bearing: camera.bearing,
        padding: viewPadding(Boolean(params.sel)),
      });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && (live.current.selectedId || live.current.place)) close();
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [close]);

  const present = useMemo(() => inView.filter((point) => wasThere(point, year)), [inView, year]);
  const picks = useMemo(
    () => present.filter((point) => point.photoUrl).sort((a, b) => b.fame - a.fame || b.roofFt - a.roofFt).slice(0, PICKS),
    [present],
  );

  const callouts = useMemo(() => {
    if (!layout || selected || moving || status !== "ready") return [];
    const historical = year < TIME_END;
    const ranked = historical ? layout.roofs.filter(({ point }) =>
      wasThere(point, year) && (mapYear(point) ?? 0) > year - NEW_FOR_YEARS) : layout.roofs;
    return placeCallouts(ranked, layout.space, hover && wasThere(hover.point, year) ? hover : null, historical);
  }, [layout, selected, moving, status, hover, year]);

  const next = useMemo(
    // Visited stops only change together with the selection.
    // eslint-disable-next-line react-hooks/refs
    () => (selected ? nextStop(selected, points, visitedRef.current) : null),
    [points, selected],
  );

  const countInTime = useMemo(() => shown.filter((point) => wasThere(point, year)).length, [shown, year]);
  const count = points.length ? countInTime : totalCount;
  const countLabel = `${count.toLocaleString("en-US")} ${count === 1 ? "building" : "buildings"}${year < TIME_END ? " so far" : filtered ? "" : " to explore"}`;

  return (
    <div className={`pl-map${selected || place ? " has-card" : ""}`}>
      <div className="pl-canvas" ref={container} role="region" aria-label="3D map of New York City buildings, colored by age" />

      {callouts.map(({ point, x, y, tail, maxWidth, preview }, index) => {
        const style = { left: x, top: y - 12, maxWidth, "--tail": `${tail}px` } as React.CSSProperties;
        const content = <><strong>{point.name}</strong><span>{spotlightLine(point, year)}</span></>;
        return preview ? (
          <div key={point.id} className="pl-callout pl-preview" style={style} aria-hidden="true">{content}</div>
        ) : (
          <button key={point.id} type="button" className="pl-callout" onClick={() => pick(point.id)}
            style={{ ...style, animationDelay: running ? "0ms" : `${index * 75}ms` }}>
            {content}
          </button>
        );
      })}

      <div className="pl-top">
        <div className="pl-brand"><Wordmark /></div>
        <div className="pl-search-row">
          <button type="button" className="pl-search" onClick={openSearch}>
            <Search size={20} strokeWidth={2.8} aria-hidden="true" /><span>Find a building</span>
          </button>
          <button type="button" className="pl-dice" onClick={surprise} disabled={!points.length}>
            <Dices size={22} strokeWidth={2.4} aria-hidden="true" /><span>Surprise me</span>
          </button>
        </div>
        <Link className="pl-skyline-link" href="/skyline-view"><Telescope size={20} strokeWidth={2.5} aria-hidden="true" /> Skyline View <span>Identify the city from the ground</span></Link>
        <MainTabs className="pl-panel-tabs" />
        <Link className="pl-btn pl-views-link" href="/views">Best viewing spots</Link>
        {filtered && (
          <div className="pl-filter">
            <span><strong>{filterName ?? "Your pick"}</strong> {points.length > 0 && `${shown.length.toLocaleString("en-US")} on the map`}</span>
            <button type="button" onClick={() => showFilter(EMPTY_ATLAS_FILTERS, null)} aria-label="Show all buildings again"><X size={20} strokeWidth={2.8} /></button>
          </div>
        )}
        {!selected && (
          <section className="pl-picks" aria-labelledby="pl-picks-title">
            <h2 id="pl-picks-title">Worth a look here</h2>
            {picks.length > 0 ? (
              <ul>
                {picks.map((point) => (
                  <li key={point.id}>
                    <button type="button" className="pl-pick" onClick={() => pick(point.id)}>
                      <Image src={point.photoUrl!} alt="" width={320} height={320} unoptimized loading="eager" />
                      <span><strong>{point.name}</strong><small>{spotlightLine(point, TIME_END)}</small></span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p>{points.length ? "Move the map to find some." : "Loading the city…"}</p>}
          </section>
        )}
      </div>

      {place && !selected && <PlaceCard place={place} onClose={close} />}

      {selected && (
        <BuildingCard
          point={selected}
          detail={detail?.id === selected.id ? detail : null}
          failed={failedId === selected.id}
          next={next}
          back={back}
          onNext={pick}
          onClose={close}
          onRetry={() => { setFailedId(null); setAttempt((value) => value + 1); }}
        />
      )}

      {status !== "flat" && status !== "error" && (
        <TimeBar
          year={year}
          playing={running}
          countLabel={countLabel}
          onYear={(value) => { setPlaying(false); setYear(value); }}
          onPlay={togglePlay}
        />
      )}
      {status === "ready" && (
        <div className="pl-zoom">
          <button type="button" className="pl-round" onClick={() => mapRef.current?.zoomIn()} aria-label="Zoom in"><Plus size={24} strokeWidth={2.8} /></button>
          <button type="button" className="pl-round" onClick={() => mapRef.current?.zoomOut()} aria-label="Zoom out"><Minus size={24} strokeWidth={2.8} /></button>
        </div>
      )}
      {status === "loading" && <p className="pl-status" role="status">Building the city…</p>}
      {status === "error" && (
        <p className="pl-status" role="alert">The map didn&apos;t load. <button type="button" className="pl-textbtn" onClick={() => window.location.reload()}>Try again</button> or <Link href="/styles">browse instead</Link>.</p>
      )}
    </div>
  );
}

function spotlightLine(point: AtlasPoint, year: number) {
  const built = finishedYear(point.year);
  const circa = point.year?.startsWith("c.") ? "c. " : "";
  if (year < TIME_END && built !== null) {
    return year - built <= 1 ? `Brand new! Finished ${circa}${built}` : `Finished ${circa}${built}`;
  }
  return [built !== null && `${circa}${built}`, point.roofFt > 0 && `${Math.round(point.roofFt).toLocaleString("en-US")} ft`]
    .filter(Boolean).join(", ") || point.borough || "";
}

function fitPoints(map: MapLibreMap | null, points: AtlasPoint[], duration: number) {
  if (!map || !points.length) return;
  // A few far-off matches would shrink everything else to specks, so frame the middle 80%.
  const range = (values: number[]) => {
    const sorted = values.sort((a, b) => a - b);
    const trim = sorted.length >= 10 ? Math.floor(sorted.length / 10) : 0;
    return [sorted[trim], sorted[sorted.length - 1 - trim]];
  };
  const [west, east] = range(points.map((point) => point.lng));
  const [south, north] = range(points.map((point) => point.lat));
  map.fitBounds(
    [[west, south], [east, north]],
    { padding: 40, maxZoom: 16, pitch: 40, bearing: 0, duration, essential: false },
  );
}
