"use client";

import Link from "next/link";
import { Camera, Compass, Crosshair, MapPin, RotateCcw, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { GeoJSONSource, Map as MapLibreMap, Marker } from "maplibre-gl";
import type { AtlasPoint } from "@/lib/atlas";
import { loadAtlasPointsPayload } from "@/lib/atlas-client-data";
import { loadBasemapStyle, loadMapLibre } from "@/lib/atlas-home-warmup";
import { blankStyle } from "@/lib/map-style";
import { drawMassing, loadMassing, type MassingTile } from "@/lib/skyline-massing";
import {
  angleDifference, calibrate, DEFAULT_BEARING, DEFAULT_FOV, DEFAULT_VIEWPOINT, destination,
  projectTarget, skylineCandidates, wrap, type Alignment, type SkylineTarget, type Viewpoint,
} from "@/lib/skyline-view";

type Mode = "viewer" | "camera";
type SensorEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };

const PRESETS = [
  { name: "Brooklyn Bridge Park", view: DEFAULT_VIEWPOINT, bearing: DEFAULT_BEARING },
  { name: "Gantry Plaza", view: { lng: -73.9592, lat: 40.7471 }, bearing: 270 },
  { name: "St. George", view: { lng: -74.0747, lat: 40.6435 }, bearing: 35 },
];

function readInitial(query: Record<string, string | string[] | undefined>) {
  const lat = Number(query.lat);
  const lng = Number(query.lng);
  const bearing = Number(query.bearing);
  const fov = Number(query.fov);
  const pitch = Number(query.pitch);
  return {
    view: lat > 40.45 && lat < 40.95 && lng > -74.4 && lng < -73.6 ? { lat, lng } : DEFAULT_VIEWPOINT,
    bearing: typeof query.bearing === "string" && Number.isFinite(bearing) ? wrap(bearing) : DEFAULT_BEARING,
    fov: typeof query.fov === "string" && fov >= 25 && fov <= 100 ? fov : DEFAULT_FOV,
    pitch: typeof query.pitch === "string" && pitch >= -15 && pitch <= 30 ? pitch : 5,
  };
}

function cone(view: Viewpoint, bearing: number, fov: number) {
  const coords: [number, number][] = [[view.lng, view.lat]];
  for (let step = 0; step <= 20; step++) coords.push(destination(view, bearing - fov / 2 + fov * step / 20, 9000));
  coords.push(coords[0]);
  return { type: "FeatureCollection" as const, features: [{ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [coords] } }] };
}

export function SkylineExplorer({ initialQuery }: { initialQuery: Record<string, string | string[] | undefined> }) {
  const [initial] = useState(() => readInitial(initialQuery));
  const [view, setView] = useState<Viewpoint>(initial.view);
  const [bearing, setBearing] = useState(initial.bearing);
  const [pitch, setPitch] = useState(initial.pitch);
  const [fov, setFov] = useState(initial.fov);
  const [points, setPoints] = useState<AtlasPoint[]>([]);
  const [mode, setMode] = useState<Mode>("viewer");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [mapError, setMapError] = useState(false);
  const [aiming, setAiming] = useState(false);
  const [anchorId, setAnchorId] = useState("");
  const [anchors, setAnchors] = useState<(Alignment & { id: string })[]>([]);
  const [aspect, setAspect] = useState(1.6);
  const [massingResult, setMassingResult] = useState<{ key: string; tiles: MassingTile[]; status: "ready" | "unavailable" } | null>(null);
  const sceneKey = `${view.lng.toFixed(6)}/${view.lat.toFixed(6)}/${bearing.toFixed(1)}/${fov.toFixed(1)}`;
  const massingPending = massingResult?.key !== sceneKey;
  const mapElement = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const massingCanvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const aimingRef = useRef(false);
  const viewRef = useRef(view);
  const bearingRef = useRef(bearing);
  const fovRef = useRef(fov);
  const sensorSeen = useRef(false);

  const targets = useMemo(() => skylineCandidates(points, view), [points, view]);
  const inDirection = useMemo(() => targets.filter(target => Math.abs(angleDifference(target.bearing, bearing)) <= fov / 2 + 2), [targets, bearing, fov]);
  const labels = useMemo(() => {
    const selected = new Set(anchors.map(anchor => anchor.id));
    if (anchorId) selected.add(anchorId);
    const chosen: SkylineTarget[] = [];
    for (const target of [...inDirection.filter(item => selected.has(item.id)), ...inDirection]) {
      if (chosen.some(item => item.id === target.id)) continue;
      if (!selected.has(target.id) && chosen.some(item => Math.abs(angleDifference(item.bearing, target.bearing)) < 5)) continue;
      chosen.push(target);
      if (chosen.length >= 10) break;
    }
    return chosen;
  }, [inDirection, anchors, anchorId]);
  // A bad compass guess must not prevent someone from picking the tower they can see.
  const anchorOptions = useMemo(() => [...targets].sort((a, b) =>
    Math.abs(angleDifference(a.bearing, bearing)) - Math.abs(angleDifference(b.bearing, bearing)) || b.fame - a.fame,
  ).slice(0, 150), [targets, bearing]);
  const selectedAnchor = targets.find(target => target.id === anchorId);

  useEffect(() => { viewRef.current = view; }, [view]);
  useEffect(() => { bearingRef.current = bearing; }, [bearing]);
  useEffect(() => { fovRef.current = fov; }, [fov]);
  useEffect(() => { aimingRef.current = aiming; }, [aiming]);
  useEffect(() => {
    loadAtlasPointsPayload().then(payload => setPoints(payload.points)).catch(() => setCameraError("Building data could not load. Refresh to try again."));
  }, []);

  useEffect(() => {
    const element = mapElement.current;
    if (!element) return;
    let disposed = false;
    let map: MapLibreMap | null = null;
    let marker: Marker | null = null;
    const style = Promise.race([
      loadBasemapStyle().catch(() => blankStyle),
      new Promise<typeof blankStyle>(resolve => window.setTimeout(() => resolve(blankStyle), 6000)),
    ]);
    Promise.all([loadMapLibre(), style]).then(([maplibre, style]) => {
      if (disposed) return;
      maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());
      map = new maplibre.Map({ container: element, style, center: [viewRef.current.lng, viewRef.current.lat], zoom: 12, pitch: 0, maxPitch: 0, attributionControl: { compact: true } });
      mapRef.current = map;
      marker = new maplibre.Marker({ color: "#ff4f5e", draggable: true }).setLngLat([viewRef.current.lng, viewRef.current.lat]).addTo(map);
      markerRef.current = marker;
      marker.on("dragend", () => {
        const position = marker?.getLngLat();
        if (position) { setView({ lng: position.lng, lat: position.lat }); setAnchors([]); }
      });
      map.on("load", () => {
        if (!map) return;
        map.addSource("skyline-cone", { type: "geojson", data: cone(viewRef.current, bearingRef.current, fovRef.current) });
        map.addLayer({ id: "skyline-cone", type: "fill", source: "skyline-cone", paint: { "fill-color": "#ff4f5e", "fill-opacity": 0.16 } });
        map.addLayer({ id: "skyline-cone-edge", type: "line", source: "skyline-cone", paint: { "line-color": "#ff4f5e", "line-width": 2 } });
      });
      map.on("click", event => {
        const here = viewRef.current;
        if (aimingRef.current) {
          const east = (event.lngLat.lng - here.lng) * Math.cos(here.lat * Math.PI / 180);
          const north = event.lngLat.lat - here.lat;
          setBearing(wrap(Math.atan2(east, north) * 180 / Math.PI));
          setAiming(false);
        } else {
          setView({ lng: event.lngLat.lng, lat: event.lngLat.lat });
          setAnchors([]);
        }
      });
    }).catch(() => { if (!disposed) setMapError(true); });
    return () => { disposed = true; marker?.remove(); map?.remove(); mapRef.current = null; markerRef.current = null; };
  }, []);

  useEffect(() => {
    markerRef.current?.setLngLat([view.lng, view.lat]);
    mapRef.current?.getSource<GeoJSONSource>("skyline-cone")?.setData(cone(view, bearing, fov));
    const url = new URL(window.location.href);
    url.searchParams.set("lat", view.lat.toFixed(6));
    url.searchParams.set("lng", view.lng.toFixed(6));
    url.searchParams.set("bearing", bearing.toFixed(1));
    url.searchParams.set("fov", fov.toFixed(1));
    url.searchParams.set("pitch", pitch.toFixed(1));
    window.history.replaceState(null, "", url);
  }, [view, bearing, fov, pitch]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const resize = () => setAspect(element.clientWidth / Math.max(element.clientHeight, 1));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (mode !== "viewer") return;
    let active = true;
    const timer = window.setTimeout(() => {
      loadMassing(view, bearing, fov).then(tiles => {
        if (!active) return;
        setMassingResult({ key: sceneKey, tiles, status: tiles.some(tile => tile.buildings.length) ? "ready" : "unavailable" });
      }).catch(() => { if (active) setMassingResult({ key: sceneKey, tiles: [], status: "unavailable" }); });
    }, 120);
    return () => { active = false; window.clearTimeout(timer); };
  }, [view, bearing, fov, mode, sceneKey]);

  useEffect(() => {
    if (mode === "viewer" && massingCanvas.current) drawMassing(massingCanvas.current, massingPending ? [] : (massingResult?.tiles ?? []), view, bearing, pitch, fov);
  }, [massingResult, massingPending, view, bearing, pitch, fov, aspect, mode]);

  useEffect(() => {
    if (mode !== "camera") return;
    const onOrientation = (event: DeviceOrientationEvent) => {
      const heading = (event as SensorEvent).webkitCompassHeading;
      if (sensorSeen.current || anchors.length || typeof heading !== "number" || !Number.isFinite(heading)) return;
      sensorSeen.current = true;
      setBearing(wrap(heading));
    };
    window.addEventListener("deviceorientation", onOrientation);
    return () => window.removeEventListener("deviceorientation", onOrientation);
  }, [mode, anchors.length]);

  useEffect(() => () => { streamRef.current?.getTracks().forEach(track => track.stop()); }, []);

  async function openCamera() {
    if (mode === "camera") return;
    setCameraError(null);
    sensorSeen.current = false;
    // On iOS this permission call must occur directly in the button gesture.
    const orientation = typeof DeviceOrientationEvent === "undefined" ? null : DeviceOrientationEvent as typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };
    if (orientation?.requestPermission) void orientation.requestPermission().catch(() => {});
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      streamRef.current = stream;
      setMode("camera");
      if (video.current) { video.current.srcObject = stream; void video.current.play().catch(() => {}); }
    } catch {
      setCameraError("Camera access failed. You can still use the map viewer, or allow camera access in your browser settings.");
    }
  }

  function closeCamera() {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (video.current) video.current.srcObject = null;
    setMode("viewer");
  }

  function useLocation() {
    setLocationError(null);
    if (!navigator.geolocation) return setLocationError("Location is unavailable in this browser.");
    navigator.geolocation.getCurrentPosition(position => {
      const next = { lng: position.coords.longitude, lat: position.coords.latitude };
      setView(next);
      setAnchors([]);
      mapRef.current?.flyTo({ center: [next.lng, next.lat], zoom: 13 });
    }, () => setLocationError("Location was unavailable. Drop a pin on the map instead."), { enableHighAccuracy: true, timeout: 12000 });
  }

  function choosePreset(index: number) {
    const preset = PRESETS[index];
    setView(preset.view);
    setBearing(preset.bearing);
    setPitch(5);
    setFov(DEFAULT_FOV);
    setAnchors([]);
    mapRef.current?.flyTo({ center: [preset.view.lng, preset.view.lat], zoom: 13 });
  }

  function alignAt(event: React.MouseEvent<HTMLDivElement>) {
    if (mode !== "camera" || !selectedAnchor || !stage.current) return;
    const rect = stage.current.getBoundingClientRect();
    const next = [...anchors.filter(anchor => anchor.id !== selectedAnchor.id), {
      id: selectedAnchor.id, x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height,
      bearing: selectedAnchor.bearing, elevation: selectedAnchor.elevation,
    }].slice(-2);
    setAnchors(next);
    const result = calibrate(next, fov, aspect);
    if (result) { setBearing(result.bearing); setPitch(result.pitch); setFov(result.fov); }
    setAnchorId("");
  }

  return (
    <div className="sv-page">
      <header className="sv-header">
        <div><p className="eyebrow">SkyInfoLine field tool</p><h1>Skyline View</h1><p>Stand somewhere, point your phone, and identify the towers in front of you.</p></div>
        <Link className="pl-btn" href="/">Back to map <X size={18} aria-hidden="true" /></Link>
      </header>
      <div className="sv-layout">
        <section className="sv-map-panel" aria-label="Choose a viewpoint">
          <div className="sv-map" ref={mapElement} role="region" aria-label="Map of NYC. Tap to move your viewpoint pin." />
          {mapError && <p className="sv-map-error">Map could not load. Choose a preset or use your location.</p>}
          <div className="sv-map-tools">
            <button type="button" className="pl-btn" onClick={useLocation}><Crosshair size={18} /> My location</button>
            <button type="button" className={`pl-btn${aiming ? " is-red" : ""}`} onClick={() => setAiming(value => !value)}><Compass size={18} /> {aiming ? "Tap a direction" : "Aim on map"}</button>
          </div>
          {locationError && <p className="sv-notice" role="status">{locationError}</p>}
          <div className="sv-presets" aria-label="Example viewpoints">
            {PRESETS.map((preset, index) => <button type="button" key={preset.name} onClick={() => choosePreset(index)}>{preset.name}</button>)}
          </div>
          <p className="sv-help"><MapPin size={16} aria-hidden="true" /> Tap the map or drag the pin to move where you stand. Use Aim on map or the bearing slider to turn.</p>
        </section>
        <section className="sv-view-panel" aria-label="Ground-level skyline viewer">
          <div className="sv-controls">
            <div className="sv-mode"><button type="button" aria-pressed={mode === "viewer"} onClick={closeCamera}>Viewer</button><button type="button" aria-pressed={mode === "camera"} onClick={openCamera}><Camera size={17} /> Camera</button></div>
            <label>Direction <strong>{Math.round(bearing)}°</strong><input type="range" min="0" max="359" value={bearing} onChange={event => { setBearing(Number(event.target.value)); setAnchors([]); }} /></label>
            <label>Field of view <strong>{Math.round(fov)}°</strong><input type="range" min="25" max="100" value={fov} onChange={event => { setFov(Number(event.target.value)); setAnchors([]); }} /></label>
            {mode === "viewer" && <label>Look up <strong>{Math.round(pitch)}°</strong><input type="range" min="-15" max="30" value={pitch} onChange={event => setPitch(Number(event.target.value))} /></label>}
          </div>
          <div className={`sv-stage ${mode === "camera" ? "is-camera" : ""}`} ref={stage} onClick={alignAt} style={{ "--sv-horizon": `${Math.max(0, Math.min(100, projectTarget({ bearing, elevation: 0 }, bearing, pitch, fov, aspect).y * 100))}%` } as React.CSSProperties}>
            <video ref={video} autoPlay playsInline muted aria-label="Live camera view" hidden={mode !== "camera"} />
            {mode === "viewer" && <><canvas className="sv-massing" ref={massingCanvas} aria-label="Estimated building skyline from the selected viewpoint" role="img" /><div className="sv-horizon" /><span className="sv-compass">{Math.round(wrap(bearing - fov / 2))}° <span>Viewing direction {Math.round(bearing)}°</span> {Math.round(wrap(bearing + fov / 2))}°</span></>}
            {labels.map(target => {
              const position = projectTarget(target, bearing, pitch, fov, aspect);
              if (position.x < 0.04 || position.x > 0.96 || position.y < 0.08 || position.y > 0.91) return null;
              return <Link key={target.id} href={`/buildings/${target.id}`} className="sv-target" style={{ left: `${position.x * 100}%`, top: `${position.y * 100}%` }} onClick={event => { if (mode === "camera" && anchorId) event.preventDefault(); }}>
                <span className="sv-target-label">{target.name}</span><span className="sv-target-dot" />
              </Link>;
            })}
            {!points.length && <span className="sv-empty">Loading buildings…</span>}
            {mode === "viewer" && points.length > 0 && massingPending && <span className="sv-massing-status" role="status">Loading skyline shapes…</span>}
            {mode === "viewer" && !massingPending && massingResult?.status === "unavailable" && <span className="sv-massing-status" role="status">Building shapes unavailable. Labels still show catalog directions.</span>}
            {points.length > 0 && !inDirection.length && <span className="sv-empty">No catalog towers in this direction. Turn toward the city or move the pin.</span>}
            {selectedAnchor && mode === "camera" && <span className="sv-align-instruction">Tap the real {selectedAnchor.name} in the camera image</span>}
          </div>
          {cameraError && <p className="sv-notice" role="alert">{cameraError}</p>}
          <div className="sv-align-controls">
            {mode === "camera" ? <>
              <label>Align a building
                <select value={anchorId} onChange={event => setAnchorId(event.target.value)}><option value="">Choose a recognizable tower…</option>{anchorOptions.map(target => <option key={target.id} value={target.id}>{target.name} · {(target.distance / 1000).toFixed(1)} km</option>)}</select>
              </label>
              <span>{anchors.length ? `${anchors.length} alignment ${anchors.length === 1 ? "point" : "points"} set. ${anchors.length === 1 ? "Choose a second tower to refine framing." : "Labels are aligned to both."}` : "Choose a tower, then tap it in the camera image."}</span>
              {anchors.length > 0 && <button type="button" className="sv-reset" onClick={() => setAnchors([])}><RotateCcw size={16} /> Reset</button>}
          </> : <p>Building shapes come from NYC footprint and height data. Rooflines and labels are approximate; terrain and rooftop details are not modeled.</p>}
          </div>
          <div className="sv-list"><strong>{inDirection.length} catalog towers in this direction</strong><div>{inDirection.slice(0, 12).map(target => <Link href={`/buildings/${target.id}`} key={target.id}>{target.name}<small>{(target.distance / 1000).toFixed(1)} km</small></Link>)}</div></div>
        </section>
      </div>
    </div>
  );
}
