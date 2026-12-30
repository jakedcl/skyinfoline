"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Target } from "@/lib/sightlines-study";
import { bridgeTowerLinks } from "@/lib/bridge-links";
import type { LngLat } from "@/lib/sightlines";
import { drawSkyline, Skyline } from "@/lib/skyline-massing";
import { angleDifference, bearingTo, clamp, metersFrom, wrap, type Frame } from "@/lib/skyline-view";

const RAD = Math.PI / 180;
/** The street takes the bottom of the picture, and the tower's top sits a little below the frame. */
const HORIZON = 0.86, HEADROOM = 0.14;

/** `rise` is the angle up to the top of the building, in degrees. */
export function eyeFrame(at: LngLat, target: Target, rise: number, width: number, height: number): Frame {
  const slope = Math.tan(clamp(rise, 1, 85) * RAD);
  const fits = (HORIZON - HEADROOM) * height * RAD / slope;
  const bearing = bearingTo(at, target.lng, target.lat), horizon = height * HORIZON;
  if (!target.decks) return { width, height, bearing, horizon, scale: clamp(fits, width / 170, width / 16) };
  // A bridge can run right past the viewer, so fit as much of its length as one look takes in.
  const turns = target.decks.flatMap((deck) => deck.rings.flat()).map(([lng, lat]) => clamp(angleDifference(bearingTo(at, lng, lat), bearing), -60, 60));
  const left = Math.min(...turns), right = Math.max(...turns);
  return { width, height, bearing: wrap(bearing + (left + right) / 2), horizon, scale: Math.min(fits, width / clamp(right - left + 8, 40, 128)) };
}

/** The view from one spot, drawn from the same shapes the heatmap is worked out from. */
export function EyeLevel({ at, target, name, rise }: { at: LngLat; target: Target; name: string; rise: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [scene, setScene] = useState<{ skyline: Skyline; loading: boolean; failed: boolean; count: number } | null>(null);
  const { lng, lat } = at;
  const frame = useMemo(() => size.width ? eyeFrame({ lng, lat }, target, rise, size.width, size.height) : null, [lng, lat, target, rise, size]);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setSize({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!frame) return;
    const { east, north } = metersFrom({ lng, lat }, target.lng, target.lat);
    const bridge = target.id.startsWith("bridge:") ? target.id.slice(7) : null;
    let count = 0;
    const skyline: Skyline = new Skyline({ lng, lat }, false, () => {
      setScene({ skyline, loading: skyline.loading, failed: skyline.failed, count: ++count });
    }, {
      radius: Math.hypot(east, north) + 2500,
      extra: target.decks?.map(({ rings, base, height }) => ({ rings, base, height, id: target.id })),
      nameShape: (bid) => bridge && bridgeTowerLinks[bid] === bridge ? target.id : null,
    });
    skyline.look(frame.bearing, frame.width / frame.scale);
    return () => skyline.stop();
  }, [lng, lat, target, frame]);

  useEffect(() => {
    if (!canvas.current || !frame || !scene) return;
    drawSkyline(canvas.current, scene.skyline.visible, frame, {
      colors: new Map([[target.id, "#ffe88a"]]), active: target.id, hover: null, now: performance.now(), rise: false,
    });
  }, [scene, frame, target.id]);

  return (
    <div className="vf-eye" style={{ "--horizon": `${HORIZON * 100}%` } as React.CSSProperties}>
      <canvas ref={canvas} role="img" aria-label={`${name}, in yellow, as it would look from this spot`} />
      {scene?.failed && <p role="alert">Some buildings didn’t load, so this picture may be missing a few.</p>}
    </div>
  );
}
