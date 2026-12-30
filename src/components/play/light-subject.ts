/** What can be lit up on the map, and the words for how that is going. Shared by the home map and /views. */
import type { AtlasPoint } from "@/lib/atlas";
import { bridges, bridgeShapes } from "@/lib/bridge-links";
import { BRIDGE_DECKS_URL } from "@/lib/play-map";
import type { Stage, Target } from "@/lib/sightlines-study";
import type { StudyError } from "@/lib/sightlines.worker";

export type Subject = Target & { name: string };

export function buildingSubject(point: AtlasPoint): Subject {
  return { id: point.id, name: point.name, lng: point.lng, lat: point.lat, roof: point.roofFt * 0.3048 };
}

export async function loadBridge(id: string): Promise<Subject | null> {
  const bridge = bridges.find(({ key }) => `bridge:${key}` === id);
  if (!bridge) return null;
  const response = await fetch(BRIDGE_DECKS_URL);
  if (!response.ok) throw new Error("bridges");
  return { id, name: bridge.name, ...bridgeShapes(bridge.key, await response.json()) };
}

export function progress(stage: Stage | null) {
  if (stage?.stage === "tracing") return { text: "Tracing every sightline…", done: 0.4 + stage.done * 0.6 };
  if (stage?.stage === "streets") return { text: "Finding places to stand…", done: 0.3 };
  return { text: "Loading the buildings around it…", done: 0.12 };
}

export const PROBLEMS: Record<StudyError, string> = {
  failed: "The buildings didn’t load. Check your connection and try again.",
  "no-shape": "We don’t have a 3D shape for this building, so we can’t work out who can see it. Pick another one.",
  "wrong-shape": "Our 3D shape for this building doesn’t match its recorded height, so the answers would be wrong. Pick another one.",
};
