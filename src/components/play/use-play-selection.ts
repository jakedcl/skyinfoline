"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";
import type { AtlasPoint } from "@/lib/atlas";
import type { Roof } from "@/lib/play-callouts";
import type { RasterMap } from "@/lib/atlas-raster";
import type { AtlasSelectionDetail } from "@/lib/atlas-selection-detail";
import type { Map as MapLibreMap } from "maplibre-gl";
import { mapYear } from "@/lib/play-map";
import { TIME_END } from "@/lib/play-time";
import { buildingView, isPhone, viewPadding } from "./play-map-geometry";

export function wasThere(point: AtlasPoint, year: number) {
  if (year >= TIME_END) return true;
  const built = mapYear(point);
  return built !== null && built <= year;
}

type SelectionOptions = {
  live: RefObject<{ byId: Map<string, AtlasPoint>; year: number; selectedId: string | null }>;
  mapRef: RefObject<MapLibreMap | null>;
  rasterRef: RefObject<RasterMap | null>;
  visitedRef: RefObject<Set<string>>;
  setPlaying: (playing: boolean) => void;
  setHover: (hover: Roof | null) => void;
  setYear: (year: number) => void;
  setSelectedId: (id: string | null) => void;
  syncUrl: (push?: boolean) => void;
};

export function usePlaySelectionActions({
  live, mapRef, rasterRef, visitedRef, setPlaying, setHover, setYear, setSelectedId, syncUrl,
}: SelectionOptions) {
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
  }, [mapRef, rasterRef]);

  const pick = useCallback((id: string, options?: { stay?: boolean; still?: boolean }) => {
    const point = live.current.byId.get(id);
    if (!point) return;
    visitedRef.current.add(id);
    setPlaying(false);
    setHover(null);
    if (!wasThere(point, live.current.year)) {
      setYear(TIME_END);
    }
    setSelectedId(id);
    syncUrl(true);
    // `still` is for someone already looking from the street, on any screen.
    if (!options?.still && (!options?.stay || isPhone())) flyTo(point);
  }, [flyTo, syncUrl, live, visitedRef, setPlaying, setHover, setYear, setSelectedId]);

  const close = useCallback(() => {
    setSelectedId(null);
    syncUrl(true);
    mapRef.current?.easeTo({ padding: viewPadding(false), duration: 350, essential: false });
  }, [syncUrl, mapRef, setSelectedId]);

  return { pick, close };
}

export function usePlaySelectionDetail(selectedId: string | null) {
  const [detail, setDetail] = useState<AtlasSelectionDetail | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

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

  const retry = () => { setFailedId(null); setAttempt((value) => value + 1); };
  return { detail, failedId, retry };
}
