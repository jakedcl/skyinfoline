"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import { loadBasemapStyle, loadMapLibre } from "@/lib/atlas-home-warmup";
import { blankStyle } from "@/lib/map-style";
import { clamp, type Viewpoint } from "@/lib/skyline-view";

type Props = { view: Viewpoint; bearing: number; fov: number; open: boolean; onMove: (view: Viewpoint) => void };

function beamPath(fov: number) {
  const half = clamp(fov, 12, 150) / 2 * Math.PI / 180;
  const x = Math.sin(half) * 90, y = Math.cos(half) * 90;
  return `M100 100 L${100 - x} ${100 - y} A90 90 0 0 1 ${100 + x} ${100 - y} Z`;
}

/** The "you are here" map: small and still until it is opened, then tap or drag the pin to move. */
export function SkylineMap({ view, bearing, fov, open, onMove }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const beam = useRef<SVGSVGElement | null>(null);
  const latest = useRef({ view, open, onMove });
  const [failed, setFailed] = useState(false);

  useEffect(() => { latest.current = { view, open, onMove }; });

  useEffect(() => {
    const container = box.current;
    if (!container) return;
    let stopped = false;
    const style = Promise.race([
      loadBasemapStyle().catch(() => blankStyle),
      new Promise<typeof blankStyle>((resolve) => window.setTimeout(() => resolve(blankStyle), 6000)),
    ]);
    Promise.all([loadMapLibre(), style]).then(([maplibre, basemap]) => {
      if (stopped) return;
      maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());
      const start = latest.current.view;
      const created = new maplibre.Map({
        container, style: basemap, center: [start.lng, start.lat], zoom: 11.4, maxPitch: 0,
        dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true },
      });
      created.touchZoomRotate.disableRotation();
      const pin = document.createElement("div");
      pin.className = "sv-pin";
      pin.innerHTML = '<svg viewBox="0 0 200 200" aria-hidden="true"><path/></svg><span></span>';
      beam.current = pin.querySelector("svg");
      const placed = new maplibre.Marker({ element: pin, draggable: true }).setLngLat([start.lng, start.lat]).addTo(created);
      placed.on("dragend", () => { const { lng, lat } = placed.getLngLat(); latest.current.onMove({ lng, lat }); });
      created.on("click", (event) => { if (latest.current.open) latest.current.onMove({ lng: event.lngLat.lng, lat: event.lngLat.lat }); });
      map.current = created;
      marker.current = placed;
      container.dispatchEvent(new Event("ready"));
    }).catch(() => { if (!stopped) setFailed(true); });
    return () => { stopped = true; map.current?.remove(); map.current = null; marker.current = null; beam.current = null; };
  }, []);

  useEffect(() => {
    const turn = () => {
      if (!beam.current) return;
      beam.current.style.transform = `rotate(${bearing}deg)`;
      beam.current.querySelector("path")?.setAttribute("d", beamPath(fov));
    };
    const container = box.current;
    turn();
    container?.addEventListener("ready", turn);
    return () => container?.removeEventListener("ready", turn);
  }, [bearing, fov]);

  useEffect(() => {
    marker.current?.setLngLat([view.lng, view.lat]);
    // While choosing a place, keep the map still under the pointer.
    if (!latest.current.open || !map.current?.getBounds().contains([view.lng, view.lat])) map.current?.easeTo({ center: [view.lng, view.lat], duration: 500 });
  }, [view]);

  useEffect(() => {
    const current = map.current;
    if (!current) return;
    current.resize();
    current.jumpTo({ center: [latest.current.view.lng, latest.current.view.lat], zoom: open ? 12.4 : 11.4 });
  }, [open]);

  return <>
    <div className="sv-map" ref={box} role="region" aria-label="Map of where you stand" inert={!open} />
    {failed && <p className="sv-map-failed">The map didn&apos;t load. Pick one of the places instead.</p>}
  </>;
}
