"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { parseAtlasCamera } from "@/lib/atlas-camera";
import type { AtlasFilters } from "@/lib/atlas-filters";
import type { RasterMap } from "@/lib/atlas-raster";
import type { Map as MapLibreMap } from "maplibre-gl";
import { atlasHomePath, readAtlasHomeParams, type StreetStand } from "@/lib/atlas-selection-url";
import type { Look } from "@/lib/sightlines";
import { TIME_END } from "@/lib/play-time";
import { viewPadding } from "./play-map-geometry";

type UrlState = { filters: AtlasFilters; year: number; selectedId: string | null; place?: unknown; light: Look | null };

export function usePlayMapUrl(live: RefObject<UrlState>, standingRef: RefObject<StreetStand | null>) {
  /** Left out of the address until the map has moved. */
  const cameraRef = useRef<string | undefined>(undefined);
  const [back, setBack] = useState("/");
  const syncUrl = useCallback((push = false) => {
    if (window.location.pathname !== "/") return;
    const { filters: nextFilters, year: nextYear, selectedId: sel, light } = live.current;
    const path = atlasHomePath({
      at: cameraRef.current, sel, filters: nextFilters, year: nextYear < TIME_END ? nextYear : null, stand: standingRef.current, light,
    });
    setBack(path);
    if (path === window.location.pathname + window.location.search) return;
    if (push) window.history.pushState(null, "", path);
    else window.history.replaceState(null, "", path);
  }, [live, standingRef]);

  return { cameraRef, back, syncUrl, setBack };
}

type HistoryOptions<T extends UrlState> = {
  live: RefObject<T>;
  rasterRef: RefObject<RasterMap | null>;
  mapRef: RefObject<MapLibreMap | null>;
  filterNames: RefObject<Map<string, string | null>>;
  setPlaying: (playing: boolean) => void;
  setSelectedId: (id: string | null) => void;
  setFilters: (filters: AtlasFilters) => void;
  setFilterName: (label: string | null) => void;
  setYear: (year: number) => void;
  setBack: (back: string) => void;
  setLight: (light: Look | null) => void;
  /** Puts the little person where the address says, or takes them off the map. */
  restore: (stand: StreetStand | null) => void;
  /** Steps back out of the street, the light or the card, whichever came last. */
  escape: () => void;
};

export function usePlayMapHistory<T extends UrlState>({
  live, rasterRef, mapRef, filterNames, setPlaying, setSelectedId, setFilters, setFilterName, setYear, setBack, setLight, restore, escape,
}: HistoryOptions<T>) {
  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname !== "/") return;
      const params = readAtlasHomeParams(window.location.search);
      const nextYear = params.year ?? TIME_END;
      live.current = { ...live.current, filters: params.filters, year: nextYear, selectedId: params.sel, light: params.light };
      setPlaying(false);
      setSelectedId(params.sel);
      setFilters(params.filters);
      setFilterName(filterNames.current.get(JSON.stringify(params.filters)) ?? null);
      setYear(nextYear);
      setLight(params.light);
      setBack(window.location.pathname + window.location.search);
      restore(params.stand);
      const camera = parseAtlasCamera(params.at);
      if (!camera) return;
      rasterRef.current?.jump(camera);
      mapRef.current?.jumpTo({
        center: [camera.lng, camera.lat], zoom: camera.zoom, pitch: camera.pitch, bearing: camera.bearing,
        padding: viewPadding(Boolean(params.sel)),
      });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) escape();
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [escape, live, rasterRef, mapRef, filterNames, setPlaying, setSelectedId, setFilters, setFilterName, setYear, setBack, setLight, restore]);

}
