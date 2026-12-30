"use client";

import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import type { AtlasPoint } from "@/lib/atlas";
import { loadMapLibre } from "@/lib/atlas-home-warmup";
import { placeName, placeNames } from "@/lib/public-ground";
import { cellAt, cellCenter, LOOKS, NOT_PUBLIC, scoreGrid, toLngLat, toMeters, type LngLat, type Look } from "@/lib/sightlines";
import { checkSight } from "@/lib/true-outlines";
import { LIGHT_GRADIENT, paintLight } from "./light";
import { beamPainter, fitSpots, spreadLight, type BeamScene } from "./light-show";
import { buildingSubject, loadBridge, PROBLEMS, progress, type Subject } from "./light-subject";
import { aboveGround, lightUp, nightfall } from "./night";
import { isPhone, viewPadding } from "./play-map-geometry";
import type { Spot } from "./use-street";
import { useStudy } from "./use-study";

type Props = {
  map: MapLibreMap;
  /** The catalog building to light up, or null for the bridge named by `id`. */
  point: AtlasPoint | null;
  id: string;
  name: string;
  look: Look;
  stand: LngLat | null;
  onLook: (look: Look) => void;
  onStand: (spot: Spot) => void;
  /** Percent of the building in view from where the person stands, or null when that isn't known. */
  onSeen: (seen: number | null) => void;
  onAbout: () => void;
  onClose: () => void;
  aimRef: RefObject<LngLat | null>;
  /** Filled in here: takes a tap on the map, and says whether it landed somewhere to stand. */
  tapRef: RefObject<((at: LngLat) => boolean) | null>;
};

/** Turns the home map dark and lights the streets that can see one building. */
export default function LightLayer({ map, point, id, name, look, stand, onLook, onStand, onSeen, onAbout, onClose, aimRef, tapRef }: Props) {
  const lamp = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [bridge, setBridge] = useState<{ id: string; subject: Subject | null } | null>(null);
  const subject = useMemo(() => point ? buildingSubject(point) : bridge?.id === id ? bridge.subject : null, [point, bridge, id]);
  const lost = !point && bridge?.id === id && !bridge.subject;
  const { study: found, stage, error } = useStudy(subject, attempt);
  const study = subject ? found : null;

  useEffect(() => {
    if (point) return;
    let stopped = false;
    loadBridge(id).catch(() => null).then((subject) => { if (!stopped) setBridge({ id, subject }); });
    return () => { stopped = true; };
  }, [point, id, attempt]);

  const scores = useMemo(() => study && scoreGrid(study, look), [study, look]);
  const spots = useMemo(() => {
    if (!study) return [];
    const places = study.best[look].spots, names = placeNames(study.grid, study, places.map(({ index }) => index));
    return places.map(({ x, y }, order): Spot => ({ ...toLngLat(study.grid, x, y), name: names[order] }));
  }, [study, look]);
  const chosen = stand ? spots.findIndex((spot) => spot.lng === stand.lng && spot.lat === stand.lat) : -1;

  const seen = useMemo(() => {
    if (!study || !stand) return null;
    const { x, y } = toMeters(study.grid, stand.lng, stand.lat);
    return Math.hypot(x, y) < study.grid.radius ? checkSight(study.walls, x, y).seen : null;
  }, [study, stand]);
  useEffect(() => { onSeen(seen); return () => onSeen(null); }, [seen, onSeen]);
  useEffect(() => { aimRef.current = study?.peak ?? subject; return () => { aimRef.current = null; }; }, [aimRef, study, subject]);

  const scene = useRef<BeamScene>({ study: null, spots: [], standing: null, chosen: -1, hover: null, began: 0 });
  useEffect(() => {
    // Beams reach only as far as the light was worked out.
    scene.current = { ...scene.current, study, spots, chosen, standing: seen ? stand : null };
    map.triggerRepaint();
  });

  const picked = useRef(onStand);
  useEffect(() => { picked.current = onStand; });

  useEffect(() => {
    const day = nightfall(map);
    const beams = document.createElement("canvas");
    beams.className = "pl-beams";
    map.getCanvas().after(beams);
    let stopped = false;
    void loadMapLibre().then((maplibre) => {
      if (stopped) return;
      const draw = beamPainter(maplibre, map, beams, () => scene.current, lamp.current);
      map.addLayer({ id: "night-camera", type: "custom", renderingMode: "3d", render: (_, args) => draw(args.defaultProjectionData.mainMatrix) });
    });

    const place = (at: LngLat) => {
      const { study } = scene.current;
      if (!study) return null;
      const { x, y } = toMeters(study.grid, at.lng, at.lat), index = cellAt(study.grid, x, y);
      return index >= 0 && study.seen[index] !== NOT_PUBLIC ? { study, index, ...cellCenter(study.grid, index) } : null;
    };
    tapRef.current = (at) => {
      const spot = place(at);
      if (spot) picked.current({ ...toLngLat(spot.study.grid, spot.x, spot.y), name: placeName(spot.study.grid, spot.study, spot.index) });
      return Boolean(spot);
    };
    const hide = () => { scene.current.hover = null; if (tip.current) tip.current.hidden = true; map.triggerRepaint(); };
    const move = ({ lngLat, point }: { lngLat: LngLat; point: { x: number; y: number } }) => {
      const spot = map.isMoving() ? null : place(lngLat);
      if (!spot) { if (scene.current.hover) hide(); return; }
      // The same check a tap runs, so the number doesn't change once he stands there.
      const { seen } = checkSight(spot.study.walls, spot.x, spot.y);
      scene.current.hover = { at: { lng: lngLat.lng, lat: lngLat.lat }, seen };
      map.triggerRepaint();
      if (!tip.current) return;
      tip.current.hidden = false;
      tip.current.textContent = seen ? `${seen}% in view from here` : "Hidden from here";
      tip.current.style.transform = `translate(${point.x}px, ${point.y}px)`;
    };
    const canHover = window.matchMedia("(hover: hover)").matches;
    if (canHover) { map.on("mousemove", move); map.on("mouseout", hide); map.on("movestart", hide); }
    return () => {
      stopped = true;
      tapRef.current = null;
      beams.remove();
      if (canHover) { map.off("mousemove", move); map.off("mouseout", hide); map.off("movestart", hide); }
      if (map.style && map.getLayer("night-camera")) map.removeLayer("night-camera");
      day();
    };
  }, [map, tapRef]);
  useEffect(() => { if (map.style) lightUp(map, id); }, [map, id]);

  // Beams come down first, then the light spreads out over the streets.
  useEffect(() => {
    if (!study || !scores) return;
    const picture = document.createElement("canvas");
    paintLight(picture, study.grid.size, study.seen, scores);
    scene.current.began = performance.now();
    return spreadLight(map, picture, study, aboveGround(map)!);
  }, [map, study, scores]);

  // Someone already standing there has their own view of the map.
  const free = useRef(!stand);
  useEffect(() => { free.current = !stand; });
  useEffect(() => {
    if (!study || !spots.length || !free.current) return;
    // The light bar may have replaced a card since the map last made room.
    map.setPadding(viewPadding(true));
    fitSpots(map, study, spots, isPhone() ? { top: 90, bottom: 20, left: 24, right: 24 } : { top: 110, bottom: 20, left: 40, right: 60 }, isPhone() ? 45 : 52);
  }, [map, study, spots]);

  useEffect(() => {
    let markers: Marker[] = [], stopped = false;
    void loadMapLibre().then((maplibre) => {
      if (stopped) return;
      markers = spots.flatMap((spot, index) => {
        // He's standing on that one.
        if (index === chosen) return [];
        const button = document.createElement("button");
        button.type = "button";
        button.className = "pl-pin";
        button.textContent = String(index + 1);
        button.setAttribute("aria-label", `Stand at spot ${index + 1}: ${spot.name}`);
        button.addEventListener("click", (event) => { event.stopPropagation(); picked.current(spot); });
        return [new maplibre.Marker({ element: button }).setLngLat([spot.lng, spot.lat]).addTo(map)];
      });
    });
    return () => { stopped = true; for (const marker of markers) marker.remove(); };
  }, [map, spots, chosen]);

  const problem = lost ? PROBLEMS.failed : error && PROBLEMS[error];
  const step = progress(stage);
  return (
    <>
      <div ref={lamp} className="pl-lamp" hidden><span>{name}</span></div>
      <div ref={tip} className="pl-tip" hidden />
      <section className="pl-light" aria-label={`Where to see ${name}`}>
        <div className="pl-light-head">
          <h2><span>Where to see</span> <strong>{name}</strong></h2>
          <button type="button" className="pl-textbtn pl-about" onClick={onAbout}>About it</button>
          <button type="button" className="pl-round" onClick={onClose} aria-label="Turn off the light"><X size={22} strokeWidth={2.8} /></button>
        </div>
        {problem ? (
          <p className="pl-light-problem" role="alert">{problem} {(lost || error === "failed") && <button type="button" className="pl-textbtn" onClick={() => setAttempt((value) => value + 1)}>Try again</button>}</p>
        ) : !study ? (
          <div className="pl-light-wait" role="status"><p>{step.text}</p><div><i style={{ width: `${step.done * 100}%` }} /></div></div>
        ) : (
          <div className="pl-light-tools">
            <div className="pl-looks" role="group" aria-label="Kind of view">
              {LOOKS.map(({ key, name }) => <button key={key} type="button" aria-pressed={look === key} onClick={() => onLook(key)}>{!point && key === "whole" ? "Whole bridge" : name}</button>)}
            </div>
            {!spots.length ? <p>Nowhere good for this kind of view.</p>
              : stand ? <p className="pl-scale" aria-label="Map colors"><span>Hidden</span><i style={{ background: LIGHT_GRADIENT }} /><span>Best view</span></p>
                : <button type="button" className="pl-btn is-go" onClick={() => onStand(spots[0])}>Stand at the best spot</button>}
          </div>
        )}
      </section>
    </>
  );
}
