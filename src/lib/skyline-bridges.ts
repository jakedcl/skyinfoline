/** Bridge decks, towers and cables for Skyline View, from the same outlines the home map uses. */
import type { FeatureCollection, Polygon } from "geojson";
import { bridgePlaceId } from "./bridge-links";
import { BRIDGE_DECKS_URL } from "./play-map";

type Point = [number, number];
export type BridgePart = {
  id: string;
  /** Decks and cables hang in the air, so whatever is behind them still shows underneath. */
  kind: "deck" | "cable" | "tower";
  /** An outline, or the two ends of one stretch of cable. */
  shape: Point[];
  height: number;
  /** Height at the second end of a cable. */
  endHeight: number;
  base: number;
};

/** Short pieces, so each one sorts correctly among the buildings around it. */
const PIECE = 60;
const CABLE_PIECES = 16;

/**
 * Suspension bridges whose two main towers have a known place and height: tower middles from the
 * building tiles, or from the deck file for the George Washington Bridge.
 */
const SUSPENDED: { key: string; deck: number; height: number; towers: [Point, Point] }[] = [
  { key: "brooklyn-bridge", deck: 44, height: 82.9, towers: [[-73.994362, 40.704101], [-73.998343, 40.707266]] },
  { key: "manhattan-bridge", deck: 44, height: 102, towers: [[-73.989444, 40.705113], [-73.991492, 40.70881]] },
  { key: "williamsburg-bridge", deck: 44, height: 94, towers: [[-73.969488, 40.712729], [-73.97485, 40.714369]] },
  { key: "verrazzano-narrows-bridge", deck: 72.5, height: 211, towers: [[-74.038393, 40.608635], [-74.052523, 40.604071]] },
  { key: "george-washington-bridge", deck: 67.6, height: 184, towers: [[-73.9465798, 40.8508164], [-73.9588299, 40.8532142]] },
];

const between = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Keep the part of an outline on one side of a line across it. */
function clip(shape: Point[], along: (point: Point) => number, limit: number, keepAbove: boolean) {
  const kept: Point[] = [];
  const inside = (value: number) => keepAbove ? value >= limit : value <= limit;
  shape.forEach((point, index) => {
    const next = shape[(index + 1) % shape.length];
    const from = along(point), to = along(next);
    if (inside(from)) kept.push(point);
    if (inside(from) !== inside(to)) kept.push(between(point, next, (limit - from) / (to - from)));
  });
  return kept;
}

/** Cut a long deck into pieces along its length. */
export function cutDeck(outline: Point[]) {
  const shape = outline.slice(0, outline[0][0] === outline.at(-1)![0] && outline[0][1] === outline.at(-1)![1] ? -1 : undefined);
  const wide = Math.cos(shape[0][1] * Math.PI / 180) * 111_320;
  let ends: [Point, Point] = [shape[0], shape[0]], longest = 0;
  for (const a of shape) for (const b of shape) {
    const length = Math.hypot((a[0] - b[0]) * wide, (a[1] - b[1]) * 111_320);
    if (length > longest) { longest = length; ends = [a, b]; }
  }
  const [start, end] = ends;
  const along = (point: Point) => ((point[0] - start[0]) * wide * (end[0] - start[0]) * wide + (point[1] - start[1]) * 111_320 * (end[1] - start[1]) * 111_320) / longest;
  const count = Math.max(1, Math.round(longest / PIECE));
  return Array.from({ length: count }, (_, index) => {
    const after = index === 0 ? shape : clip(shape, along, longest * index / count, true);
    return index === count - 1 ? after : clip(after, along, longest * (index + 1) / count, false);
  }).filter((piece) => piece.length > 2);
}

/** Main cables dip from tower to tower, then run down to the deck beyond each one. */
export function cableParts(): BridgePart[] {
  return SUSPENDED.flatMap(({ key, deck, height, towers: [a, b] }) => {
    const low = deck + 4;
    const heightAt = (t: number) => t < 0 || t > 1
      ? height - (height - deck) * Math.min(1, (t < 0 ? -t : t - 1) / 0.45)
      : low + (height - low) * (2 * t - 1) ** 2;
    const parts: BridgePart[] = [];
    const add = (from: number, to: number, pieces: number) => {
      for (let index = 0; index < pieces; index++) {
        const s = from + (to - from) * index / pieces, e = from + (to - from) * (index + 1) / pieces;
        parts.push({ id: bridgePlaceId(key), kind: "cable", shape: [between(a, b, s), between(a, b, e)], height: heightAt(s), endHeight: heightAt(e), base: deck });
      }
    };
    add(-0.45, 0, CABLE_PIECES / 2);
    add(0, 1, CABLE_PIECES * 1.5);
    add(1, 1.45, CABLE_PIECES / 2);
    return parts;
  });
}

let bridges: Promise<BridgePart[]> | null = null;
export function loadBridges() {
  bridges ??= fetch(BRIDGE_DECKS_URL, { signal: AbortSignal.timeout?.(15_000) }).then(async (response) => {
    if (!response.ok) throw new Error("bridges");
    const file: FeatureCollection<Polygon, { key: string; kind: string; height: number; min_height: number }> = await response.json();
    return [...file.features.flatMap(({ geometry, properties }): BridgePart[] => {
      const outline = geometry.coordinates[0] as Point[];
      const deck = properties.kind === "deck";
      return (deck ? cutDeck(outline) : [outline]).map((shape) => ({
        id: bridgePlaceId(properties.key), kind: deck ? "deck" : "tower", shape,
        height: properties.height, endHeight: properties.height, base: properties.min_height,
      }));
    }), ...cableParts()];
  }).catch((error) => { bridges = null; throw error; });
  return bridges;
}
