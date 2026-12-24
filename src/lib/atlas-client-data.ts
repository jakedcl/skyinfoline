import type { AtlasPointsPayload } from "@/lib/atlas";

let pointsPromise: Promise<AtlasPointsPayload> | null = null;

export function loadAtlasPointsPayload() {
  if (!pointsPromise) {
    pointsPromise = fetch("/data/points.json").then(async (response) => {
      if (!response.ok) throw new Error("points");
      const payload: AtlasPointsPayload = await response.json();
      // Public JSON omits a null alias and architectKeys when they equal [architectKey].
      for (const point of payload.points) {
        point.alias ??= null;
        point.architectKeys ??= point.architectKey ? [point.architectKey] : [];
      }
      return payload;
    }).catch(error => {
      pointsPromise = null;
      throw error;
    });
  }
  return pointsPromise;
}
