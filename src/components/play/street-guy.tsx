"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import { loadMapLibre } from "@/lib/atlas-home-warmup";
import { clamp } from "@/lib/skyline-view";
import type { Stand } from "@/components/skyline-explorer";

const FIGURE = `<svg viewBox="0 0 40 58" aria-hidden="true" stroke="#12224a" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">
<path fill="#3d6bff" d="M7 25h7v15H9a3 3 0 0 1-3-3V26z"/>
<path fill="#ffd23f" d="M13 21h14a5 5 0 0 1 5 5v11h-4.6L26 55h-5l-1-12-1 12h-5l-1.4-18H9V25a4 4 0 0 1 4-4z"/>
<circle fill="#ffd23f" cx="20" cy="12.5" r="7.6"/>
<path fill="#ff4f5e" d="M11.6 11.4a8.4 8.4 0 0 1 16.8 0z"/><circle fill="#fff" cx="20" cy="3" r="1.8"/>
</svg>`;
/** How far above a finger he hangs, so he can be seen. */
const LIFT = 44;
const STEP_MS = 450;

const Figure = () => <span className="pl-guy-figure" dangerouslySetInnerHTML={{ __html: FIGURE }} />;

type Props = {
  busy: boolean;
  /** The map isn't there yet. */
  disabled: boolean;
  /** Where his feet were let go, in pixels on the page. */
  onDrop: (x: number, y: number) => void;
  /** Tapped instead of dragged. */
  onTap: () => void;
};

/** The little person in the Fly button. Drag him onto a street, or tap to drop him in the middle. */
export function StreetGuyButton({ busy, disabled, onDrop, onTap }: Props) {
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const feet = (event: React.PointerEvent) => ({ x: event.clientX, y: event.clientY - (event.pointerType === "mouse" ? 0 : LIFT) });
  const skipClick = useRef(false);
  return (
    <>
      <button
        type="button" className="pl-guy" disabled={busy || disabled} aria-label="Fly: stand on a street and look around. Drag onto the map, or press to start in the middle."
        onPointerDown={(event) => { if (event.button) return; event.currentTarget.setPointerCapture(event.pointerId); start.current = { x: event.clientX, y: event.clientY, dragged: false }; skipClick.current = false; }}
        onPointerMove={(event) => {
          const from = start.current;
          if (!from) return;
          from.dragged ||= Math.hypot(event.clientX - from.x, event.clientY - from.y) > 7;
          if (from.dragged) setGhost(feet(event));
        }}
        onPointerUp={(event) => {
          const from = start.current;
          start.current = null;
          setGhost(null);
          if (!from?.dragged) return;
          skipClick.current = true;
          const { x, y } = feet(event);
          if (document.elementFromPoint(x, y)?.closest(".pl-canvas")) onDrop(x, y);
        }}
        onPointerCancel={() => { start.current = null; setGhost(null); }}
        onClick={() => { if (skipClick.current) skipClick.current = false; else onTap(); }}
      >
        <span className={ghost ? "pl-guy-away" : undefined}><Figure /></span>
        {busy ? "Landing…" : "Fly"}
      </button>
      {ghost && <div className="pl-guy-ghost" style={{ transform: `translate(${ghost.x}px, ${ghost.y}px)` }}><i /><Figure /></div>}
    </>
  );
}

function cone(fov: number) {
  const half = clamp(fov, 16, 150) / 2 * Math.PI / 180, x = Math.sin(half) * 94, y = Math.cos(half) * 94;
  return `M100 100 L${100 - x} ${100 - y} A94 94 0 0 1 ${100 + x} ${100 - y} Z`;
}

/**
 * Keeps him on the map where he stands, with a fan on the ground for the part of the street he sees.
 * Returns a ref to a function that turns the fan without a new render.
 */
export function useStreetGuy(map: MapLibreMap | null, stand: Stand | null, onMove: (at: { lng: number; lat: number }) => void): RefObject<(bearing: number, fov: number) => void> {
  const pins = useRef<{ guy: Marker; fan: Marker; path: SVGPathElement } | null>(null);
  const move = useRef(onMove);
  const facing = useRef({ bearing: 0, fov: 60 });
  const turn = useRef((bearing: number, fov: number) => {
    facing.current = { bearing, fov };
    pins.current?.fan.setRotation(bearing);
    pins.current?.path.setAttribute("d", cone(fov));
  });
  useEffect(() => { move.current = onMove; });

  const out = Boolean(stand);
  const latest = useRef(stand);
  useEffect(() => { latest.current = stand; });
  useEffect(() => {
    if (!map || !out) return;
    let stopped = false;
    void loadMapLibre().then((maplibre) => {
      const at = latest.current;
      if (stopped || !at) return;
      const ground = document.createElement("div");
      ground.className = "pl-guy-fan";
      ground.innerHTML = '<svg viewBox="0 0 200 200" aria-hidden="true"><path/></svg>';
      const body = document.createElement("div");
      body.className = "pl-guy-pin";
      body.innerHTML = `<div class="pl-guy-figure">${FIGURE}</div>`;
      body.setAttribute("aria-label", "You are here");
      const fan = new maplibre.Marker({ element: ground, pitchAlignment: "map", rotationAlignment: "map" }).setLngLat([at.lng, at.lat]).addTo(map);
      const guy = new maplibre.Marker({ element: body, anchor: "bottom", draggable: true, pitchAlignment: "viewport", rotationAlignment: "viewport" }).setLngLat([at.lng, at.lat]).addTo(map);
      // A tap on him isn't a tap on the street behind him.
      body.addEventListener("click", (event) => event.stopPropagation());
      guy.on("dragstart", () => { ground.style.visibility = "hidden"; body.classList.add("is-held"); });
      guy.on("dragend", () => { body.classList.remove("is-held"); const { lng, lat } = guy.getLngLat(); move.current({ lng, lat }); });
      pins.current = { guy, fan, path: ground.querySelector("path")! };
      turn.current(facing.current.bearing, facing.current.fov);
    });
    return () => { stopped = true; pins.current?.guy.remove(); pins.current?.fan.remove(); pins.current = null; };
  }, [map, out]);

  useEffect(() => {
    const placed = pins.current;
    if (!placed || !stand) return;
    const from = placed.guy.getLngLat(), began = performance.now();
    const glide = stand.walked && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let request = 0;
    const step = (now: number) => {
      const t = glide ? clamp((now - began) / STEP_MS, 0, 1) : 1;
      const at: [number, number] = [from.lng + (stand.lng - from.lng) * t, from.lat + (stand.lat - from.lat) * t];
      placed.guy.setLngLat(at);
      placed.fan.setLngLat(at);
      placed.fan.getElement().style.visibility = "";
      if (t < 1) request = requestAnimationFrame(step);
    };
    step(began);
    return () => cancelAnimationFrame(request);
  }, [stand]);
  return turn;
}
