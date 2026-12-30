"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { loadBasemapStyle, loadMapLibre } from "@/lib/atlas-home-warmup";
import { ensurePmtilesProtocol } from "@/lib/nyc-buildings-tiles";
import { cellAt, cellCenter, nearestGround, NOT_PUBLIC, toMeters, type LngLat } from "@/lib/sightlines";
import type { Study } from "@/lib/sightlines-study";
import { checkSight } from "@/lib/true-outlines";
import { mapFeatureId } from "@/lib/tower-shapes";
import { paintLight } from "@/components/play/light";
import { beamPainter, calm, fitSpots, spreadLight } from "@/components/play/light-show";
import { BUILDINGS, DECKS, nightStyle, TARGET, targetFilters } from "./night-style";

export type MapSpot = LngLat & { key: string };
type Props = {
  target: LngLat & { id: string; name: string };
  study: Study | null;
  scores: Float32Array | null;
  spots: MapSpot[];
  /** Where the visitor is standing: one of the numbered spots, or anywhere else they tapped. */
  standing: LngLat | null;
  chosen: number;
  onPick: (index: number) => void;
  onStand: (index: number) => void;
  onBuilding: (id: string) => void;
};
type Scene = Props & { hover: { at: LngLat; seen: number } | null; began: number };

const narrow = () => window.matchMedia("(max-width: 60rem)").matches;

/** Room for the panels on either side, and for the tower standing up above its own footprint. */
function padding() {
  if (narrow()) return { left: 34, right: 34, top: 110, bottom: 60 };
  return { left: 430, right: 420, top: 190, bottom: 80 };
}

export default function ViewMap(props: Props) {
  const { target, study, scores, spots, chosen } = props;
  const box = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene>({ ...props, hover: null, began: 0 });
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [failed, setFailed] = useState(false);
  const flat = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    scene.current = { ...scene.current, ...props };
    map?.triggerRepaint();
  });

  useEffect(() => {
    const container = box.current;
    if (!container) return;
    let stopped = false, created: MapLibreMap | undefined, observer: ResizeObserver | undefined;
    const style = Promise.race([
      loadBasemapStyle().catch(() => null),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 6000)),
    ]);
    Promise.all([loadMapLibre(), style]).then(([maplibre, basemap]) => {
      if (stopped) return;
      maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());
      ensurePmtilesProtocol(maplibre);
      const start = scene.current.target;
      const instance = new maplibre.Map({
        container, style: nightStyle(basemap), center: [start.lng, start.lat], zoom: 14.6, pitch: 52, bearing: 29,
        maxPitch: 70, minZoom: 11, attributionControl: { compact: true }, cooperativeGestures: narrow(),
      });
      created = instance;
      const beams = document.createElement("canvas");
      beams.className = "vf-beams";
      instance.getCanvas().after(beams);
      observer = new ResizeObserver(() => instance.resize());
      observer.observe(container);

      const drawBeams = beamPainter(maplibre, instance, beams, () => scene.current, label.current);
      instance.on("load", () => {
        if (stopped) return;
        instance.addLayer({ id: "views-camera", type: "custom", renderingMode: "3d", render: (_, args) => drawBeams(args.defaultProjectionData.mainMatrix) });
        // The credits stay one tap away on smaller screens, where they would cover the map.
        if (container.clientWidth < 1400) container.querySelector(".maplibregl-compact-show")?.classList.remove("maplibregl-compact-show");
        setMap(instance);
      });

      const placeAt = (at: LngLat) => {
        const { study } = scene.current;
        if (!study) return null;
        const { x, y } = toMeters(study.grid, at.lng, at.lat);
        return { study, x, y, index: cellAt(study.grid, x, y) };
      };
      const shapeAt = (point: { x: number; y: number }) => {
        const layers = [TARGET, BUILDINGS, DECKS].filter((layer) => instance.getLayer(layer));
        const [hit] = instance.queryRenderedFeatures([point.x, point.y], { layers });
        if (!hit) return null;
        return hit.layer.id === DECKS ? `bridge:${hit.properties.key}` : mapFeatureId(hit.properties);
      };
      instance.on("mousemove", ({ lngLat, point }) => {
        const place = placeAt(lngLat);
        const open = place && place.index >= 0 && place.study.seen[place.index] !== NOT_PUBLIC ? cellCenter(place.study.grid, place.index) : null;
        // The same check a click runs, so the number doesn't change when you stand there.
        const seen = place && open ? checkSight(place.study.walls, open.x, open.y).seen : NOT_PUBLIC;
        const hover = seen === NOT_PUBLIC ? null : { at: { lng: lngLat.lng, lat: lngLat.lat }, seen };
        if (hover || scene.current.hover) instance.triggerRepaint();
        scene.current.hover = hover;
        instance.getCanvas().style.cursor = hover ? "crosshair" : "";
        if (!tip.current) return;
        tip.current.hidden = !hover;
        if (!hover) return;
        tip.current.textContent = seen ? `${seen}% in view from here` : "Hidden from here";
        tip.current.style.transform = `translate(${point.x}px, ${point.y}px)`;
      });
      instance.on("mouseout", () => { scene.current.hover = null; if (tip.current) tip.current.hidden = true; instance.triggerRepaint(); });
      let popup: import("maplibre-gl").Popup | null = null;
      instance.on("click", ({ lngLat, point }) => {
        popup?.remove();
        const place = placeAt(lngLat);
        const { target, onStand, onBuilding } = scene.current;
        if (place && place.index >= 0 && place.study.seen[place.index] !== NOT_PUBLIC) { onStand(place.index); return; }
        // A tap on a building offers to study it, instead of throwing away the current result.
        const id = shapeAt(point);
        if (id && id !== target.id) {
          const button = document.createElement("button");
          button.type = "button"; button.className = "vf-switch"; button.textContent = "Light up this building";
          button.addEventListener("click", () => { popup?.remove(); onBuilding(id); });
          popup = new maplibre.Popup({ closeButton: false, className: "vf-popup", offset: 8 }).setLngLat(lngLat).setDOMContent(button).addTo(instance);
          return;
        }
        const near = place ? nearestGround(place.study.grid, place.study.seen, place.x, place.y) : -1;
        if (near >= 0) onStand(near);
      });
    }).catch(() => { if (!stopped) setFailed(true); });
    return () => { stopped = true; observer?.disconnect(); setMap(null); created?.remove(); };
  }, []);

  useEffect(() => {
    if (!map) return;
    for (const [layer, filter] of targetFilters(target.id)) map.setFilter(layer, filter);
  }, [map, target.id]);
  useEffect(() => {
    if (map && !study) map.easeTo({ center: [target.lng, target.lat], zoom: 14.6, offset: [0, narrow() ? 40 : 60], duration: calm() ? 0 : 900 });
  }, [map, study, target]);

  // Beams come down first, then the light spreads out over the streets.
  useEffect(() => {
    if (!study || !scores) return;
    const { grid } = study;
    const picture = document.createElement("canvas");
    paintLight(picture, grid.size, study.seen, scores);
    if (flat.current) {
      flat.current.width = flat.current.height = grid.size;
      flat.current.getContext("2d")?.drawImage(picture, 0, 0);
    }
    if (!map) return;
    scene.current.began = performance.now();
    return spreadLight(map, picture, study, TARGET);
  }, [map, study, scores, failed]);

  useEffect(() => {
    if (!map || !study || !spots.length) return;
    fitSpots(map, study, spots, padding(), narrow() ? 45 : 52);
  }, [map, study, spots]);

  useEffect(() => {
    if (!map) return;
    let markers: Marker[] = [], stopped = false;
    void loadMapLibre().then((maplibre) => {
      if (stopped) return;
      markers = spots.map((spot, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `vf-pin${index === chosen ? " is-on" : ""}`;
        button.textContent = String(index + 1);
        button.setAttribute("aria-label", `Stand at spot ${index + 1}`);
        button.addEventListener("click", (event) => { event.stopPropagation(); scene.current.onPick(index); });
        return new maplibre.Marker({ element: button }).setLngLat([spot.lng, spot.lat]).addTo(map);
      });
    });
    return () => { stopped = true; for (const marker of markers) marker.remove(); };
  }, [map, spots, chosen]);

  return (
    <div className="vf-map">
      <div ref={box} className="vf-canvas" hidden={failed} aria-label={`Map of where ${target.name} can be seen from`} />
      {failed && (
        <div className="vf-flat">
          <canvas ref={flat} role="img" aria-label={`Places that can see ${target.name}, with north at the top`} />
          <p>The 3D map couldn’t start in this browser. This is the same light, seen from above.</p>
        </div>
      )}
      <div ref={label} className="vf-lamp" hidden><span>{target.name}</span></div>
      <div ref={tip} className="vf-tip" hidden />
    </div>
  );
}
