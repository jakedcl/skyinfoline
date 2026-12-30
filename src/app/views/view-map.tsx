"use client";

import { useEffect, useRef, useState } from "react";
import type { CanvasSource, Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { loadBasemapStyle, loadMapLibre } from "@/lib/atlas-home-warmup";
import { ensurePmtilesProtocol } from "@/lib/nyc-buildings-tiles";
import { cellAt, cellCenter, nearestGround, NOT_PUBLIC, toLngLat, toMeters, type LngLat } from "@/lib/sightlines";
import type { Study } from "@/lib/sightlines-study";
import { checkSight } from "@/lib/true-outlines";
import { mapFeatureId } from "@/lib/tower-shapes";
import { paintLight } from "./light";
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

const LIGHT = "views-light";
const REVEAL_MS = 1700;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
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

      /** Draws over the map with the map's own camera, because MapLibre only places flat shapes on the ground. */
      const drawBeams = (matrix: ArrayLike<number>) => {
        const { clientWidth: width, clientHeight: height } = container;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        if (beams.width !== Math.round(width * ratio) || beams.height !== Math.round(height * ratio)) { beams.width = Math.round(width * ratio); beams.height = Math.round(height * ratio); }
        const context = beams.getContext("2d");
        if (!context) return;
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.clearRect(0, 0, width, height);
        const { study, spots, standing, chosen, hover, began } = scene.current;
        if (label.current) label.current.hidden = !study;
        if (!study) return;
        const project = (at: LngLat, up: number) => {
          const { x, y, z } = maplibre.MercatorCoordinate.fromLngLat(at, up);
          const w = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
          if (w <= 0) return null;
          return {
            x: ((matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]) / w + 1) / 2 * width,
            y: (1 - (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / w) / 2 * height,
          };
        };
        const lamp = project(study.peak, study.height);
        if (!lamp) return;
        if (label.current) {
          // Lift the name over any numbered spot that would sit behind it.
          const half = (label.current.firstElementChild?.clientWidth ?? 0) / 2 + 26;
          const behind = spots.flatMap((spot) => project(spot, 0) ?? []).filter((pin) => Math.abs(pin.x - lamp.x) < half).map((pin) => lamp.y - pin.y).sort((a, b) => a - b);
          let lift = 0;
          for (const up of behind) if (up > lift - 6 && up < lift + 86) lift = up + 6;
          label.current.style.transform = `translate(${lamp.x}px, ${lamp.y - lift}px)`;
        }
        const elapsed = calm() ? 1 : (performance.now() - began) / REVEAL_MS;
        const perPixel = 40_075_017 * Math.cos(study.peak.lat * Math.PI / 180) / 512 / 2 ** instance.getZoom();

        const beam = (at: LngLat, strength: number, pool: number, grown: number) => {
          const from = study.peak;
          const end = { lng: from.lng + (at.lng - from.lng) * grown, lat: from.lat + (at.lat - from.lat) * grown }, up = study.height * (1 - grown);
          const spread = pool * perPixel * grown, across = spread / (111_320 * Math.cos(at.lat * Math.PI / 180));
          const rim = Array.from({ length: 24 }, (_, step) => {
            const angle = step / 24 * Math.PI * 2;
            return project({ lng: end.lng + Math.cos(angle) * across, lat: end.lat + Math.sin(angle) * spread / 111_320 }, up);
          });
          const foot = project(end, up);
          if (!foot || rim.some((point) => !point)) return;
          const points = rim as { x: number; y: number }[];
          const angleOf = (point: { x: number; y: number }) => {
            const turn = Math.atan2(point.y - lamp.y, point.x - lamp.x) - Math.atan2(foot.y - lamp.y, foot.x - lamp.x);
            return Math.atan2(Math.sin(turn), Math.cos(turn));
          };
          const left = points.reduce((a, b) => angleOf(b) < angleOf(a) ? b : a), right = points.reduce((a, b) => angleOf(b) > angleOf(a) ? b : a);
          const shaft = context.createLinearGradient(lamp.x, lamp.y, foot.x, foot.y);
          shaft.addColorStop(0, `rgb(255 240 180 / ${0.95 * strength})`);
          shaft.addColorStop(1, `rgb(255 210 63 / ${0.35 * strength})`);
          context.fillStyle = shaft;
          context.beginPath(); context.moveTo(lamp.x, lamp.y); context.lineTo(left.x, left.y); context.lineTo(right.x, right.y); context.fill();
          context.fillStyle = `rgb(255 232 140 / ${0.55 * strength})`;
          context.beginPath(); points.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y)); context.fill();
          context.strokeStyle = `rgb(255 247 206 / ${0.9 * strength})`;
          context.lineWidth = strength > 0.8 ? 2 : 1;
          context.beginPath(); context.moveTo(lamp.x, lamp.y); context.lineTo(foot.x, foot.y); context.stroke();
        };
        spots.forEach((spot, index) => { if (index !== chosen) beam(spot, 0.5, 13, ease(elapsed * 2.2 - index * 0.14)); });
        if (standing) beam(standing, 1, 20, ease(elapsed * 2.2));
        if (hover) {
          const foot = project(hover.at, 0);
          if (foot) {
            context.strokeStyle = hover.seen ? "#fff7ce" : "#8fa3dd";
            context.setLineDash(hover.seen ? [] : [5, 6]);
            context.lineWidth = 1.5;
            context.beginPath(); context.moveTo(lamp.x, lamp.y); context.lineTo(foot.x, foot.y); context.stroke();
            context.setLineDash([]);
          }
        }
        const glow = context.createRadialGradient(lamp.x, lamp.y, 0, lamp.x, lamp.y, 34);
        glow.addColorStop(0, "rgb(255 250 220 / 0.95)"); glow.addColorStop(0.25, "rgb(255 225 110 / 0.5)"); glow.addColorStop(1, "rgb(255 210 63 / 0)");
        context.fillStyle = glow;
        context.beginPath(); context.arc(lamp.x, lamp.y, 34, 0, Math.PI * 2); context.fill();
        if (elapsed < 1) instance.triggerRepaint();
      };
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
    const picture = document.createElement("canvas"), shown = document.createElement("canvas");
    paintLight(picture, grid.size, study.seen, scores);
    if (flat.current) {
      flat.current.width = flat.current.height = grid.size;
      flat.current.getContext("2d")?.drawImage(picture, 0, 0);
    }
    if (!map) return;
    shown.width = shown.height = grid.size;
    const context = shown.getContext("2d");
    if (!context) return;
    const corner = (x: number, y: number): [number, number] => { const { lng, lat } = toLngLat(grid, x * grid.size * grid.cell - grid.radius, y * grid.size * grid.cell - grid.radius); return [lng, lat]; };
    map.addSource(LIGHT, { type: "canvas", canvas: shown, animate: true, coordinates: [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)] });
    map.addLayer({ id: LIGHT, type: "raster", source: LIGHT, paint: { "raster-fade-duration": 0 } }, TARGET);
    scene.current.began = performance.now();
    let request = 0;
    const spread = () => {
      const done = calm() ? 1 : ease(((performance.now() - scene.current.began) / REVEAL_MS - 0.3) / 0.7);
      context.clearRect(0, 0, grid.size, grid.size);
      context.save();
      if (done < 1) { context.beginPath(); context.arc(grid.size / 2, grid.size / 2, done * grid.size * 0.72, 0, Math.PI * 2); context.clip(); }
      context.drawImage(picture, 0, 0);
      context.restore();
      map.triggerRepaint();
      if (done < 1) request = requestAnimationFrame(spread);
      // Give the map a frame to read the finished picture before it stops watching the canvas.
      else request = requestAnimationFrame(() => { request = requestAnimationFrame(() => map.getSource<CanvasSource>(LIGHT)?.pause()); });
    };
    spread();
    return () => {
      cancelAnimationFrame(request);
      if (!map.style) return;
      if (map.getLayer(LIGHT)) map.removeLayer(LIGHT);
      if (map.getSource(LIGHT)) map.removeSource(LIGHT);
    };
  }, [map, study, scores, failed]);

  useEffect(() => {
    if (!map || !study || !spots.length) return;
    const all = [study.peak, ...spots];
    const lngs = all.map((at) => at.lng), lats = all.map((at) => at.lat);
    // Zoomed in too far, a tall tower would stand up past the top of the map.
    const pitch = narrow() ? 45 : 52, room = map.getContainer().clientHeight * 0.4;
    const metersPerPixel = study.height * Math.sin(pitch * Math.PI / 180) / room;
    const closest = Math.log2(40_075_017 * Math.cos(study.peak.lat * Math.PI / 180) / 512 / metersPerPixel);
    map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], {
      padding: padding(), maxZoom: Math.min(17.2, closest), pitch, bearing: map.getBearing(), duration: calm() ? 0 : 1400, essential: false,
    });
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
