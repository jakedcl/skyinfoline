"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowUpRight, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAtlasSearch } from "@/components/atlas-search-provider";
import type { AtlasPoint } from "@/lib/atlas";
import { loadAtlasPointsPayload } from "@/lib/atlas-client-data";
import { atlasHomePath } from "@/lib/atlas-selection-url";
import { bridges } from "@/lib/bridge-links";
import { BRIDGE_DECKS_URL } from "@/lib/play-map";
import { buildingPath } from "@/lib/presentation";
import { placeName } from "@/lib/public-ground";
import {
  cellAt, cellCenter, compassRose, findPeaks, LOOKS, nearestGround, NOT_PUBLIC, scoreGrid, toLngLat, toMeters, type LngLat, type Look,
} from "@/lib/sightlines";
import type { Deck, Stage, Study, Target } from "@/lib/sightlines-study";
import { bearingTo, clamp, compassName } from "@/lib/skyline-view";
import { EyeLevel } from "./eye-level";
import { brightest, LIGHT_GRADIENT } from "./light";
import { LightRose } from "./light-rose";
import { useStudy } from "./use-study";

const ViewMap = dynamic(() => import("./view-map"), { ssr: false });

type Subject = Target & { name: string };
const IDEAS = [
  { id: "nyc-dec828ec-dc99-5f57-9dac-7e702766d997", name: "Empire State" },
  { id: "nyc-86fdfbd6-c018-5e60-8992-539ab94b9b20", name: "Chrysler" },
  { id: "nyc-82536d53-eb1f-55cb-9adc-737954acf714", name: "Woolworth" },
  { id: "bridge:brooklyn-bridge", name: "Brooklyn Bridge" },
];
/** Known ahead, so the first building doesn't wait for the whole catalog. */
const FIRST: Subject = { id: IDEAS[0].id, name: "Empire State Building", lng: -73.985656, lat: 40.748441 };

type DeckFile = { features: { geometry: { coordinates: [number, number][][] }; properties: { key: string; height: number; min_height: number } }[] };

async function loadBridge(id: string): Promise<Subject | null> {
  const bridge = bridges.find(({ key }) => `bridge:${key}` === id);
  if (!bridge) return null;
  const response = await fetch(BRIDGE_DECKS_URL);
  if (!response.ok) throw new Error("bridges");
  const { features }: DeckFile = await response.json();
  const decks = features.filter(({ properties }) => properties.key === bridge.key).map(({ geometry, properties }): Deck => (
    { rings: geometry.coordinates, base: properties.min_height, height: properties.height }));
  const points = decks.flatMap((deck) => deck.rings.flat());
  const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
  return { id, name: bridge.name, decks, lng: middle(points.map(([lng]) => lng)), lat: middle(points.map(([, lat]) => lat)) };
}

function distance(meters: number) {
  const feet = meters * 3.281;
  return feet < 1000 ? `${Math.round(feet / 10) * 10} ft away` : `${(meters / 1609).toFixed(1)} mi away`;
}

function progress(stage: Stage | null) {
  if (stage?.stage === "tracing") return { text: "Tracing every sightline…", done: 0.4 + stage.done * 0.6 };
  if (stage?.stage === "streets") return { text: "Finding places to stand…", done: 0.3 };
  return { text: "Loading the buildings around it…", done: 0.12 };
}

/** Everything the page says about one place to stand. */
function describe(study: Study, index: number, subject: Subject) {
  const at = cellCenter(study.grid, index), place = toLngLat(study.grid, at.x, at.y);
  return {
    index, ...place, key: String(index), name: placeName(study.grid, study, index), seen: study.seen[index], rise: study.rise[index] / 2,
    bearing: bearingTo(place, subject.lng, subject.lat), meters: Math.hypot(at.x, at.y),
  };
}

export function ViewFinder() {
  const router = useRouter();
  const { openSearch, setMapTarget } = useAtlasSearch();
  const [wanted, setWanted] = useState<string | null>(null);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [look, setLook] = useState<Look>("whole");
  /** A cell the visitor picked, or null for the best spot. */
  const [picked, setPicked] = useState<number | null>(null);
  const [link, setLink] = useState<LngLat | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [missing, setMissing] = useState<"unknown" | "failed" | null>(null);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const [lat, lng] = (query.get("at") ?? "").split(",").map(Number);
    const saved = LOOKS.find(({ key }) => key === query.get("look"));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only known in the browser
    setWanted(query.get("b") ?? FIRST.id);
    if (saved) setLook(saved.key);
    if (lat && lng) setLink({ lat, lng });
  }, []);

  useEffect(() => {
    if (!wanted) return;
    let stopped = false;
    const load = wanted === FIRST.id ? Promise.resolve(FIRST) : wanted.startsWith("bridge:") ? loadBridge(wanted)
      : loadAtlasPointsPayload().then(({ points }): Subject | null => {
        const point: AtlasPoint | undefined = points.find(({ id }) => id === wanted);
        return point ? { id: point.id, name: point.name, lng: point.lng, lat: point.lat } : null;
      });
    load.then((found) => { if (!stopped) { setSubject(found); setMissing(found ? null : "unknown"); } })
      .catch(() => { if (!stopped) { setSubject(null); setMissing("failed"); } });
    return () => { stopped = true; };
  }, [wanted, attempt]);

  const choose = useCallback((id: string) => { setWanted(id); setPicked(null); setLink(null); }, []);
  useEffect(() => {
    setMapTarget({ building: choose, filter: (filters) => router.push(atlasHomePath({ filters })) });
    return () => setMapTarget(null);
  }, [choose, router, setMapTarget]);

  const { study, stage, error } = useStudy(subject, attempt);
  const scores = useMemo(() => study && scoreGrid(study, look), [study, look]);
  const spots = useMemo(() => study && scores && subject ? findPeaks(study.grid, scores, study.ground).map((peak) => describe(study, peak.index, subject)) : [], [study, scores, subject]);
  const rose = useMemo(() => study && scores && { slices: compassRose(study.grid, scores, study.ground), top: brightest(scores) }, [study, scores]);

  // A shared link names a place by its coordinates, which become a cell once the grid exists.
  const linked = useMemo(() => {
    if (!study || !link) return null;
    const { x, y } = toMeters(study.grid, link.lng, link.lat);
    const exact = cellAt(study.grid, x, y);
    const index = exact >= 0 && study.seen[exact] !== NOT_PUBLIC ? exact : nearestGround(study.grid, study.seen, x, y);
    return index >= 0 ? index : null;
  }, [study, link]);
  const standing = useMemo(() => {
    const index = picked ?? linked ?? spots[0]?.index;
    return study && subject && index !== undefined ? describe(study, index, subject) : null;
  }, [study, subject, picked, linked, spots]);
  const chosen = spots.findIndex((spot) => spot.index === standing?.index);
  const own = picked !== null || linked !== null;

  useEffect(() => {
    if (!subject || (!study && !error)) return;
    const query = new URLSearchParams({ b: subject.id });
    if (look !== "whole") query.set("look", look);
    if (own && standing) query.set("at", `${standing.lat.toFixed(5)},${standing.lng.toFixed(5)}`);
    window.history.replaceState(window.history.state, "", `?${query}`);
  }, [subject, study, error, look, own, standing]);

  const stand = useCallback((index: number) => setPicked(index), []);
  const pick = useCallback((rank: number) => setPicked(spots[rank]?.index ?? null), [spots]);
  const problem = missing === "unknown" ? "We don’t have that building. Pick another one."
    : missing === "failed" || error === "failed" ? "The buildings didn’t load. Check your connection and try again."
      : error === "no-shape" ? "We don’t have a 3D shape for this building, so we can’t work out who can see it. Pick another one." : null;
  const step = progress(stage);

  return (
    <div className="vf">
      <ViewMap target={subject ?? FIRST} study={study} scores={scores} spots={spots} standing={standing} chosen={chosen} onPick={pick} onStand={stand} onBuilding={choose} />

      <div className="vf-panel vf-head">
        <h1>Best viewing spots</h1>
        <button type="button" className="vf-subject" onClick={openSearch}>
          <span><small>Where to see</small>{subject?.name ?? (missing ? "Pick a building" : "…")}</span>
          <Search size={22} strokeWidth={2.8} aria-hidden="true" /><span className="sr-only">Change building</span>
        </button>
        <div className="vf-ideas">
          {IDEAS.map(({ id, name }) => <button key={id} type="button" aria-pressed={subject?.id === id} onClick={() => choose(id)}>{name}</button>)}
        </div>
        <div className="vf-looks" role="group" aria-label="Kind of view">
          {LOOKS.map(({ key, name }) => <button key={key} type="button" aria-pressed={look === key} onClick={() => { setLook(key); setPicked(null); setLink(null); }}>{name}</button>)}
        </div>
        <p className="vf-hint">{LOOKS.find(({ key }) => key === look)!.hint}</p>
        {problem ? (
          <p className="vf-problem" role="alert">{problem} {(missing === "failed" || error === "failed") && <button type="button" className="pl-textbtn" onClick={() => setAttempt((value) => value + 1)}>Try again</button>}</p>
        ) : !study && (
          <div className="vf-wait" role="status"><p>{step.text}</p><div><i style={{ width: `${step.done * 100}%` }} /></div></div>
        )}
      </div>

      {study && subject && (
        <div className="vf-panel vf-list">
          <h2>{spots.length ? "Its best spots" : "No good spots"}</h2>
          {!spots.length && <p>Other buildings hide it from every place we checked. Try a different kind of view.</p>}
          <ol>
            {spots.map((spot, index) => (
              <li key={spot.key}>
                <button type="button" aria-pressed={index === chosen} onClick={() => setPicked(spot.index)}>
                  <b>{index + 1}</b>
                  <span>{spot.name}<small>{spot.seen}% in view · {distance(spot.meters)}</small></span>
                </button>
              </li>
            ))}
          </ol>
          <p className="vf-count">
            Checked {(study.lines / 1e6).toFixed(0)} million sightlines past {study.buildings.toLocaleString("en-US")} buildings in {(study.milliseconds / 1000).toFixed(1)} seconds.
          </p>
        </div>
      )}

      {study && subject && standing && (
        <section className="vf-panel vf-view" aria-label="The view from this spot">
          <div className="vf-frame">
            <EyeLevel at={standing} target={subject} name={subject.name} rise={standing.rise} />
            <p className="vf-seen"><strong>{standing.seen}%</strong> in view</p>
          </div>
          <div className="vf-where" aria-live="polite">
            <h2>{standing.name}</h2>
            <p>Look {compassName(standing.bearing)} and {Math.round(standing.rise)}° up · {distance(standing.meters)}</p>
            <div className="vf-links">
              <Link href={`/skyline-view?${new URLSearchParams({
                lat: standing.lat.toFixed(6), lng: standing.lng.toFixed(6), bearing: standing.bearing.toFixed(1),
                pitch: clamp(standing.rise / 2, 5, 45).toFixed(1),
              })}`}>Look around</Link>
              <a href={`https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${standing.lat.toFixed(6)},${standing.lng.toFixed(6)}`}>Directions <ArrowUpRight size={16} strokeWidth={3} aria-hidden="true" /></a>
              {!subject.decks && <Link href={buildingPath(subject.id, "/views")}>About the building</Link>}
            </div>
          </div>
          {rose && <LightRose slices={rose.slices} top={rose.top} standing={(standing.bearing + 180) % 360} onPick={(peak) => setPicked(peak.index)} />}
        </section>
      )}

      {study && (
        <div className="vf-legend" aria-label="Map colors">
          <span>Hidden</span><i style={{ background: LIGHT_GRADIENT }} /><span>Best view</span>
        </div>
      )}
    </div>
  );
}
