"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";
import type { Stand } from "@/components/skyline-explorer";
import type { AtlasPoint } from "@/lib/atlas";
import type { StreetStand } from "@/lib/atlas-selection-url";
import type { LngLat } from "@/lib/sightlines";
import { bearingTo, bestBearing, horizonAround, metersFrom, wayAhead, wrap } from "@/lib/skyline-view";
import { findStanding } from "./use-study";
import { viewPadding } from "./play-map-geometry";

/** One stride, in meters. */
const STRIDE = 45;
/** How far from a street he can be dropped and still find it. */
const REACH = 110;

export type Spot = LngLat & { name: string; open?: number[] };
type Options = {
  map: MapLibreMap | null;
  live: RefObject<{ points: AtlasPoint[]; byId: Map<string, AtlasPoint>; selectedId: string | null; place: unknown }>;
  /** Where he stands and faces, for the address bar. */
  standingRef: RefObject<StreetStand | null>;
  /** The middle of a lit bridge, which has no point of its own in the catalog. */
  aimRef: RefObject<LngLat | null>;
  syncUrl: (push?: boolean) => void;
};

/** Where the little person stands on the home map, and how he gets there. */
export function useStreet({ map, live, standingRef, aimRef, syncUrl }: Options) {
  const [stand, setStand] = useState<Stand | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Goes up with every move, so a late answer can't undo a newer one. */
  const request = useRef(0);
  const walking = useRef(false);
  const openRef = useRef<number[] | undefined>(undefined);
  /** Opened from a link, which already says where the map looks. */
  const linked = useRef(false);

  useEffect(() => { openRef.current = stand?.open; }, [stand]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const target = useCallback((): LngLat | null => {
    const { selectedId, byId, place } = live.current;
    return selectedId ? byId.get(selectedId) ?? null : place ? aimRef.current : null;
  }, [aimRef, live]);

  const settle = useCallback((next: Stand, push: boolean) => {
    standingRef.current = { lng: next.lng, lat: next.lat, bearing: next.bearing };
    setStand(next);
    setNotice(null);
    syncUrl(push);
  }, [standingRef, syncUrl]);

  const standHere = useCallback((spot: Spot) => {
    request.current++;
    setBusy(false);
    const at = target();
    const bearing = at ? bearingTo(spot, at.lng, at.lat) : bestBearing(horizonAround(spot, live.current.points), null);
    settle({ ...spot, bearing, walked: false, free: !at }, !standingRef.current);
  }, [live, settle, standingRef, target]);

  const find = useCallback(async (at: LngLat, reach: number, found: (spot: Spot | null) => void) => {
    const mine = ++request.current;
    setBusy(true);
    setNotice(null);
    try {
      const spot = await findStanding(at, reach);
      if (mine === request.current) found(spot);
    } catch {
      if (mine === request.current) setNotice("That street didn’t load. Try again.");
    }
    if (mine === request.current) setBusy(false);
  }, []);

  /** Puts him on the street or path nearest to a point on the map. */
  const dropAt = useCallback((at: LngLat) => {
    void find(at, REACH, (spot) => {
      if (spot) { standHere(spot); return; }
      setNotice("There’s nowhere to stand there. Try a street or a park.");
      // Puts him back if he was dragged into the water.
      setStand((value) => value && { ...value, walked: true });
    });
  }, [find, standHere]);

  const walk = useCallback((direction: 1 | -1, bearing: number) => {
    const from = standingRef.current;
    if (!from || walking.current) return;
    walking.current = true;
    const step = (open: number[] | undefined) => {
      // He may have been moved or taken off the map meanwhile.
      if (standingRef.current?.lng !== from.lng || standingRef.current.lat !== from.lat) return;
      const way = open && wayAhead(open, direction > 0 ? bearing : wrap(bearing + 180), STRIDE);
      if (!way) { setNotice("Something’s in the way. Turn and try again."); return; }
      const angle = way.bearing * Math.PI / 180;
      const ahead = { lng: from.lng + Math.sin(angle) * way.meters / (111_320 * Math.cos(from.lat * Math.PI / 180)), lat: from.lat + Math.cos(angle) * way.meters / 111_320 };
      return find(ahead, 12, (spot) => {
        if (spot) settle({ ...spot, bearing: standingRef.current?.bearing ?? bearing, walked: true }, false);
        else setNotice("Something’s in the way. Turn and try again.");
      });
    };
    // A spot picked from the light doesn't come with the way around it.
    const known = openRef.current ? Promise.resolve(step(openRef.current)) : find(from, 20, (spot) => { openRef.current = spot?.open; }).then(() => step(openRef.current));
    void known.finally(() => { walking.current = false; });
  }, [find, settle, standingRef]);

  const leave = useCallback(() => {
    request.current++;
    standingRef.current = null;
    setBusy(false);
    setNotice(null);
    setStand(null);
    syncUrl(true);
  }, [standingRef, syncUrl]);

  /** Follows the address, on arrival and with Back and Forward. */
  const restore = useCallback((saved: StreetStand | null) => {
    request.current++;
    standingRef.current = saved;
    if (!saved) { setStand(null); return; }
    linked.current = true;
    void find(saved, 40, (spot) => {
      setStand({ ...saved, name: spot?.name ?? "This spot", open: spot?.open, walked: false });
    });
  }, [find, standingRef]);

  /** The map turns the same way he does, so his street runs up the screen instead of hiding behind buildings. */
  const faced = useCallback((bearing: number) => {
    const at = standingRef.current;
    if (map && at) map.easeTo({ center: [at.lng, at.lat], zoom: Math.max(map.getZoom(), 16), pitch: 45, bearing, duration: 900, essential: false });
  }, [map, standingRef]);

  const timer = useRef(0);
  const turned = useCallback((bearing: number) => {
    if (!standingRef.current) return;
    standingRef.current = { ...standingRef.current, bearing };
    // Not on every frame of a drag.
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => syncUrl(), 400);
  }, [standingRef, syncUrl]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // The map makes room for the street, and keeps him in the part left over.
  const before = useRef<Stand | null>(null);
  useEffect(() => {
    if (!map) return;
    const first = !before.current, was = before.current;
    before.current = stand;
    if (!stand && !was) return;
    const frame = requestAnimationFrame(() => {
      const padding = viewPadding(Boolean(live.current.selectedId || live.current.place));
      if (!stand || linked.current) {
        linked.current = false;
        map.easeTo({ padding, duration: 350, essential: false });
        return;
      }
      const { x, y } = map.project([stand.lng, stand.lat]), { clientWidth, clientHeight } = map.getContainer();
      const hidden = x < padding.left + 40 || x > clientWidth - padding.right - 40 || y < padding.top + 60 || y > clientHeight - padding.bottom - 30;
      const at = target(), away = at && metersFrom(stand, at.lng, at.lat);
      if (first && at && away && Math.hypot(away.east, away.north) < 4000) {
        // Both him and the building he's looking at, with room for the building to stand up.
        const room = Math.max(120, Math.min(clientWidth - padding.left - padding.right, clientHeight - padding.top - padding.bottom) - 165);
        const zoom = Math.log2(40_075_017 * Math.cos(stand.lat * Math.PI / 180) / 512 * room / Math.max(1, Math.hypot(away.east, away.north)));
        map.easeTo({ center: [(stand.lng + at.lng) / 2, (stand.lat + at.lat) / 2], zoom: Math.min(16, zoom), pitch: 48, bearing: stand.bearing, padding, duration: 1100, essential: false });
      } else if (first) map.easeTo({ center: [stand.lng, stand.lat], zoom: Math.max(map.getZoom(), 16), pitch: 45, padding, duration: 900, essential: false });
      else if (hidden) map.easeTo({ center: [stand.lng, stand.lat], padding, duration: 700, essential: false });
      else map.easeTo({ padding, duration: 350, essential: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [live, map, stand, target]);

  return { stand, notice, busy, setNotice, dropAt, standHere, walk, leave, restore, turned, faced };
}
