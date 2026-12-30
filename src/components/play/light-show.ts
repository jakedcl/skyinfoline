/** A building's light on a MapLibre map: beams from its roof, and the glow on the streets that can see it. */
import type { CanvasSource, Map as MapLibreMap } from "maplibre-gl";
import { toLngLat, type LngLat } from "@/lib/sightlines";
import type { Study } from "@/lib/sightlines-study";

type MapLibre = typeof import("maplibre-gl");
export type BeamScene = {
  study: Study | null;
  spots: LngLat[];
  /** Where the visitor is standing, and which of the spots that is, or -1. */
  standing: LngLat | null;
  chosen: number;
  hover?: { at: LngLat; seen: number } | null;
  /** When the light came on, for the reveal. */
  began: number;
};

const LIGHT = "building-light";
const REVEAL_MS = 1700;
export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** Draws over the map with the map's own camera, because MapLibre only places flat shapes on the ground. */
export function beamPainter(maplibre: MapLibre, map: MapLibreMap, beams: HTMLCanvasElement, scene: () => BeamScene, label: HTMLElement | null) {
  return (matrix: ArrayLike<number>) => {
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (beams.width !== Math.round(width * ratio) || beams.height !== Math.round(height * ratio)) { beams.width = Math.round(width * ratio); beams.height = Math.round(height * ratio); }
    const context = beams.getContext("2d");
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const { study, spots, standing, chosen, hover, began } = scene();
    if (label) label.hidden = !study;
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
    if (label) {
      // Lift the name over any numbered spot that would sit behind it.
      const half = (label.firstElementChild?.clientWidth ?? 0) / 2 + 26;
      const behind = spots.flatMap((spot) => project(spot, 0) ?? []).filter((pin) => Math.abs(pin.x - lamp.x) < half).map((pin) => lamp.y - pin.y).sort((a, b) => a - b);
      let lift = 0;
      for (const up of behind) if (up > lift - 6 && up < lift + 86) lift = up + 6;
      label.style.transform = `translate(${lamp.x}px, ${lamp.y - lift}px)`;
    }
    const elapsed = calm() ? 1 : (performance.now() - began) / REVEAL_MS;
    const perPixel = 40_075_017 * Math.cos(study.peak.lat * Math.PI / 180) / 512 / 2 ** map.getZoom();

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
    if (elapsed < 1) map.triggerRepaint();
  };
}

/** Spreads the painted light out from the building, under the layer named `before`. Returns how to take it away. */
export function spreadLight(map: MapLibreMap, picture: HTMLCanvasElement, { grid }: Study, before: string) {
  const shown = document.createElement("canvas"), context = shown.getContext("2d"), began = performance.now();
  shown.width = shown.height = grid.size;
  if (!context) return () => {};
  const corner = (x: number, y: number): [number, number] => { const { lng, lat } = toLngLat(grid, x * grid.size * grid.cell - grid.radius, y * grid.size * grid.cell - grid.radius); return [lng, lat]; };
  map.addSource(LIGHT, { type: "canvas", canvas: shown, animate: true, coordinates: [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)] });
  map.addLayer({ id: LIGHT, type: "raster", source: LIGHT, paint: { "raster-fade-duration": 0 } }, before);
  let request = 0;
  const spread = () => {
    const done = calm() ? 1 : ease(((performance.now() - began) / REVEAL_MS - 0.3) / 0.7);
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
}

/** Shows the building and its spots together. Zoomed in too far, a tall tower would stand up past the top of the map. */
export function fitSpots(map: MapLibreMap, study: Study, spots: LngLat[], padding: { top: number; bottom: number; left: number; right: number }, pitch: number) {
  const all = [study.peak, ...spots], lngs = all.map((at) => at.lng), lats = all.map((at) => at.lat);
  const metersPerPixel = study.height * Math.sin(pitch * Math.PI / 180) / (map.getContainer().clientHeight * 0.4);
  const closest = Math.log2(40_075_017 * Math.cos(study.peak.lat * Math.PI / 180) / 512 / metersPerPixel);
  map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], {
    padding, maxZoom: Math.min(17.2, closest), pitch, bearing: map.getBearing(), duration: calm() ? 0 : 1400, essential: false,
  });
}
