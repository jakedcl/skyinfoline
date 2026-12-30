"use client";

import { ArrowUp, Camera, CircleHelp, Compass, Crosshair, History, Minus, Move, Plus, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BuildingCard, type NextStop } from "@/components/play/building-card";
import { PlaceCard } from "@/components/play/place-card";
import { TimeBar } from "@/components/play/time-bar";
import { usePlaySelectionDetail } from "@/components/play/use-play-selection";
import { SkylineMap } from "@/components/skyline-map";
import type { AtlasPoint } from "@/lib/atlas";
import { loadAtlasPointsPayload } from "@/lib/atlas-client-data";
import { bridgePlaceId, bridges } from "@/lib/bridge-links";
import { complexes } from "@/lib/complex-links";
import { bridgePlace, complexPlace, complexPlaceId, type MapPlace } from "@/lib/map-places";
import { mapYear } from "@/lib/play-map";
import { eraColor, finishedYear, parseTimeYear, TIME_END, TIME_ERAS } from "@/lib/play-time";
import { drawRoofline, drawSkyline, massAt, Skyline, type Mass } from "@/lib/skyline-massing";
import {
  angleDifference, bearingTo, bestBearing, cameraFov, cameraPose, clamp, compassName, fittingFov, horizonAround, inNewYork, MAX_FOV,
  MIN_FOV, placeLabels, readView, screenX, screenY, SPOTS, streetBearing, wrap, type Frame, type LabelTarget, type Viewpoint,
} from "@/lib/skyline-view";

type SensorEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };
type Scene = { visible: Mass[]; from: Skyline | null; roofline: Float32Array; loading: boolean; failed: boolean };
type Quiz = {
  target: string;
  asked: string[];
  /** Found on the first try. */
  right: number;
  state: "asking" | "right" | "shown" | "done";
  /** The last wrong guess. `id` is null for a building outside the catalog. */
  wrong: { id: string | null; azimuth: number } | null;
  missed: boolean;
};

/** Where the home map's little person stands. A new object for every move. */
export type Stand = Viewpoint & {
  name: string;
  bearing: number;
  /** They took a step, so the old view stays until the new one is ready, and they keep facing the same way. */
  walked: boolean;
  /** Nothing in particular to face, so they turn to look down the street once it has loaded. */
  free?: boolean;
  /** Meters of clear street in each direction, when known. */
  open?: number[];
};
/** Runs the skyline inside a panel on the home map, which decides where to stand and what is chosen. */
export type StreetView = {
  stand: Stand;
  selectedId: string | null;
  year: number;
  /** Percent of the chosen building in view, once the map has worked it out. */
  seen: number | null;
  /** The chosen building's color, to match the map. */
  accent: string;
  onSelect: (id: string) => void;
  onTurn: (bearing: number, fov: number) => void;
  /** They turned to look down the street. */
  onFace: (bearing: number) => void;
  /** One stride forward, or back. */
  onWalk: (direction: 1 | -1, bearing: number) => void;
  head: (sight: string) => ReactNode;
};

const EMPTY: Scene = { visible: [], from: null, roofline: new Float32Array(0), loading: true, failed: false };
const RAD = Math.PI / 180;
/** Wide enough to take in both sides of a narrow street. */
const STREET_FOV = 95;
const ROUND = 5;
/** One year on screen while playing, as on the home map. */
const PLAY_TICK_MS = 110;
/** Hardly anything on today's skyline is older, so playing starts here. */
const PLAY_FROM = 1860;
const CONFETTI = Array.from({ length: 18 }, (_, index) => ({ turn: index * 137.5, far: 50 + index % 4 * 22, color: TIME_ERAS[index % 5].color }));
const TICKS = Array.from({ length: 24 }, (_, index) => index * 15);

/** Bridges and housing complexes, which have a name and year but no catalog page. */
const PLACES = new Map<string, MapPlace>([
  ...bridges.map((bridge): [string, MapPlace] => [bridgePlaceId(bridge.key), bridgePlace(bridge.key)!]),
  ...complexes.map((complex): [string, MapPlace] => [complexPlaceId(complex.key), complexPlace(complex.key)!]),
]);
/** Ranks places among catalog buildings when names compete for room. */
const PLACE_FAME = 14;

/** Some records are named only for their street, which doesn't say which building it is. */
function streetOnly(point: AtlasPoint) { return point.name === point.address && !/^\d/.test(point.name); }

function shortName(full: string) {
  const name = full.split(/,| \(/)[0];
  return name.length > 26 ? `${name.slice(0, 25).trimEnd()}…` : name;
}

let ruler: CanvasRenderingContext2D | null = null;
function labelWidth(text: string) {
  ruler ??= document.createElement("canvas").getContext("2d");
  if (!ruler) return text.length * 8 + 24;
  ruler.font = `800 14px ${getComputedStyle(document.body).fontFamily}`;
  return ruler.measureText(text).width + 24;
}

function calm() { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }

type Props = { initialQuery: Record<string, string | string[] | undefined>; street?: StreetView };

export function SkylineExplorer({ initialQuery, street }: Props) {
  const [initial] = useState(() => readView(initialQuery));
  const [ownView, setView] = useState<Viewpoint>(initial.view);
  const embedded = Boolean(street);
  const view = street?.stand ?? ownView;
  const [bearing, setBearing] = useState(street?.stand.bearing ?? initial.bearing);
  /** Where someone last landed, which sets the zoom until they change it. */
  const [arrival, setArrival] = useState(bearing);
  const [chosenFov, setFov] = useState(initial.fov);
  const [pitch, setPitch] = useState(initial.pitch);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [points, setPoints] = useState<AtlasPoint[]>([]);
  const [pointsFailed, setPointsFailed] = useState(false);
  const [scene, setScene] = useState<Scene>(EMPTY);
  const [ownSelectedId, setOwnSelectedId] = useState<string | null>(() => typeof initialQuery.sel === "string" ? initialQuery.sel : null);
  const selectedId = street ? street.selectedId : ownSelectedId;
  const [ownYear, setYear] = useState(() => parseTimeYear(typeof initialQuery.year === "string" ? initialQuery.year : null) ?? TIME_END);
  const year = street?.year ?? ownYear;
  const [timeOpen, setTimeOpen] = useState(!street && year < TIME_END);
  const [playing, setPlaying] = useState(false);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [plain, setPlain] = useState<number | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [camera, setCamera] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const { detail, failedId, retry } = usePlaySelectionDetail(!street && selectedId && !PLACES.has(selectedId) ? selectedId : null);

  const [stoodAt, setStoodAt] = useState(street?.stand);
  if (street && street.stand !== stoodAt) {
    setStoodAt(street.stand);
    setPlain(null);
    if (!street.stand.walked) {
      setScene(EMPTY);
      setBearing(street.stand.bearing);
      setArrival(street.stand.bearing);
      setFov(null);
      setPitch(null);
    }
  }

  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const skyline = useRef<Skyline | null>(null);
  const faceRef = useRef(street?.onFace);
  const glide = useRef(0);
  const nudge = useRef({ bearing: 0, pitch: 0 });
  const moves = useRef({ dx: 0, dy: 0, zoom: 1, at: null as number | null, request: 0 });
  /** Goes up with every move or new request, so a late answer can't undo a newer choice. */
  const placing = useRef(0);
  const opening = useRef(0);

  const base = size.height - (street ? 44 : size.width < 768 ? 216 : 200);
  const horizonNow = useMemo(() => horizonAround(view, points), [view, points]);
  // Start zoomed so the tallest tower ahead fills a good part of the sky, near or far, phone or desktop.
  const fitted = fittingFov(horizonNow, arrival, size.width, base * 0.45);
  const byId = useMemo(() => new Map(points.map((point) => [point.id, point])), [points]);
  /** How steeply the street panel has to look up to see the top of the chosen building, as height over distance. */
  const lookUp = useMemo(() => {
    if (!embedded || !selectedId) return 0;
    return scene.visible.reduce((most, mass) => mass.id === selectedId && !mass.kind ? Math.max(most, mass.mark.slope) : most, 0);
  }, [embedded, selectedId, scene]);
  const fov = chosenFov ?? (street ? Math.max(fitted, Math.min(80, size.width * lookUp / RAD / Math.max(1, base * 0.7))) : fitted);
  const frame = useMemo<Frame>(() => {
    const { width, height } = size;
    const scale = width / fov;
    // Until someone tilts the view, eye level sits just above the controls.
    // An open card covers the bottom of a phone, so the skyline moves up above it.
    const horizon = embedded && pitch === null ? Math.max(base, 90 + lookUp * scale / RAD) : !embedded && width < 768 && selectedId ? height * 0.44 - 14 : pitch === null ? base - (timeOpen && width < 768 ? 40 : 0) : height / 2 + Math.tan(pitch * RAD) * scale / RAD;
    return { width, height, bearing, horizon, scale };
  }, [size, base, fov, pitch, bearing, selectedId, timeOpen, embedded, lookUp]);
  const live = useRef({ frame, fov, camera });
  useLayoutEffect(() => { live.current = { frame, fov, camera }; });

  const colors = useMemo(() => new Map([
    ...points.map((point): [string, string] => { const year = finishedYear(point.year); return [point.id, year === null ? "#ffffff" : eraColor(year)]; }),
    ...[...PLACES.values()].map((place): [string, string] => [place.id, place.year === null ? "#ffffff" : eraColor(place.year)]),
  ]), [points]);
  const accent = street?.accent;
  const painted = useMemo(() => accent && selectedId ? new Map(colors).set(selectedId, accent) : colors, [colors, accent, selectedId]);
  const known = useCallback((id: string | null | undefined) => Boolean(id && (byId.has(id) || PLACES.has(id))), [byId]);
  const nameOf = (id: string) => byId.get(id)?.name ?? PLACES.get(id)?.name ?? "";

  const years = useMemo(() => new Map([
    ...points.map((point): [string, number | null] => [point.id, mapYear(point)]),
    ...[...PLACES.values()].map((place): [string, number | null] => [place.id, place.year]),
  ]), [points]);
  // As on the home map, buildings without a date are left out of past years.
  const stood = useCallback((id: string | null) => year >= TIME_END || (id !== null && (years.get(id) ?? Infinity) <= year), [year, years]);
  const stoodRef = useRef(stood);
  useLayoutEffect(() => { stoodRef.current = stood; });

  /** Catalog towers that can really be seen from here, not just ones in that direction. */
  const targets = useMemo(() => {
    const best = new Map<string, { mass: Mass; seen: number; clear: number; span: number }>();
    for (const mass of scene.visible) {
      if (!mass.id || !known(mass.id) || mass.kind === "cable") continue;
      const entry = best.get(mass.id);
      best.set(mass.id, {
        mass: entry && entry.mass.top > mass.top ? entry.mass : mass,
        seen: (entry?.seen ?? 0) + mass.seen,
        clear: Math.max(entry?.clear ?? 0, mass.clear),
        span: Math.max(entry?.span ?? 0, mass.right - mass.left),
      });
    }
    const shaped = [...best].flatMap(([id, { mass, seen, clear, span }]): LabelTarget[] => {
      if (seen < Math.min(0.2, span * 0.4) || clear < mass.top * 0.12 || mass.top < 0.006) return [];
      const name = byId.get(id)?.name ?? PLACES.get(id)!.name;
      return [{ id, azimuth: wrap(mass.mark.azimuth), slope: mass.mark.slope, text: shortName(name), shows: { wide: seen, high: clear }, score: Math.min(mass.top, 0.6) * (1 + (byId.get(id)?.fame ?? PLACE_FAME) / 2.5) }];
    });
    // A bridge is named at its towers, even where the deck passes higher overhead. Towers seen
    // far apart each get the name, so it is there whichever one is on screen.
    for (const mass of scene.visible) {
      if (!mass.id?.startsWith("bridge:") || mass.kind || mass.clear < mass.top * 0.12 || mass.top < 0.006) continue;
      const target = { id: mass.id, key: `${mass.id}@${wrap(mass.mark.azimuth).toFixed(1)}`, azimuth: wrap(mass.mark.azimuth), slope: mass.mark.slope, text: PLACES.get(mass.id)?.name ?? "", shows: { wide: mass.seen, high: mass.clear }, score: Math.min(mass.top, 0.6) * (1 + PLACE_FAME / 2.5) };
      const others = shaped.filter((other) => other.id === mass.id);
      const close = others.find((other) => !other.key || Math.abs(angleDifference(other.azimuth, target.azimuth)) < 25);
      if (!close) shaped.push(target);
      else if (!close.key || close.slope < target.slope) shaped[shaped.indexOf(close)] = target;
    }
    // Catalog buildings with no linked shape still get a name at their own spot and height.
    const from = scene.from;
    const loose = !from ? [] : points.flatMap((point): LabelTarget[] => {
      if (!point.roofFt || point.statusGroup !== "standing" || best.has(point.id) || !from.shapeless(point) || !stood(point.id)) return [];
      const at = from.standIn(point, point.roofFt * 0.3048);
      return at ? [{ id: point.id, azimuth: at.azimuth, slope: at.slope, text: shortName(point.name), score: Math.min(at.slope, 0.6) * (1 + point.fame / 2.5) }] : [];
    });
    return [...shaped, ...loose];
  }, [scene, byId, known, points, stood]);
  const labels = useMemo(() => {
    if (!size.width) return [];
    const phone = size.width < 700, scale = size.width / fov;
    // Name what stands out. Zooming in brings shorter buildings over the line, and a far-off
    // skyline is judged against its own tallest tower.
    const tallest = targets.reduce((most, target) => Math.max(most, target.slope), 0) * scale / RAD;
    const line = Math.min(phone ? 60 : 110, tallest * 0.45);
    const tall = targets.filter((target) => target.id === selectedId || (target.slope * scale / RAD > line && !(byId.has(target.id) && streetOnly(byId.get(target.id)!))));
    return placeLabels(tall, scale, phone ? 3 : 4, labelWidth, selectedId);
  }, [targets, size.width, fov, selectedId, byId]);
  const inView = labels.filter((label) => Math.abs(angleDifference(label.azimuth, bearing)) < fov / 2);

  const loadPoints = useCallback(() => {
    const load = () => loadAtlasPointsPayload().then((payload) => { setPoints(payload.points); setPointsFailed(false); });
    // One quiet second try before saying anything.
    load().catch(() => new Promise((resolve) => setTimeout(resolve, 2500)).then(load)).catch(() => setPointsFailed(true));
  }, []);
  useEffect(loadPoints, [loadPoints]);
  useEffect(() => {
    const online = () => { loadPoints(); skyline.current?.retry(); };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [loadPoints]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setSize({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const { walked = false, free = false, open } = view as Partial<Stand>;
    let ready = !walked && !free;
    const next = new Skyline(view, !calm() && !walked, () => {
      if (!ready && next.loading) return;
      if (!ready && free) {
        const { bearing, dense } = streetBearing(next.roofline, live.current.frame.bearing, open);
        setBearing(bearing);
        setArrival(bearing);
        if (dense) setFov(STREET_FOV);
        faceRef.current?.(bearing);
      }
      ready = true;
      setScene({ visible: next.visible, from: next, roofline: next.roofline, loading: next.loading, failed: next.failed });
    }, (id) => stoodRef.current(id));
    skyline.current = next;
    next.look(live.current.frame.bearing, live.current.fov);
    return () => next.stop();
  }, [view]);
  useEffect(() => { skyline.current?.look(bearing, fov); }, [view, bearing, fov]);
  useEffect(() => { skyline.current?.show(stood); }, [view, stood]);

  const running = playing && year < TIME_END;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setYear((value) => Math.min(TIME_END, value + 1)), PLAY_TICK_MS);
    return () => window.clearInterval(timer);
  }, [running]);

  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element || !frame.width) return;
    if (camera) { drawRoofline(element, scene.roofline, frame); return; }
    let request = 0;
    const draw = () => {
      const now = performance.now();
      const growing = skyline.current?.growing(now) ?? false;
      drawSkyline(element, scene.visible, frame, { colors: painted, active: selectedId, hover: quiz ? null : hoverId, now, rise: growing, windows: embedded });
      if (growing) request = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(request);
  }, [scene, frame, painted, selectedId, hoverId, camera, quiz, embedded]);

  // Keep the address shareable, without rewriting it on every frame of a drag.
  const moved = !street && (touched || view !== initial.view);
  useEffect(() => {
    if (!moved || running) return;
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      const set = (key: string, value: string | null) => { if (value === null) url.searchParams.delete(key); else url.searchParams.set(key, value); };
      set("lat", view.lat.toFixed(6));
      set("lng", view.lng.toFixed(6));
      set("bearing", bearing.toFixed(1));
      set("fov", chosenFov === null || camera ? null : chosenFov.toFixed(1));
      set("pitch", pitch === null || camera ? null : pitch.toFixed(1));
      set("sel", selectedId);
      set("year", year < TIME_END ? String(year) : null);
      window.history.replaceState(window.history.state, "", url);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [moved, view, bearing, chosenFov, pitch, camera, selectedId, year, running]);

  const turnTo = useCallback((goal: number) => {
    cancelAnimationFrame(glide.current);
    if (calm()) { setBearing(wrap(goal)); return; }
    const from = live.current.frame.bearing, by = angleDifference(goal, from), start = performance.now();
    const step = (now: number) => {
      const t = clamp((now - start) / 420, 0, 1);
      setBearing(wrap(from + by * (1 - (1 - t) ** 3)));
      if (t < 1) glide.current = requestAnimationFrame(step);
    };
    glide.current = requestAnimationFrame(step);
  }, []);
  useEffect(() => () => cancelAnimationFrame(glide.current), []);

  /** Applies everything since the last frame at once, however many touch events arrived. */
  const applyMoves = useCallback(() => {
    const { dx, dy, zoom, at } = moves.current;
    moves.current = { dx: 0, dy: 0, zoom: 1, at: null, request: 0 };
    const { frame, fov, camera } = live.current;
    if (!frame.width) return;
    let turn = -dx / frame.scale;
    if (zoom !== 1) {
      const next = clamp(fov * zoom, MIN_FOV, MAX_FOV);
      // Keep whatever is under the pointer or between the fingers where it is.
      if (at !== null && !camera) turn += (at - frame.width / 2) * (1 / frame.scale - next / frame.width);
      setFov(next);
    }
    if (camera) nudge.current.bearing += turn;
    if (turn) setBearing((value) => wrap(value + turn));
    if (!dy) return;
    const level = Math.atan((frame.horizon - frame.height / 2) * RAD / frame.scale) / RAD;
    const next = clamp(Math.atan((frame.horizon + dy - frame.height / 2) * RAD / frame.scale) / RAD, -15, 60);
    if (camera) nudge.current.pitch += next - level;
    setPitch(next);
  }, []);
  const pan = useCallback((dx: number, dy: number) => {
    moves.current.dx += dx;
    moves.current.dy += dy;
    moves.current.request ||= requestAnimationFrame(applyMoves);
  }, [applyMoves]);
  const zoom = useCallback((factor: number, at: number | null = null) => {
    setTouched(true);
    moves.current.zoom *= factor;
    moves.current.at = at;
    moves.current.request ||= requestAnimationFrame(applyMoves);
  }, [applyMoves]);
  useEffect(() => () => cancelAnimationFrame(moves.current.request), []);

  const turned = useRef(street?.onTurn);
  useEffect(() => { turned.current = street?.onTurn; faceRef.current = street?.onFace; });
  useEffect(() => { turned.current?.(bearing, fov); }, [bearing, fov]);
  // Choosing a building on the map turns the person toward it.
  const faced = useRef(selectedId);
  useEffect(() => {
    if (!embedded || faced.current === selectedId) return;
    const request = requestAnimationFrame(() => {
      faced.current = selectedId;
      const point = selectedId ? byId.get(selectedId) : undefined;
      if (point) turnTo(bearingTo(view, point.lng, point.lat));
    });
    return () => cancelAnimationFrame(request);
  }, [embedded, selectedId, byId, view, turnTo]);

  function setSelectedId(id: string | null) {
    if (!street) setOwnSelectedId(id);
    else if (id) street.onSelect(id);
  }

  function walk(direction: 1 | -1) {
    // Keep the zoom, so a step forward brings things closer.
    setFov(fov);
    street?.onWalk(direction, bearing);
  }

  function select(id: string, azimuth: number) {
    faced.current = id;
    setSelectedId(id);
    setPlain(null);
    setTouched(true);
    // Bring the tower out from the edge, or from behind its card.
    const x = screenX(frame, azimuth);
    if (street || frame.width < 768) turnTo(azimuth);
    else if (x < 100) turnTo(bearing - (100 - x) / frame.scale - 5);
    else if (x > frame.width - 480) turnTo(bearing + (x - frame.width + 480) / frame.scale);
  }

  function choose(mass: Mass | null) {
    // A tap on an unnamed shape counts for the shapeless catalog building standing at its spot and height.
    const loose = mass && !known(mass.id) ? targets.find((target) => {
      const middle = (mass.left + mass.right) / 2;
      return byId.has(target.id) && !scene.from?.shaped.has(target.id) &&
        Math.abs(angleDifference(target.azimuth, middle)) <= (mass.right - mass.left) / 2 && Math.abs(target.slope / mass.top - 1) < 0.12;
    }) : undefined;
    const id = loose?.id ?? (mass && known(mass.id) ? mass.id : null);
    if (quiz?.state === "asking") {
      if (!mass) return;
      if (id === quiz.target) setQuiz({ ...quiz, state: "right", right: quiz.right + (quiz.missed ? 0 : 1), wrong: null });
      else setQuiz({ ...quiz, missed: true, wrong: { id, azimuth: wrap(mass.mark.azimuth) } });
      return;
    }
    if (id && mass) select(id, (mass.left + mass.right) / 2);
    else setSelectedId(null);
    setPlain(mass && !id ? mass.height : null);
    setPlaying(false);
  }
  const chooseRef = useRef(choose);
  useEffect(() => { chooseRef.current = choose; });

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const fingers = new Map<number, { x: number; y: number }>();
    let travelled = 0, speed = 0, lastTime = 0, tilting = false;
    const local = (event: MouseEvent) => {
      const rect = element.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    const down = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      cancelAnimationFrame(glide.current);
      if (!fingers.size) { travelled = 0; speed = 0; tilting = false; }
      fingers.set(event.pointerId, local(event));
      lastTime = event.timeStamp;
    };
    const move = (event: PointerEvent) => {
      const at = local(event), before = fingers.get(event.pointerId);
      if (!before) {
        if (event.pointerType === "mouse") setHoverId(massAt(skylineNow(), live.current.frame, at.x, at.y)?.id ?? null);
        return;
      }
      if (fingers.size === 2) {
        const was = spread();
        fingers.set(event.pointerId, at);
        travelled = 100;
        const [a, b] = [...fingers.values()];
        zoom(was / Math.max(spread(), 1), (a.x + b.x) / 2);
        return;
      }
      const dx = at.x - before.x, dy = at.y - before.y;
      travelled += Math.hypot(dx, dy);
      fingers.set(event.pointerId, at);
      if (travelled < 6) return;
      if (!element.hasPointerCapture(event.pointerId)) { element.setPointerCapture(event.pointerId); element.classList.add("is-dragging"); setHoverId(null); setTouched(true); }
      // Sideways drags stay level. Tilting starts only once a drag is clearly up or down.
      if (Math.abs(dy) > Math.abs(dx) * 2 && Math.abs(dy) > 2) tilting = true;
      pan(dx, tilting ? dy : 0);
      const elapsed = Math.max(event.timeStamp - lastTime, 1);
      speed = speed * 0.6 + dx / elapsed * 0.4;
      lastTime = event.timeStamp;
    };
    const up = (event: PointerEvent) => {
      if (!fingers.delete(event.pointerId)) return;
      element.classList.remove("is-dragging");
      if (event.type === "pointercancel" || fingers.size) return;
      if (travelled < 6) {
        if (!(event.target as Element).closest("button")) {
          const at = local(event);
          chooseRef.current(massAt(skylineNow(), live.current.frame, at.x, at.y, event.pointerType === "mouse" ? 1 : 7));
        }
        return;
      }
      if (live.current.camera || calm() || event.timeStamp - lastTime > 60 || Math.abs(speed) < 0.1) return;
      let previous = performance.now();
      const coast = (now: number) => {
        const elapsed = Math.min(now - previous, 40);
        previous = now;
        speed *= Math.exp(-elapsed / 260);
        pan(speed * elapsed, 0);
        if (Math.abs(speed) > 0.02) glide.current = requestAnimationFrame(coast);
      };
      glide.current = requestAnimationFrame(coast);
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      setTouched(true);
      if (!event.ctrlKey && Math.abs(event.deltaX) > Math.abs(event.deltaY)) pan(-event.deltaX, 0);
      else zoom(Math.exp(clamp(event.deltaY, -60, 60) * (event.ctrlKey ? 0.01 : 0.002)), local(event).x);
    };
    const skylineNow = () => skyline.current?.visible ?? [];
    const leave = () => setHoverId(null);
    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", up);
    element.addEventListener("pointerleave", leave);
    element.addEventListener("wheel", wheel, { passive: false });
    return () => {
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", up);
      element.removeEventListener("pointerleave", leave);
      element.removeEventListener("wheel", wheel);
    };
  }, [pan, zoom]);

  // The phone steers while the camera is on. Dragging adds a correction on top.
  useEffect(() => {
    if (!camera) return;
    const smooth = { bearing: null as number | null, pitch: 0 };
    let absolute = false;
    const turn = (event: Event) => {
      const sensor = event as SensorEvent;
      if (event.type === "deviceorientationabsolute") absolute = true;
      else if (absolute) return;
      const pose = cameraPose({
        alpha: sensor.alpha, beta: sensor.beta, gamma: sensor.gamma,
        absolute: event.type === "deviceorientationabsolute" || sensor.absolute, compass: sensor.webkitCompassHeading,
      });
      if (!pose) return;
      smooth.bearing = smooth.bearing === null ? pose.bearing : wrap(smooth.bearing + angleDifference(pose.bearing, smooth.bearing) * 0.18);
      smooth.pitch += (pose.pitch - smooth.pitch) * 0.18;
      setTracking(true);
      setBearing(wrap(smooth.bearing + nudge.current.bearing));
      setPitch(clamp(smooth.pitch + nudge.current.pitch, -40, 70));
    };
    window.addEventListener("deviceorientationabsolute", turn);
    window.addEventListener("deviceorientation", turn);
    return () => {
      window.removeEventListener("deviceorientationabsolute", turn);
      window.removeEventListener("deviceorientation", turn);
    };
  }, [camera]);
  useEffect(() => () => { opening.current++; stream.current?.getTracks().forEach((track) => track.stop()); }, []);
  // Phones pause the picture when someone switches apps.
  useEffect(() => {
    const back = () => { if (!document.hidden && stream.current) void video.current?.play().catch(() => {}); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);

  function goTo(next: Viewpoint, facing?: number) {
    placing.current++;
    cancelAnimationFrame(glide.current);
    setView(next);
    setScene(EMPTY);
    setSelectedId(null);
    setPlain(null);
    setNotice(null);
    setQuiz(null);
    setTouched(true);
    if (camera || live.current.camera) return;
    const toward = facing ?? bestBearing(horizonAround(next, points), bearing);
    setBearing(toward);
    setArrival(toward);
    setFov(null);
    setPitch(null);
  }
  const goToRef = useRef(goTo);
  useEffect(() => { goToRef.current = goTo; });

  function locate() {
    if (!navigator.geolocation) { setNotice("This browser can't share your location."); return; }
    const request = ++placing.current;
    setNotice("Finding you…");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (request !== placing.current) return;
      const here = { lng: coords.longitude, lat: coords.latitude };
      if (inNewYork(here)) goToRef.current(here);
      else setNotice("You're outside New York City. Pick a place on the map instead.");
    }, (error) => {
      if (request !== placing.current) return;
      setNotice(error.code === error.PERMISSION_DENIED
        ? "Location is turned off for this site. Pick a place on the map instead."
        : "We couldn't find you. Pick a place on the map instead.");
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 });
  }

  async function openCamera() {
    setNotice(null);
    const request = ++opening.current;
    if (!navigator.mediaDevices?.getUserMedia) { setNotice("This browser can't open the camera here."); return; }
    // iPhones only grant motion access from inside the tap itself.
    const orientation = typeof DeviceOrientationEvent === "undefined" ? null : DeviceOrientationEvent as typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };
    void orientation?.requestPermission?.().catch(() => {});
    try {
      const opened = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      // Someone who left or tapped twice shouldn't be left with the camera running.
      if (request !== opening.current) { opened.getTracks().forEach((track) => track.stop()); return; }
      stream.current = opened;
      opened.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (stream.current === opened) { closeCamera(); setNotice("The camera stopped. Open it again to keep going."); }
      });
      nudge.current = { bearing: 0, pitch: 0 };
      setQuiz(null);
      closeTime();
      setMapOpen(false);
      setSelectedId(null);
      setTracking(false);
      setPitch(0);
      setCamera(true);
      if (video.current) { video.current.srcObject = opened; void video.current.play().catch(() => {}); }
      locate();
    } catch (error) {
      if (request !== opening.current) return;
      const name = error instanceof DOMException ? error.name : "";
      setNotice(name === "NotAllowedError" ? "Camera access is off. Allow it in your browser settings to use this."
        : name === "NotFoundError" ? "We couldn't find a camera on this device."
        : "The camera didn't open. Another app may be using it.");
    }
  }
  function closeCamera() {
    opening.current++;
    placing.current++;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setCamera(false);
    setNotice(null);
    setArrival(live.current.frame.bearing);
    setPitch(null);
    setFov(null);
  }

  function openTime() {
    setQuiz(null); setSelectedId(null); setPlain(null); setNotice(null); setMapOpen(false); setTouched(true);
    setTimeOpen(true);
    setYear(PLAY_FROM);
    setPlaying(true);
  }
  function closeTime() { setPlaying(false); setTimeOpen(false); setYear(TIME_END); }

  function findSkyline() {
    const toward = bestBearing(horizonNow, null);
    setTouched(true);
    setPitch(null);
    turnTo(toward);
  }

  function ask(previous: Quiz | null) {
    const asked = previous?.asked ?? [];
    // Towers on screen first, then the closest ones off to the side.
    // Only ones with enough showing to tap.
    const fresh = labels.filter(({ id, shows }) => !asked.includes(id) && shows && shows.wide * frame.scale > 14 && shows.high * frame.scale / RAD > 18);
    const near = fresh.filter((label) => Math.abs(angleDifference(label.azimuth, bearing)) < fov * 0.45);
    const from = near.length ? near : fresh.sort((a, b) => Math.abs(angleDifference(a.azimuth, bearing)) - Math.abs(angleDifference(b.azimuth, bearing))).slice(0, 3);
    if (!from.length) {
      if (previous) setQuiz({ ...previous, state: "done", wrong: null });
      else setNotice("There aren't enough towers here for a quiz. Try another spot.");
      return;
    }
    const target = from[Math.floor(Math.random() * from.length)].id;
    setSelectedId(null); setPlain(null); setNotice(null); setMapOpen(false); setTouched(true);
    setQuiz({ target, asked: [...asked, target], right: previous?.right ?? 0, state: "asking", wrong: null, missed: false });
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (street && (event.key === "ArrowUp" || event.key === "ArrowDown")) { event.preventDefault(); walk(event.key === "ArrowUp" ? 1 : -1); return; }
    if (street && event.key === "Escape") return;
    if (event.key === "Escape") { if (quiz) setQuiz(null); else { setSelectedId(null); setPlain(null); } return; }
    const step = fov / 5;
    if (event.key === "ArrowLeft") turnTo(bearing - step);
    else if (event.key === "ArrowRight") turnTo(bearing + step);
    else if (event.key === "ArrowUp") pan(0, 30);
    else if (event.key === "ArrowDown") pan(0, -30);
    else if (event.key === "+" || event.key === "=") zoom(1 / 1.25);
    else if (event.key === "-") zoom(1.25);
    else return;
    event.preventDefault();
    setTouched(true);
  }

  const selected = selectedId ? byId.get(selectedId) ?? null : null;
  const place = selectedId ? PLACES.get(selectedId) ?? null : null;
  const spot = SPOTS.find((item) => item.view === view || (item.view.lat.toFixed(4) === view.lat.toFixed(4) && item.view.lng.toFixed(4) === view.lng.toFixed(4)));
  const quizName = quiz ? nameOf(quiz.target) : "";
  const quizPhoto = quiz ? byId.get(quiz.target)?.photoUrl : null;
  const nearest = (id: string, azimuth: number) => targets.filter((target) => target.id === id)
    .sort((a, b) => Math.abs(angleDifference(a.azimuth, azimuth)) - Math.abs(angleDifference(b.azimuth, azimuth)))[0] as LabelTarget | undefined;
  const hovered = !quiz && hoverId && !labels.some((label) => label.id === hoverId) ? targets.find((target) => target.id === hoverId) : undefined;
  const quizTarget = quiz ? nearest(quiz.target, bearing) : undefined;
  const wrongTarget = quiz?.wrong?.id ? nearest(quiz.wrong.id, quiz.wrong.azimuth) : undefined;
  // A wrong guess gets its own name, so every try teaches you one.
  const shownLabels = quiz
    ? [quiz.state === "asking" ? wrongTarget : quizTarget].flatMap((target) => target ? [{ ...target, lift: 14, width: 0 }] : [])
    : hovered ? [...labels, { ...hovered, lift: 14, width: 0 }] : labels;
  let hint = "";
  if (quiz?.state === "asking" && quizTarget) {
    const off = angleDifference(quizTarget.azimuth, bearing);
    if (Math.abs(off) > fov / 2) hint = `Turn ${off < 0 ? "left" : "right"} to find it.`;
    else if (quiz.wrong) hint = `Look further ${angleDifference(quizTarget.azimuth, quiz.wrong.azimuth) < 0 ? "left" : "right"}.`;
  }
  const wrongName = quiz?.wrong && (quiz.wrong.id ? `That's ${nameOf(quiz.wrong.id)}.` : "That one isn't in our catalog.");

  /** The next named tower to the right, so a card can lead along the skyline. */
  const along = ((): NextStop | null => {
    const from = selectedId ? labels.find((label) => label.id === selectedId) : undefined;
    if (!from) return null;
    const [first] = labels.filter((label) => label.id !== from.id && byId.has(label.id)).sort((a, b) => wrap(a.azimuth - from.azimuth) - wrap(b.azimuth - from.azimuth));
    return first ? { point: byId.get(first.id)!, meters: 0, label: "Next along", note: "To the right on the skyline" } : null;
  })();
  // True when nearby walls fill most of the view.
  const blocked = useMemo(() => {
    if (!scene.roofline.length || !size.width) return false;
    // Roofs this high run off the top of the screen.
    const tall = base * 0.9 / (size.width / fov) * RAD;
    let walls = 0;
    for (let step = 0; step < 40; step++) if (scene.roofline[Math.floor(wrap(bearing + (step / 39 - 0.5) * fov) / 360 * scene.roofline.length)] > tall) walls++;
    return walls > (embedded ? 38 : 24);
  }, [scene, bearing, fov, base, size.width, embedded]);
  const ready = points.length > 0 && !scene.loading;

  const spots = (
    <div className="sv-spots" role="group" aria-label="Places to stand">
      {SPOTS.map((item) => (
        <button type="button" key={item.name} aria-pressed={spot === item} onClick={() => { goTo(item.view, item.bearing); setMapOpen(false); }}>{item.name}</button>
      ))}
    </div>
  );

  const compass = (
    <div className="sv-compass" aria-hidden="true">
      {TICKS.map((tick) => {
        const x = screenX(frame, tick);
        if (!frame.width || x < 0 || x > frame.width) return null;
        return <span key={tick} className={tick % 45 ? undefined : "is-name"} style={{ transform: `translateX(${x}px)` }}>{tick % 45 ? "" : compassName(tick)}</span>;
      })}
    </div>
  );
  const stageView = (
    <div
      className="sv-stage" ref={stage} tabIndex={0} role="group" onKeyDown={onKeyDown}
      aria-label={street ? "Street view. Use left and right to look around, up and down to walk, and plus or minus to zoom." : "Skyline. Use the arrow keys to look around, and plus or minus to zoom."}
      style={{ ["--horizon" as string]: `${frame.horizon}px` }}
      data-hot={known(hoverId) ? "" : undefined}
    >
      <video
        ref={video} autoPlay playsInline muted hidden={!camera} aria-label="Live camera view"
        onLoadedMetadata={(event) => setFov(clamp(cameraFov(event.currentTarget.videoWidth, event.currentTarget.videoHeight, size.width, size.height), MIN_FOV, MAX_FOV))}
      />
      <canvas ref={canvas} aria-hidden="true" />
      {shownLabels.map((label) => {
        const x = screenX(frame, label.azimuth);
        // Names stay clear of the compass. The chosen tower keeps its name even when its top is out of sight.
        const highest = label.lift + 66, top = screenY(frame, label.slope);
        if (x < -140 || x > frame.width + 140 || (top < highest && label.id !== selectedId && !quiz)) return null;
        const y = Math.max(top, highest);
        return (
          <div className="sv-label" key={label.key ?? label.id} style={{ transform: `translate(${x}px, ${y}px)`, ["--lift" as string]: `${label.lift}px` }}>
            <button
              type="button" className={label.id === selectedId || label.id === hoverId || (quiz && quiz.state !== "asking") ? "is-on" : undefined}
              onClick={() => { if (quiz?.state !== "asking") select(label.id, label.azimuth); }}
              onFocus={(event) => { if (event.currentTarget.matches(":focus-visible") && (x < 60 || x > frame.width - 60)) turnTo(label.azimuth); }}
            >{label.text}</button>
            {quiz?.state === "right" && CONFETTI.map((piece) => (
              <i key={piece.turn} className="sv-confetti" aria-hidden="true" style={{ background: piece.color, ["--turn" as string]: `${piece.turn}deg`, ["--far" as string]: `${piece.far}px` }} />
            ))}
          </div>
        );
      })}
    </div>
  );
  const messages = (
    <div className="sv-messages" aria-live="polite">
      {quiz && quizName && (
        <div className={`sv-quiz${quiz.state === "right" ? " is-right" : ""}`}>
          {quiz.state !== "done" && quizPhoto && <Image key={quiz.target} src={quizPhoto} alt="" width={72} height={72} unoptimized />}
          <p>
            {quiz.state === "asking" && <>Tap <strong>{quizName}</strong></>}
            {quiz.state === "right" && <><strong>That&apos;s it!</strong> {quizName}</>}
            {quiz.state === "shown" && <>Here it is: <strong>{quizName}</strong></>}
            {quiz.state === "done" && <><strong>{quiz.right} of {quiz.asked.length}</strong> found on the first try.</>}
            {(wrongName || hint) && <small className={wrongName ? "is-wrong" : undefined}>{[wrongName, hint].filter(Boolean).join(" ")}</small>}
          </p>
          <div>
            {quiz.state !== "done" && <span>{quiz.asked.length} of {ROUND}</span>}
            {quiz.state === "asking" && <button type="button" onClick={() => { if (quizTarget) turnTo(quizTarget.azimuth); setQuiz({ ...quiz, state: "shown", wrong: null, missed: true }); }}>Show me</button>}
            {(quiz.state === "right" || quiz.state === "shown") && (quiz.asked.length < ROUND
              ? <button type="button" className="is-next" onClick={() => ask(quiz)}>Next one</button>
              : <button type="button" className="is-next" onClick={() => setQuiz({ ...quiz, state: "done", wrong: null })}>See score</button>)}
            {quiz.state === "done" && <button type="button" className="is-next" onClick={() => ask(null)}>Play again</button>}
            <button type="button" onClick={() => setQuiz(null)}>{quiz.state === "done" ? "Done" : "Stop"}</button>
          </div>
        </div>
      )}
      {notice && <p className="sv-notice">{notice}<button type="button" onClick={() => setNotice(null)} aria-label="Dismiss"><X size={18} strokeWidth={2.8} /></button></p>}
      {plain !== null && <p className="sv-notice">No page for this one yet. It&apos;s about {(Math.round(plain * 3.281 / 5) * 5).toLocaleString("en-US")} ft tall.<button type="button" onClick={() => setPlain(null)} aria-label="Dismiss"><X size={18} strokeWidth={2.8} /></button></p>}
      {pointsFailed && <p className="sv-notice">Building names didn&apos;t load.<button type="button" className="is-text" onClick={loadPoints}>Try again</button></p>}
      {!pointsFailed && scene.failed && !scene.loading && <p className="sv-notice">Some buildings didn&apos;t load.<button type="button" className="is-text" onClick={() => skyline.current?.retry()}>Try again</button></p>}
      {!pointsFailed && !scene.failed && scene.loading && scene.visible.every((mass) => mass.id?.startsWith("bridge:")) && <p className="sv-notice">Building the skyline…</p>}
      {ready && !scene.failed && !quiz && !notice && !timeOpen && !mapOpen && blocked && !camera && <p className="sv-notice">You&apos;re right up against a building.{street ? " Turn around or walk on." : <button type="button" className="is-text" onClick={() => setMapOpen(true)}>Move</button>}</p>}
      {ready && !scene.failed && !quiz && !notice && !timeOpen && !blocked && !inView.length && !camera && <p className="sv-notice">No tall towers this way.<button type="button" className="is-text" onClick={findSkyline}><Compass size={18} strokeWidth={2.6} aria-hidden="true" /> Face the skyline</button></p>}
      {camera && !notice && <p className="sv-notice">{tracking ? "Names off? Drag the yellow line onto the real rooftops." : "Drag until the yellow line matches the real rooftops. Pinch to resize it."}</p>}
    </div>
  );

  if (street) {
    const name = selectedId ? shortName(nameOf(selectedId)) : "", own = scene.visible.some((mass) => mass.id === selectedId);
    const blocker = selectedId && !scene.loading && !own ? scene.from?.hiddenBy(selectedId) : null;
    const sight = !name ? "Tap a building to meet it"
      : street.seen ? `${street.seen}% of ${name} in view`
        : own ? `${name} is in view`
          : blocker ? `${name} is hidden behind ${known(blocker.id) ? shortName(nameOf(blocker.id!)) : "another building"}`
            : street.seen === 0 ? `${name} is hidden from here` : name;
    return (
      <div className="sv-street">
        {street.head(sight)}
        <div className="sv-street-view">
          {stageView}
          {compass}
          {messages}
          <Link className="sv-more" href={`/skyline-view?${new URLSearchParams({ lat: view.lat.toFixed(5), lng: view.lng.toFixed(5), bearing: String(Math.round(bearing)) })}`}>Quiz &amp; camera</Link>
          <div className="sv-steps">
            <button type="button" className="pl-round" onClick={() => walk(1)} aria-label="Walk forward"><ArrowUp size={26} strokeWidth={3} /></button>
          </div>
          <div className="sv-zoom">
            <button type="button" className="pl-round" onClick={() => zoom(1.35)} aria-label="See more of the street"><Minus size={22} strokeWidth={2.8} /></button>
            <button type="button" className="pl-round" onClick={() => zoom(1 / 1.35)} aria-label="Look closer"><Plus size={22} strokeWidth={2.8} /></button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`sv-page${camera ? " is-camera" : ""}${mapOpen ? " is-choosing" : ""}${selected || place ? " has-card" : ""}${quiz ? " is-quiz" : ""}${timeOpen ? " is-time" : ""}`}>
      {stageView}
      {compass}

      <div className="sv-title">
        <h1>Skyline View</h1>
        <p>{camera ? "Point your phone at the skyline." : "Drag to look around. Tap a building to meet it."}</p>
      </div>

      {messages}

      {selected && (
        <BuildingCard
          point={selected} detail={detail?.id === selectedId ? detail : null} failed={failedId === selectedId} next={along} back=""
          onNext={(id) => { const label = labels.find((item) => item.id === id); if (label) select(id, label.azimuth); }} onRetry={retry} onClose={() => { setSelectedId(null); stage.current?.focus({ preventScroll: true }); }}
        />
      )}

      {place && <PlaceCard place={place} onClose={() => { setSelectedId(null); stage.current?.focus({ preventScroll: true }); }} />}

      {timeOpen && (
        <div className="sv-time">
          <button type="button" className="pl-btn is-go" onClick={closeTime}><X size={20} strokeWidth={2.8} aria-hidden="true" /> Back to today</button>
          <TimeBar
            year={year} playing={running}
            countLabel={year >= TIME_END ? "Press play to watch it grow" : "Buildings still here, with known dates"}
            onYear={(value) => { setPlaying(false); setSelectedId(null); setYear(value); }}
            onPlay={() => { if (running) { setPlaying(false); return; } setSelectedId(null); if (year >= TIME_END) setYear(PLAY_FROM); setPlaying(true); }}
          />
        </div>
      )}

      <div className="sv-deck" hidden={timeOpen}>
        <div className="sv-place">
          <SkylineMap view={view} bearing={bearing} fov={fov} open={mapOpen} onMove={(next) => { if (inNewYork(next)) goTo(next); else setNotice("That's outside the area we cover."); }} />
          {mapOpen ? (
            <div className="sv-place-tools">
              <p>Tap where you want to stand</p>
              <button type="button" className="pl-btn" onClick={locate}><Crosshair size={20} strokeWidth={2.6} aria-hidden="true" /> My location</button>
              <button type="button" className="pl-btn is-go" onClick={() => setMapOpen(false)}>Look from here</button>
            </div>
          ) : (
            <button type="button" className="sv-place-open" onClick={() => setMapOpen(true)}><Move size={16} strokeWidth={2.8} aria-hidden="true" /> Move<span className="sr-only"> where you stand</span></button>
          )}
        </div>
        <div className="sv-choices">
          {spots}
          <ul className="sv-ages" aria-label="Building colors by year finished">
            {TIME_ERAS.map((era) => <li key={era.label}><i style={{ background: era.color }} />{era.label}</li>)}
            <li><i style={{ background: "#fff" }} />Year unknown</li>
          </ul>
          <p className="sv-fine">Shapes come from city footprint and height records. Bridge cables are sketched in. Hills, trees and some spires are missing.</p>
        </div>
        <div className="sv-tools">
          {camera
            ? <button type="button" className="pl-btn is-go" onClick={closeCamera}><X size={20} strokeWidth={2.8} aria-hidden="true" /> Close camera</button>
            : <>
              <button type="button" className="pl-btn sv-camera" onClick={openCamera}><Camera size={20} strokeWidth={2.6} aria-hidden="true" /> Camera</button>
              <button type="button" className="pl-btn is-go" onClick={() => ask(null)} disabled={!ready}><CircleHelp size={20} strokeWidth={2.6} aria-hidden="true" /> Quiz me</button>
              <button type="button" className="pl-btn" onClick={openTime} disabled={!ready}><History size={20} strokeWidth={2.6} aria-hidden="true" /> Watch it grow</button>
            </>}
          <div className="sv-zoom">
            <button type="button" className="pl-round" onClick={() => zoom(1.35)} aria-label="Zoom out"><Minus size={24} strokeWidth={2.8} /></button>
            <button type="button" className="pl-round" onClick={() => zoom(1 / 1.35)} aria-label="Zoom in"><Plus size={24} strokeWidth={2.8} /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
