"use client";

import Image from "next/image";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Dices, Minus, Plus, Search, X, Map as MapIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAtlasSearch } from "@/components/atlas-search-provider";
import { buildingView, fitPoints, isPhone, meters, roofPosition, viewPadding } from "./play-map-geometry";
import { BuildingCard, type NextStop } from "@/components/play/building-card";
import { PlaceCard } from "@/components/play/place-card";
import { catalogIdExpression, mapFeatureId } from "@/lib/tower-shapes";
import { bridgePlace, complexPlace, mapClickTarget, type MapPlace } from "@/lib/map-places";
import { TimeBar } from "@/components/play/time-bar";
import { MainTabs, Wordmark } from "@/components/site-header";
import { placeCallouts, type Roof, type MapSpace } from "@/lib/play-callouts";
import type { AtlasPoint } from "@/lib/atlas";
import { parseAtlasCamera, serializeAtlasCamera, type AtlasCamera } from "@/lib/atlas-camera";
import { loadAtlasPointsPayload } from "@/lib/atlas-client-data";
import { webglUnavailable } from "@/lib/atlas-device";
import { EMPTY_ATLAS_FILTERS, filtersActive, pointMatchesFilters, type AtlasFilters } from "@/lib/atlas-filters";
import { loadBasemapStyle, loadMapLibre } from "@/lib/atlas-home-warmup";
import { startPlayFlatMap } from "./play-flat-map";
import type { RasterMap } from "@/lib/atlas-raster";
import { usePlaySelectionDetail, usePlaySelectionActions, wasThere } from "./use-play-selection";
import { usePlayMapHistory, usePlayMapUrl } from "./use-play-map-url";
import { StreetGuyButton, useStreetGuy } from "./street-guy";
import { useStreet } from "./use-street";
import { readAtlasHomeParams, type StreetStand } from "@/lib/atlas-selection-url";
import type { LngLat, Look } from "@/lib/sightlines";
import { ensurePmtilesProtocol, NYC_BUILDINGS_SOURCE, NYC_BUILDINGS_SOURCE_LAYER } from "@/lib/nyc-buildings-tiles";
import {
  SELECTED, BUILDINGS_LAYER, BRIDGES_LAYER, bridgePaint, buildingPaint, dotCollection, DOTS_SOURCE, loneDotsFilter, LONE_DOTS_LAYER, mapYear, playMapStyle, showToys, toyCity, TOY_LAYERS, TOYS_SOURCE,
} from "@/lib/play-map";
import { REAL_ZOOM, standingToys, toyHeight, TOY_SHAPES_URL, TOY_ZOOMS, toyStep, type Toy, type ToyShapes } from "@/lib/toy-city";
import { finishedYear, TIME_END, TIME_START } from "@/lib/play-time";
import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent } from "maplibre-gl";
import "./street.css";

// Neither loads until someone asks to stand on a street or light up a building.
const StreetPanel = dynamic(() => import("./street-panel"), { ssr: false, loading: () => <p className="pl-street-wait">Going down to the street…</p> });
const LightLayer = dynamic(() => import("./light-layer"), { ssr: false });

type Props = {
  initialCamera: AtlasCamera;
  initialSel: string | null;
  initialFilters: AtlasFilters;
  initialYear: number | null;
  initialLight: Look | null;
  filterLabel: string | null;
  totalCount: number;
};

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

export function PlayMap({ initialCamera: camera0, initialSel, initialFilters, initialYear, initialLight, filterLabel, totalCount }: Props) {
  const { openSearch, setMapTarget } = useAtlasSearch();
  // A new object on every server render; only the first one may start a map.
  const [initialCamera] = useState(camera0);
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const rasterRef = useRef<RasterMap | null>(null);
  const hoveredRef = useRef<{ source: string; key: string; id: string } | null>(null);
  /** Who stands in the zoomed-out toy city, and their shapes. */
  const toysRef = useRef<{ toys: Toy[]; shapes: ToyShapes }>({ toys: [], shapes: {} });
  const visitedRef = useRef(new Set<string>(initialSel ? [initialSel] : []));
  /** Names for the filters seen this visit, so Back can label them again. */
  const filterNames = useRef(new Map([[JSON.stringify(initialFilters), filterLabel]]));
  const loneRef = useRef({ checked: new Set<string>(), without: new Set<string>() });

  const [points, setPoints] = useState<AtlasPoint[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "flat" | "error">("loading");
  const [selectedId, setSelectedId] = useState(initialSel);
  const [place, setPlace] = useState<MapPlace | null>(null);
  const [filters, setFilters] = useState(initialFilters);
  const [filterName, setFilterName] = useState(filterLabel);
  const [year, setYear] = useState(initialYear ?? TIME_END);
  const [playing, setPlaying] = useState(false);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  /** The kind of view the chosen building is lit up for, or null by day. */
  const [light, setLight] = useState(initialLight);
  const [seen, setSeen] = useState<number | null>(null);
  const [bigStreet, setBigStreet] = useState(false);
  /** On a phone the card makes way for the street and the light, until someone asks for it. */
  const [about, setAbout] = useState(false);
  const [hover, setHover] = useState<Roof | null>(null);
  const [moving, setMoving] = useState(false);
  const [inView, setInView] = useState<AtlasPoint[]>([]);
  const [layout, setLayout] = useState<{ roofs: Roof[]; space: MapSpace; zoom: number; toys: Toy[] } | null>(null);
  /** The real shapes for the toy city, fetched the first time someone zooms out that far. */
  const [shapes, setShapes] = useState<ToyShapes | null>(null);
  const [far, setFar] = useState(false);

  const byId = useMemo(() => new Map(points.map((point) => [point.id, point])), [points]);
  const filtered = filtersActive(filters);
  const shown = useMemo(
    () => (filtered ? points.filter((point) => pointMatchesFilters(point, filters)) : points),
    [filtered, filters, points],
  );
  const selected = selectedId ? byId.get(selectedId) ?? null : null;

  // Event handlers registered once on the map read the latest values from here.
  const live = useRef({ points, shown, byId, filters, year, selectedId, place, light });
  useEffect(() => {
    live.current = { points, shown, byId, filters, year, selectedId, place, light };
  });

  const standingRef = useRef<StreetStand | null>(null);
  const aimRef = useRef<LngLat | null>(null);
  /** While a building is lit, takes a tap that lands somewhere to stand. */
  const lightTapRef = useRef<((at: LngLat) => boolean) | null>(null);
  const { cameraRef, back, syncUrl, setBack } = usePlayMapUrl(live, standingRef);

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
    const time = root?.querySelector(".pl-street")?.getBoundingClientRect() ?? root?.querySelector(".pl-time")?.getBoundingClientRect();
    const credits = root?.querySelector(".maplibregl-ctrl-attrib")?.getBoundingClientRect();
    const phone = isPhone();
    const space = {
      phone,
      left: phone ? 12 : (panel?.right ?? 396) + 20,
      right: clientWidth - (phone ? 12 : 90),
      top: phone ? (panel?.bottom ?? 80) + 16 : 16,
      bottom: Math.min(time?.height ? time.top : clientHeight, credits?.height ? credits.top : clientHeight) - 18,
    };
    const { toys, shapes } = toysRef.current;
    const roofs = visible.map(point => ({ point, ...roofPosition(map, point, toyHeight(point, shapes)) }));
    roofs.sort((a, b) => b.point.fame - a.point.fame + (b.point.roofFt - a.point.roofFt) / 100);
    setLayout({ roofs, space, zoom: map.getZoom(), toys });
  }, []);

  const selectLive = useCallback((id: string | null) => {
    live.current.selectedId = id;
    live.current.place = null;
    setSelectedId(id);
  }, []);
  const setLiveYear = useCallback((value: number) => {
    live.current.year = value;
    setYear(value);
  }, []);
  const shine = useCallback((look: Look | null) => {
    live.current.light = look;
    setLight(look);
  }, []);
  // Picking a building or closing the card also clears any open bridge or complex.
  const selectAndClearPlace = useCallback((id: string | null) => {
    selectLive(id);
    if (!id) shine(null);
    setAbout(false);
    live.current.place = null;
    setPlace(null);
  }, [selectLive, shine]);
  const { pick, close } = usePlaySelectionActions({
    live, mapRef, rasterRef, visitedRef, setPlaying, setHover, setYear: setLiveYear, setSelectedId: selectAndClearPlace, syncUrl,
  });

  const { stand, notice, busy, setNotice, dropAt, standHere, walk, leave, restore, turned, faced } = useStreet({ map, live, standingRef, aimRef, syncUrl });
  const turnGuy = useStreetGuy(map, stand, dropAt);
  const turn = useCallback((bearing: number, fov: number) => { turnGuy.current(bearing, fov); turned(bearing); }, [turnGuy, turned]);
  const leaveStreet = useCallback(() => { setBigStreet(false); leave(); }, [leave]);
  const toggleLight = useCallback(() => {
    // The sightlines are worked out for the city as it stands today.
    setPlaying(false);
    setLiveYear(TIME_END);
    setAbout(false);
    shine(live.current.light ? null : "whole");
    syncUrl(true);
  }, [setLiveYear, shine, syncUrl]);

  const pickPlace = useCallback((next: MapPlace) => {
    setPlaying(false);
    setHover(null);
    if (next.year !== null && live.current.year < next.year) {
      live.current.year = TIME_END;
      setYear(TIME_END);
    }
    live.current.selectedId = null;
    live.current.place = next;
    if (next.kind === "complex") shine(null);
    setAbout(false);
    setSelectedId(null);
    setPlace(next);
    if (!standingRef.current) mapRef.current?.setPadding(viewPadding(true));
  }, [shine]);
  /** A building or bridge tapped in the street view. */
  const meet = useCallback((id: string) => {
    const [kind, key] = id.split(":");
    const next = kind === "bridge" ? bridgePlace(key) : kind === "complex" ? complexPlace(key) : null;
    if (next) pickPlace(next);
    else pick(id, { still: true });
  }, [pick, pickPlace]);
  const closeCard = () => { if (isPhone() && (stand || light)) setAbout(false); else close(); };
  const escape = useCallback(() => {
    if (standingRef.current) leaveStreet();
    else if (live.current.light) { shine(null); syncUrl(true); }
    else if (live.current.selectedId || live.current.place) close();
  }, [close, leaveStreet, shine, syncUrl]);

  const showFilter = useCallback((next: AtlasFilters, name: string | null) => {
    live.current.filters = next;
    live.current.selectedId = null;
    live.current.place = null;
    shine(null);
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
  }, [shine, syncUrl]);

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
      await startPlayFlatMap({
        element, camera, pointsLoaded, cancelled: () => cancelled, live, pick, setInView, cameraRef, syncUrl,
        onReady(raster) {
          rasterRef.current = raster;
          dispose = () => { raster.remove(); rasterRef.current = null; };
          setStatus("flat");
        },
      });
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
      const setHovered = (next: { source: string; key: string; id: string } | null) => {
        const previous = hoveredRef.current;
        if (previous?.key === next?.key && previous?.id === next?.id) return;
        const target = ({ source, key }: { source: string; key: string }) =>
          source === NYC_BUILDINGS_SOURCE ? { source, sourceLayer: NYC_BUILDINGS_SOURCE_LAYER, id: key } : { source, id: key };
        if (previous) map.removeFeatureState(target(previous), "hoveredId");
        if (next) map.setFeatureState(target(next), { hoveredId: next.id });
        hoveredRef.current = next;
      };
      const catalogIdAt = (event: MapLayerMouseEvent) => {
        const feature = event.features?.[0];
        const id = mapFeatureId(feature?.properties ?? {});
        return typeof id === "string" && live.current.byId.has(id)
          ? { id, key: feature?.source === TOYS_SOURCE ? id : feature?.properties?.bid as string | undefined, source: feature?.source ?? "" } : null;
      };
      let step: number | null = null;
      /** The toys of other zooms are on the map too, see-through. */
      const inUse = (layer: string) => !TOY_LAYERS.includes(layer) || layer === (step === null ? null : TOY_LAYERS[step]);
      const layers = [BUILDINGS_LAYER, BRIDGES_LAYER, ...TOY_LAYERS, LONE_DOTS_LAYER];
      map.on("click", (event) => {
        if (!map.getLayer(BUILDINGS_LAYER) || lightTapRef.current?.(event.lngLat)) return;
        const [feature] = map.queryRenderedFeatures(event.point, { layers: layers.filter(inUse) });
        if (!feature) {
          // An empty bit of street: that's where to stand next.
          if (standingRef.current || live.current.light) dropAt(event.lngLat);
          return;
        }
        if (feature?.layer.id === BRIDGES_LAYER) {
          const next = bridgePlace(String(feature.properties?.key ?? ""));
          if (next) pickPlace(next);
          return;
        }
        const hit = catalogIdAt(Object.assign(event, { features: [feature] }));
        if (hit) {
          pick(hit.id, { stay: map.getZoom() >= 15, still: Boolean(standingRef.current) });
          return;
        }
        const target = mapClickTarget(feature?.properties ?? {}, live.current.byId);
        if (target?.type === "place") pickPlace(target.place);
      });
      if (canHover) {
        map.on("mousemove", layers, (event) => {
          if (map.isMoving()) return;
          const feature = event.features?.find(({ layer }) => inUse(layer.id));
          event.features = feature && [feature];
          const hit = feature?.layer.id === BRIDGES_LAYER ? null : catalogIdAt(event);
          const placeHit = feature?.layer.id === BRIDGES_LAYER
            ? bridgePlace(String(feature.properties?.key ?? ""))
            : mapClickTarget(feature?.properties ?? {}, live.current.byId);
          map.getCanvas().style.cursor = hit || placeHit ? "pointer" : "";
          const point = hit && live.current.byId.get(hit.id);
          if (point && wasThere(point, live.current.year)) {
            const roof = roofPosition(map, point, toyHeight(point, toysRef.current.shapes));
            setHover(previous => previous?.point === point ? previous : { point, ...roof });
          } else setHover(null);
          setHovered(hit?.key ? { source: hit.source, key: hit.key, id: hit.id } : null);
        });
        map.on("mouseleave", layers, () => {
          map.getCanvas().style.cursor = "";
          setHover(null);
          setHovered(null);
        });
      }
      map.on("movestart", () => { setMoving(true); setHover(null); setHovered(null); });
      const restock = () => {
        const zoom = map.getZoom();
        if (zoom < REAL_ZOOM + 1) setFar(true);
        // The toys wait for the real city to load before they leave.
        const next = toyStep(zoom) ?? (step !== null && zoom < REAL_ZOOM + 0.5 && !map.isSourceLoaded(NYC_BUILDINGS_SOURCE) ? TOY_ZOOMS.length - 1 : null);
        if (next === step) return;
        step = next;
        showToys(map, step);
      };
      map.on("load", restock);
      map.on("zoom", restock);
      map.on("idle", restock);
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
        if (cancelled) return;
        setStatus("ready");
        setMap(map);
        if (params.stand) restore(params.stand);
      });
      map.on("error", (event) => {
        if (process.env.NODE_ENV !== "production") console.warn("[map]", event.error?.message);
      });

      const observer = new ResizeObserver(entries => {
        if (entries.some(entry => entry.target === element)) {
          map.resize();
          map.setPadding(viewPadding(Boolean(live.current.selectedId || live.current.place)));
        }
        refreshView();
      });
      observer.observe(element);
      element.parentElement?.querySelectorAll(".pl-top, .pl-time, .maplibregl-ctrl-attrib").forEach(panel => observer.observe(panel));
      dispose = () => {
        observer.disconnect();
        setMap(null);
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
  }, [cameraRef, dropAt, initialCamera, pick, pickPlace, refreshView, restore, syncUrl]);

  const lit = !light ? null : selected ? (selected.status === "standing" ? { id: selected.id, name: selected.name, point: selected } : null)
    : place?.kind === "bridge" ? { id: place.id, name: place.name, point: null } : null;
  const night = Boolean(map && lit);
  useEffect(() => {
    // It was left scrolled down to the button that put it away.
    if (about) container.current?.parentElement?.querySelector(".pl-card")?.scrollTo(0, 0);
  }, [about]);
  const wasNight = useRef(false);
  useEffect(() => {
    const before = wasNight.current;
    wasNight.current = night;
    if (before && !night && !standingRef.current) mapRef.current?.easeTo({ padding: viewPadding(Boolean(live.current.selectedId || live.current.place)), duration: 350, essential: false });
  }, [night]);
  const crowded = night || Boolean(stand);
  useEffect(() => {
    // The credits stay one tap away where they would cover the street or the light.
    if (crowded) container.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
  }, [crowded]);
  // Colors, heights and dots follow the loaded catalog and the filter.
  useEffect(() => {
    rasterRef.current?.refresh();
    const map = mapRef.current;
    if (!map || status !== "ready" || !points.length) return;
    // The light brings its own colors, and gives them back when it goes out.
    if (!night) for (const [name, value] of Object.entries(buildingPaint(shown))) {
      map.setPaintProperty(BUILDINGS_LAYER, name as "fill-extrusion-color", value);
    }
    if (!night) for (const [name, value] of Object.entries(bridgePaint())) {
      map.setPaintProperty(BRIDGES_LAYER, name as "fill-extrusion-color", value);
    }
    map.getSource<GeoJSONSource>(DOTS_SOURCE)?.setData(dotCollection(shown));
    refreshView();
  }, [night, points.length, refreshView, shown, status]);

  useEffect(() => {
    if (!far) return;
    let stopped = false;
    // Without the shapes, plain blocks stand in for them.
    fetch(TOY_SHAPES_URL).then((response) => response.ok ? response.json() : {}).catch(() => ({}))
      .then((loaded: ToyShapes) => { if (!stopped) setShapes(loaded); });
    return () => { stopped = true; };
  }, [far]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status !== "ready" || !points.length || !shapes) return;
    const { toys, data } = toyCity(shown, shapes);
    toysRef.current = { toys, shapes };
    map.getSource<GeoJSONSource>(TOYS_SOURCE)?.setData(data);
    refreshView();
  }, [points.length, refreshView, shapes, shown, status]);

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

  const { detail, failedId, retry } = usePlaySelectionDetail(selectedId);

  usePlayMapHistory({
    live, rasterRef, mapRef, filterNames, setPlaying, setSelectedId, setFilters, setFilterName, setYear, setBack, setLight, restore, escape,
  });

  const present = useMemo(() => inView.filter((point) => wasThere(point, year)), [inView, year]);
  const picks = useMemo(
    () => present.filter((point) => point.photoUrl).sort((a, b) => b.fame - a.fame || b.roofFt - a.roofFt).slice(0, PICKS),
    [present],
  );

  const callouts = useMemo(() => {
    if (!layout || selected || night || moving || status !== "ready") return [];
    const historical = year < TIME_END;
    const standing = standingToys(layout.toys, layout.zoom, year);
    const roofs = standing ? layout.roofs.filter(({ point }) => standing.has(point.id)) : layout.roofs;
    const ranked = historical ? roofs.filter(({ point }) =>
      wasThere(point, year) && (mapYear(point) ?? 0) > year - NEW_FOR_YEARS) : roofs;
    return placeCallouts(ranked, layout.space, hover && wasThere(hover.point, year) ? hover : null, historical);
  }, [layout, selected, night, moving, status, hover, year]);

  const next = useMemo(
    // Visited stops only change together with the selection.
    // eslint-disable-next-line react-hooks/refs
    () => (selected ? nextStop(selected, points, visitedRef.current) : null),
    [points, selected],
  );

  const countInTime = useMemo(() => shown.filter((point) => wasThere(point, year)).length, [shown, year]);
  const count = points.length ? countInTime : totalCount;
  const countLabel = `${count.toLocaleString("en-US")} ${count === 1 ? "building" : "buildings"}${year < TIME_END ? " so far" : filtered ? "" : " to explore"}`;

  // This is already the map, so its tab is the little person instead. Out on the street, it leads back.
  const flyTab = status === "flat" || status === "error" ? undefined : stand ? (
    <button type="button" onClick={leaveStreet}><MapIcon size={22} strokeWidth={2.4} aria-hidden="true" />Map</button>
  ) : (
    <StreetGuyButton
      busy={busy}
      disabled={!map}
      onDrop={(x, y) => { if (!map) return; const box = map.getContainer().getBoundingClientRect(); dropAt(map.unproject([x - box.left, y - box.top])); }}
      onTap={() => { if (map) dropAt(map.getCenter()); }}
    />
  );

  return (
    <div className={`pl-map${selected || place ? " has-card" : ""}${stand ? " is-street" : ""}${night ? " is-night" : ""}${about ? " is-about" : ""}`}>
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
        <MainTabs className="pl-panel-tabs" first={flyTab} />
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

      {place && !selected && <PlaceCard place={place} onClose={closeCard} light={place.kind === "bridge" && map ? { on: night, toggle: toggleLight } : undefined} />}

      {selected && (
        <BuildingCard
          point={selected}
          detail={detail?.id === selected.id ? detail : null}
          failed={failedId === selected.id}
          next={next}
          back={back}
          onNext={pick}
          onClose={closeCard}
          onRetry={retry}
          light={map ? { on: night, toggle: toggleLight } : undefined}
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
      {map && lit && light && (
        <LightLayer
          map={map} point={lit.point} id={lit.id} name={lit.name} look={light} stand={stand} aimRef={aimRef} tapRef={lightTapRef}
          onLook={(look) => { shine(look); syncUrl(); }} onStand={standHere} onSeen={setSeen} onAbout={() => setAbout(true)} onClose={toggleLight}
        />
      )}
      {stand && (
        <section className={`pl-street${bigStreet ? " is-big" : ""}`} aria-label="The view from the street">
          <StreetPanel
            stand={stand} selectedId={selectedId ?? place?.id ?? null} year={year} seen={seen} accent={night ? "#ffd23f" : SELECTED} notice={notice} busy={busy} big={bigStreet}
            onSelect={meet} onTurn={turn} onFace={faced} onWalk={walk} onBig={setBigStreet} onAbout={night ? undefined : () => setAbout(true)} onClose={leaveStreet}
          />
        </section>
      )}
      <MainTabs className="phone-tabs" first={flyTab} />
      {map && !stand && notice && <p className="pl-status" role="status">{notice} <button type="button" className="pl-textbtn" onClick={() => setNotice(null)}>OK</button></p>}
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
