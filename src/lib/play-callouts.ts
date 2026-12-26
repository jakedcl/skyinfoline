import type { AtlasPoint } from "./atlas";

export type Roof = { point: AtlasPoint; x: number; y: number };
export type MapSpace = { left: number; right: number; top: number; bottom: number; phone: boolean };

// Reserve the full two-line label, facts and tail even for a short name.
export function placeCallouts(ranked: Roof[], space: MapSpace, hover: Roof | null, historical: boolean) {
  const { left, right, top, bottom, phone } = space;
  const width = right - left;
  const height = bottom - top;
  const maxWidth = phone ? 144 : 168;
  const half = maxWidth / 2;
  const limit = historical ? 1 : phone ? 2 : Math.min(5, Math.max(2, Math.round(width * height / 165000)));
  if (width < maxWidth || height < 80) return [];

  function position(roof: Roof, priority = false) {
    const x = Math.round(Math.max(left + half, Math.min(right - half, roof.x)));
    const y = Math.round(priority ? Math.max(top + 78, Math.min(bottom, roof.y)) : roof.y);
    if (!priority && (y < top + 78 || y > bottom || Math.abs(x - roof.x) > half - 22)) return null;
    const tail = Math.max(22 - half, Math.min(half - 22, roof.x - x));
    return { point: roof.point, x, y, tail, maxWidth, preview: priority };
  }

  const placed: NonNullable<ReturnType<typeof position>>[] = [];
  for (const roof of ranked) {
    const label = position(roof);
    if (!label) continue;
    // Keep some skyline visible between labels, even in a dense cluster.
    if (placed.some(other => Math.abs(label.x - other.x) < Math.max(maxWidth + 36, width * .24)
      && Math.abs(label.y - other.y) < Math.max(120, height * .25))) continue;
    placed.push(label);
    if (placed.length === limit) break;
  }

  // A transient roof preview must never move, cover or evict a click target.
  const focus = hover && position(hover, true);
  if (focus && !placed.some(other => other.point.id === focus.point.id ||
    (Math.abs(focus.x - other.x) < maxWidth + 20 && Math.abs(focus.y - other.y) < 96))) {
    placed.push(focus);
  }
  return placed;
}
