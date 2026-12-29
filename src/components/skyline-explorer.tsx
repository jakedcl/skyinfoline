"use client";

import { Camera, CircleHelp, Crosshair, Minus, Move, Plus, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BuildingCard } from "@/components/play/building-card";
import { usePlaySelectionDetail } from "@/components/play/use-play-selection";
import { SkylineMap } from "@/components/skyline-map";
import type { AtlasPoint } from "@/lib/atlas";
import { loadAtlasPointsPayload } from "@/lib/atlas-client-data";
import { eraColor, finishedYear, TIME_ERAS } from "@/lib/play-time";
import { drawRoofline, drawSkyline, massAt, Skyline, type Mass } from "@/lib/skyline-massing";
import {
  angleDifference, cameraFov, cameraPose, clamp, compassName, inNewYork, MAX_FOV, MIN_FOV, placeLabels, readView,
  screenX, screenY, SPOTS, wrap, type Frame, type LabelTarget, type Viewpoint,
} from "@/lib/skyline-view";

type SensorEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };
type Scene = { visible: Mass[]; roofline: Float32Array; loading: boolean; failed: boolean };
type Quiz = { target: string; right: number; asked: string[]; state: "asking" | "right" | "shown"; wrong: string | null };

const EMPTY: Scene = { visible: [], roofline: new Float32Array(0), loading: true, failed: false };
const RAD = Math.PI / 180;
const TICKS = Array.from({ length: 24 }, (_, index) => index * 15);

/** Some records are named only for their street, which doesn't say which building it is. */
function streetOnly(point: AtlasPoint) { return point.name === point.address && !/^\d/.test(point.name); }

function shortName(point: AtlasPoint) {
  const name = point.name.split(/,| \(/)[0];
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

export function SkylineExplorer({ initialQuery }: { initialQuery: Record<string, string | string[] | undefined> }) {
  const [initial] = useState(() => readView(initialQuery));
  const [view, setView] = useState<Viewpoint>(initial.view);
  const [bearing, setBearing] = useState(initial.bearing);
  const [chosenFov, setFov] = useState(initial.fov);
  const [pitch, setPitch] = useState(initial.pitch);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [points, setPoints] = useState<AtlasPoint[]>([]);
  const [pointsFailed, setPointsFailed] = useState(false);
  const [scene, setScene] = useState<Scene>(EMPTY);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [plain, setPlain] = useState<number | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [camera, setCamera] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const { detail, failedId, retry } = usePlaySelectionDetail(selectedId);

  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const skyline = useRef<Skyline | null>(null);
  const glide = useRef(0);
  const nudge = useRef({ bearing: 0, pitch: 0 });

  // A phone shows a narrower slice, so towers stay big enough to tap.
  const fov = chosenFov ?? (size.width && size.width < 700 ? 42 : 64);
  const frame = useMemo<Frame>(() => {
    const { width, height } = size;
    const scale = width / fov;
    // Until someone tilts the view, eye level sits just above the controls.
    // An open card covers the bottom of a phone, so the skyline moves up above it.
    const horizon = width < 768 && selectedId ? height * 0.44 - 14 : pitch === null ? height - (width < 768 ? 216 : 200) : height / 2 + Math.tan(pitch * RAD) * scale / RAD;
    return { width, height, bearing, horizon, scale };
  }, [size, fov, pitch, bearing, selectedId]);
  const live = useRef({ frame, fov, camera });
  useLayoutEffect(() => { live.current = { frame, fov, camera }; });

  const byId = useMemo(() => new Map(points.map((point) => [point.id, point])), [points]);
  const colors = useMemo(() => new Map(points.flatMap((point): [string, string][] => {
    const year = finishedYear(point.year);
    return [[point.id, year === null ? "#ffffff" : eraColor(year)]];
  })), [points]);

  /** Catalog towers that can really be seen from here, not just ones in that direction. */
  const targets = useMemo(() => {
    const best = new Map<string, { mass: Mass; seen: number; span: number }>();
    for (const mass of scene.visible) {
      if (!mass.id || !byId.has(mass.id)) continue;
      const entry = best.get(mass.id);
      const seen = (entry?.seen ?? 0) + mass.seen;
      const span = Math.max(entry?.span ?? 0, mass.right - mass.left);
      best.set(mass.id, { mass: entry && entry.mass.top > mass.top ? entry.mass : mass, seen, span });
    }
    return [...best].flatMap(([id, { mass, seen, span }]): LabelTarget[] => {
      if (seen < Math.min(0.2, span * 0.4) || mass.top < 0.006) return [];
      const point = byId.get(id)!;
      return [{ id, azimuth: wrap((mass.left + mass.right) / 2), slope: mass.top, text: shortName(point), score: Math.min(mass.top, 0.6) * (1 + point.fame / 2.5) }];
    });
  }, [scene, byId]);
  const labels = useMemo(() => {
    if (!size.width) return [];
    const phone = size.width < 700, scale = size.width / fov;
    // Name what stands out. Zooming in brings shorter buildings over the line, and a far-off
    // skyline is judged against its own tallest tower.
    const tallest = targets.reduce((most, target) => Math.max(most, target.slope), 0) * scale / RAD;
    const line = Math.min(phone ? 60 : 110, tallest * 0.45);
    const tall = targets.filter((target) => target.id === selectedId || (target.slope * scale / RAD > line && !streetOnly(byId.get(target.id)!)));
    return placeLabels(tall, scale, phone ? 3 : 4, labelWidth, selectedId);
  }, [targets, size.width, fov, selectedId, byId]);
  const inView = labels.filter((label) => Math.abs(angleDifference(label.azimuth, bearing)) < fov / 2);

  const loadPoints = useCallback(() => {
    loadAtlasPointsPayload().then((payload) => { setPoints(payload.points); setPointsFailed(false); }).catch(() => setPointsFailed(true));
  }, []);
  useEffect(loadPoints, [loadPoints]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setSize({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const next = new Skyline(view, !calm(), () => {
      setScene({ visible: next.visible, roofline: next.roofline, loading: next.loading, failed: next.failed });
    });
    skyline.current = next;
    next.look(live.current.frame.bearing, live.current.fov);
    return () => next.stop();
  }, [view]);
  useEffect(() => { skyline.current?.look(bearing, fov); }, [view, bearing, fov]);

  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element || !frame.width) return;
    if (camera) { drawRoofline(element, scene.roofline, frame); return; }
    let request = 0;
    const draw = () => {
      const now = performance.now();
      const growing = skyline.current?.growing(now) ?? false;
      drawSkyline(element, scene.visible, frame, { colors, active: selectedId, hover: quiz ? null : hoverId, now, rise: growing });
      if (growing) request = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(request);
  }, [scene, frame, colors, selectedId, hoverId, camera, quiz]);

  // Keep the address shareable, without rewriting it on every frame of a drag.
  const moved = touched || view !== initial.view;
  useEffect(() => {
    if (!moved) return;
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      const set = (key: string, value: string | null) => { if (value === null) url.searchParams.delete(key); else url.searchParams.set(key, value); };
      set("lat", view.lat.toFixed(6));
      set("lng", view.lng.toFixed(6));
      set("bearing", bearing.toFixed(1));
      set("fov", chosenFov === null || camera ? null : chosenFov.toFixed(1));
      set("pitch", pitch === null || camera ? null : pitch.toFixed(1));
      window.history.replaceState(window.history.state, "", url);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [moved, view, bearing, chosenFov, pitch, camera]);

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

  const pan = useCallback((dx: number, dy: number) => {
    const { frame, camera } = live.current;
    const turn = -dx / frame.scale;
    if (camera) nudge.current.bearing += turn;
    setBearing((value) => wrap(value + turn));
    if (!dy) return;
    const level = Math.atan((frame.horizon - frame.height / 2) * RAD / frame.scale) / RAD;
    const next = clamp(Math.atan((frame.horizon + dy - frame.height / 2) * RAD / frame.scale) / RAD, -15, 60);
    if (camera) nudge.current.pitch += next - level;
    setPitch(next);
  }, []);
  const zoom = useCallback((factor: number) => {
    setTouched(true);
    setFov(clamp(live.current.fov * factor, MIN_FOV, MAX_FOV));
  }, []);

  function select(id: string, azimuth: number) {
    setSelectedId(id);
    setPlain(null);
    setTouched(true);
    // Bring the tower out from the edge, or from behind its card.
    const x = screenX(frame, azimuth);
    if (frame.width < 768) turnTo(azimuth);
    else if (x < 100) turnTo(bearing - (100 - x) / frame.scale - 5);
    else if (x > frame.width - 480) turnTo(bearing + (x - frame.width + 480) / frame.scale);
  }

  function choose(mass: Mass | null) {
    const id = mass?.id && byId.has(mass.id) ? mass.id : null;
    if (quiz?.state === "asking") {
      if (!mass) return;
      if (id === quiz.target) { setQuiz({ ...quiz, state: "right", right: quiz.right + 1, wrong: null }); return; }
      setQuiz({ ...quiz, wrong: id ? byId.get(id)!.name : "a building we don't have a page for" });
      return;
    }
    if (id && mass) select(id, (mass.left + mass.right) / 2);
    else setSelectedId(null);
    setPlain(mass && !id ? mass.height : null);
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
        zoom(was / Math.max(spread(), 1));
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
      else zoom(Math.exp(clamp(event.deltaY, -60, 60) * (event.ctrlKey ? 0.01 : 0.002)));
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
  useEffect(() => () => stream.current?.getTracks().forEach((track) => track.stop()), []);

  function goTo(next: Viewpoint, facing?: number, zoomed?: number) {
    cancelAnimationFrame(glide.current);
    setView(next);
    setScene(EMPTY);
    setSelectedId(null);
    setPlain(null);
    setNotice(null);
    setQuiz(null);
    if (facing !== undefined) { setBearing(facing); setFov(zoomed ?? null); setPitch(null); }
  }

  function locate() {
    setNotice(null);
    if (!navigator.geolocation) { setNotice("This browser can't share your location."); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const here = { lng: coords.longitude, lat: coords.latitude };
      if (inNewYork(here)) goTo(here);
      else setNotice("You're outside New York City. Pick a place on the map instead.");
    }, () => setNotice("We couldn't get your location. Pick a place on the map instead."), { enableHighAccuracy: true, timeout: 12000 });
  }

  async function openCamera() {
    setNotice(null);
    // iPhones only grant motion access from inside the tap itself.
    const orientation = typeof DeviceOrientationEvent === "undefined" ? null : DeviceOrientationEvent as typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };
    void orientation?.requestPermission?.().catch(() => {});
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      nudge.current = { bearing: 0, pitch: 0 };
      setQuiz(null);
      setMapOpen(false);
      setSelectedId(null);
      setTracking(false);
      setPitch(0);
      setCamera(true);
      if (video.current) { video.current.srcObject = stream.current; void video.current.play().catch(() => {}); }
      locate();
    } catch {
      setNotice("The camera didn't open. Allow camera access in your browser settings to use it.");
    }
  }
  function closeCamera() {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setCamera(false);
    setPitch(null);
    setFov(null);
  }

  function ask(previous: Quiz | null) {
    const asked = previous?.asked ?? [];
    const pool = inView.filter((label) => !asked.includes(label.id));
    const from = pool.length ? pool : inView.filter((label) => label.id !== previous?.target);
    if (!from.length) { setQuiz(null); setNotice("Turn toward some towers first, then try the quiz."); return; }
    const target = from[Math.floor(Math.random() * from.length)].id;
    setSelectedId(null); setPlain(null); setNotice(null);
    setQuiz({ target, right: previous?.right ?? 0, asked: pool.length ? [...asked, target] : [target], state: "asking", wrong: null });
  }

  function onKeyDown(event: React.KeyboardEvent) {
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
  const spot = SPOTS.find((item) => item.view === view || (item.view.lat.toFixed(4) === view.lat.toFixed(4) && item.view.lng.toFixed(4) === view.lng.toFixed(4)));
  const quizPoint = quiz ? byId.get(quiz.target) : undefined;
  const hovered = !quiz && hoverId && !labels.some((label) => label.id === hoverId) ? targets.find((target) => target.id === hoverId) : undefined;
  const shownLabels = quiz
    ? targets.filter((target) => target.id === quiz.target && quiz.state !== "asking").map((target) => ({ ...target, lift: 14, width: 0 }))
    : hovered ? [...labels, { ...hovered, lift: 14, width: 0 }] : labels;
  const ready = points.length > 0 && !scene.loading;

  const spots = (
    <div className="sv-spots" role="group" aria-label="Places to stand">
      {SPOTS.map((item) => (
        <button type="button" key={item.name} aria-pressed={spot === item} onClick={() => { goTo(item.view, item.bearing, item.fov); setMapOpen(false); }}>{item.name}</button>
      ))}
    </div>
  );

  return (
    <div className={`sv-page${camera ? " is-camera" : ""}${mapOpen ? " is-choosing" : ""}${selected ? " has-card" : ""}`}>
      <div
        className="sv-stage" ref={stage} tabIndex={0} role="group" onKeyDown={onKeyDown}
        aria-label="Skyline. Use the arrow keys to look around, and plus or minus to zoom."
        style={{ ["--horizon" as string]: `${frame.horizon}px` }}
        data-hot={hoverId && byId.has(hoverId) ? "" : undefined}
      >
        <video
          ref={video} autoPlay playsInline muted hidden={!camera} aria-label="Live camera view"
          onLoadedMetadata={(event) => setFov(clamp(cameraFov(event.currentTarget.videoWidth, event.currentTarget.videoHeight, size.width, size.height), MIN_FOV, MAX_FOV))}
        />
        <canvas ref={canvas} aria-hidden="true" />
        {shownLabels.map((label) => {
          const x = screenX(frame, label.azimuth);
          const y = screenY(frame, label.slope);
          if (x < -140 || x > frame.width + 140 || y < 20) return null;
          return (
            <div className="sv-label" key={label.id} style={{ transform: `translate(${x}px, ${y}px)`, ["--lift" as string]: `${label.lift}px` }}>
              <button
                type="button" className={label.id === selectedId || label.id === hoverId || quiz ? "is-on" : undefined}
                onClick={() => select(label.id, label.azimuth)}
                onFocus={(event) => { if (event.currentTarget.matches(":focus-visible") && (x < 60 || x > frame.width - 60)) turnTo(label.azimuth); }}
              >{label.text}</button>
            </div>
          );
        })}
      </div>

      <div className="sv-compass" aria-hidden="true">
        {TICKS.map((tick) => {
          const x = screenX(frame, tick);
          if (!frame.width || x < 0 || x > frame.width) return null;
          return <span key={tick} className={tick % 45 ? undefined : "is-name"} style={{ transform: `translateX(${x}px)` }}>{tick % 45 ? "" : compassName(tick)}</span>;
        })}
      </div>

      <div className="sv-title">
        <h1>Skyline View</h1>
        <p>{camera ? "Point your phone at the skyline." : "Drag to look around. Tap a building to meet it."}</p>
      </div>

      <div className="sv-messages" aria-live="polite">
        {quiz && quizPoint && (
          <div className={`sv-quiz${quiz.state === "right" ? " is-right" : ""}`}>
            <p>
              {quiz.state === "asking" && <>Tap <strong>{quizPoint.name}</strong></>}
              {quiz.state === "right" && <><strong>That&apos;s it!</strong> {quizPoint.name}</>}
              {quiz.state === "shown" && <>Here it is: <strong>{quizPoint.name}</strong></>}
              {quiz.state === "asking" && quiz.wrong && <small key={quiz.wrong}>That was {quiz.wrong}. Try again.</small>}
            </p>
            <div>
              <span>{quiz.right} right</span>
              {quiz.state === "asking"
                ? <button type="button" onClick={() => { const target = targets.find((item) => item.id === quiz.target); if (target) turnTo(target.azimuth); setQuiz({ ...quiz, state: "shown", wrong: null }); }}>Show me</button>
                : <button type="button" className="is-next" onClick={() => ask(quiz)}>Next one</button>}
              <button type="button" onClick={() => setQuiz(null)}>Stop</button>
            </div>
          </div>
        )}
        {notice && <p className="sv-notice">{notice}<button type="button" onClick={() => setNotice(null)} aria-label="Dismiss"><X size={18} strokeWidth={2.8} /></button></p>}
        {plain !== null && <p className="sv-notice">No page for this one yet. It&apos;s about {(Math.round(plain * 3.281 / 5) * 5).toLocaleString("en-US")} ft tall.<button type="button" onClick={() => setPlain(null)} aria-label="Dismiss"><X size={18} strokeWidth={2.8} /></button></p>}
        {pointsFailed && <p className="sv-notice">Building names didn&apos;t load.<button type="button" className="is-text" onClick={loadPoints}>Try again</button></p>}
        {!pointsFailed && scene.failed && !scene.loading && <p className="sv-notice">Some buildings didn&apos;t load.<button type="button" className="is-text" onClick={() => skyline.current?.retry()}>Try again</button></p>}
        {!pointsFailed && !scene.failed && !scene.visible.length && scene.loading && <p className="sv-notice">Building the skyline…</p>}
        {ready && !scene.failed && !quiz && !notice && !inView.length && !camera && <p className="sv-notice">No towers we know this way. Keep turning, or stand somewhere else.</p>}
        {camera && !notice && <p className="sv-notice">{tracking ? "Names off? Drag the yellow line onto the real rooftops." : "Drag until the yellow line matches the real rooftops. Pinch to resize it."}</p>}
      </div>

      {selected && (
        <BuildingCard
          point={selected} detail={detail?.id === selectedId ? detail : null} failed={failedId === selectedId} next={null} back=""
          onNext={() => {}} onRetry={retry} onClose={() => { setSelectedId(null); stage.current?.focus({ preventScroll: true }); }}
        />
      )}

      <div className="sv-deck">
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
          <p className="sv-fine">Shapes come from city footprint and height records. Hills, trees and spires may be missing.</p>
        </div>
        <div className="sv-tools">
          {camera
            ? <button type="button" className="pl-btn is-go" onClick={closeCamera}><X size={20} strokeWidth={2.8} aria-hidden="true" /> Close camera</button>
            : <>
              <button type="button" className="pl-btn sv-camera" onClick={openCamera}><Camera size={20} strokeWidth={2.6} aria-hidden="true" /> Camera</button>
              <button type="button" className="pl-btn is-go" onClick={() => ask(null)} disabled={!ready}><CircleHelp size={20} strokeWidth={2.6} aria-hidden="true" /> Quiz me</button>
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
