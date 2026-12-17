"use client";

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AtlasHomeListRow } from "@/components/atlas-home-list-row";
import type { AtlasListBuilding } from "@/lib/atlas-home-data";

/** Safe initial guess before a row is measured (rows tend to be ~112–130px). */
const ESTIMATED_ROW_HEIGHT_PX = 132;
const OVERSCAN_PX = 900;

type Props = {
  buildingIds: string[];
  summariesById: Record<string, AtlasListBuilding>;
  back: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  className?: string;
  scrollSelectedIntoView?: boolean;
  /** When false, skip ResizeObserver work (list hidden). */
  measureHeights?: boolean;
  showThumbnails?: boolean;
};

function indexAtScrollTop(offsets: number[], count: number, scrollTop: number) {
  if (count === 0) return 0;
  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (offsets[mid] > scrollTop) hi = mid - 1;
    else lo = mid;
  }
  if (offsets[lo] > scrollTop && lo > 0) return lo - 1;
  return lo;
}

function rebuildOffsets(ids: string[], heights: Map<string, number>) {
  const offsets = new Array<number>(ids.length + 1);
  offsets[0] = 0;
  for (let i = 0; i < ids.length; i++) {
    offsets[i + 1] = offsets[i] + (heights.get(ids[i]) ?? ESTIMATED_ROW_HEIGHT_PX);
  }
  return offsets;
}

function VirtualListRow({
  id,
  top,
  measure,
  onHeight,
  children,
}: {
  id: string;
  top: number;
  measure: boolean;
  onHeight: (id: string, height: number) => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!measure) return;
    const el = ref.current;
    if (!el) return;
    const report = () => {
      const height = el.getBoundingClientRect().height;
      if (height > 0) onHeight(id, height);
    };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [id, measure, onHeight]);

  return (
    <div
      ref={ref}
      role="listitem"
      style={{
        position: "absolute",
        top,
        left: 0,
        right: 0,
      }}
    >
      {children}
    </div>
  );
}

export function AtlasHomeVirtualList({
  buildingIds,
  summariesById,
  back,
  selectedId,
  onSelect,
  className,
  scrollSelectedIntoView = true,
  measureHeights = true,
  showThumbnails = true,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const heightsRef = useRef(new Map<string, number>());
  const [offsets, setOffsets] = useState<number[]>([0]);
  const [viewportHeight, setViewportHeight] = useState(480);
  const [scrollTop, setScrollTop] = useState(0);

  useLayoutEffect(() => {
    setOffsets(rebuildOffsets(buildingIds, heightsRef.current));
  }, [buildingIds]);

  const reportHeight = useCallback((id: string, height: number) => {
    const rounded = Math.ceil(height);
    const prev = heightsRef.current.get(id);
    if (prev === rounded) return;
    const index = buildingIds.indexOf(id);
    if (index < 0) return;
    const prevHeight = prev ?? ESTIMATED_ROW_HEIGHT_PX;
    heightsRef.current.set(id, rounded);
    const delta = rounded - prevHeight;
    setOffsets((current) => {
      if (current.length !== buildingIds.length + 1) {
        return rebuildOffsets(buildingIds, heightsRef.current);
      }
      const next = current.slice();
      for (let i = index + 1; i < next.length; i++) {
        next[i] += delta;
      }
      return next;
    });
  }, [buildingIds]);

  const totalHeight = offsets[buildingIds.length] ?? 0;

  const updateRange = useCallback(() => {
    const el = rootRef.current;
    if (!el) return;
    setScrollTop(el.scrollTop);
    setViewportHeight(el.clientHeight || 480);
  }, []);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    updateRange();
    el.addEventListener("scroll", updateRange, { passive: true });
    const ro = new ResizeObserver(() => updateRange());
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", updateRange);
      ro.disconnect();
    };
  }, [updateRange]);

  useLayoutEffect(() => {
    if (!scrollSelectedIntoView || !selectedId) return;
    const index = buildingIds.indexOf(selectedId);
    if (index < 0) return;
    const el = rootRef.current;
    if (!el) return;
    const rowTop = offsets[index] ?? 0;
    const rowBottom = offsets[index + 1] ?? rowTop + ESTIMATED_ROW_HEIGHT_PX;
    if (rowTop < el.scrollTop) {
      el.scrollTop = rowTop;
    } else if (rowBottom > el.scrollTop + el.clientHeight) {
      el.scrollTop = rowBottom - el.clientHeight;
    }
    updateRange();
  }, [buildingIds, offsets, scrollSelectedIntoView, selectedId, updateRange]);

  const overscanTop = Math.max(0, scrollTop - OVERSCAN_PX);
  const overscanBottom = scrollTop + viewportHeight + OVERSCAN_PX;

  // A new result set renders once before its offsets are measured. Never
  // mount the entire catalog while waiting for that layout effect.
  const measured = offsets.length === buildingIds.length + 1;
  const startIndex = measured ? indexAtScrollTop(offsets, buildingIds.length, overscanTop) : 0;
  let endIndex = startIndex;
  while (measured && endIndex < buildingIds.length && (offsets[endIndex] ?? 0) < overscanBottom) {
    endIndex += 1;
  }

  const visibleIds = buildingIds.slice(startIndex, endIndex);

  return (
    <div
      ref={rootRef}
      className={className ?? "atlas-home-list"}
      role="list"
    >
      <div style={{ height: totalHeight, position: "relative" }}>
        {visibleIds.map((id, offset) => {
          const building = summariesById[id];
          if (!building) return null;
          const index = startIndex + offset;
          const top = offsets[index] ?? 0;
          return (
            <VirtualListRow
              key={id}
              id={id}
              top={top}
              measure={measureHeights}
              onHeight={reportHeight}
            >
              <AtlasHomeListRow
                building={building}
                back={back}
                selected={id === selectedId}
                onSelect={onSelect}
                showThumbnail={showThumbnails}
              />
            </VirtualListRow>
          );
        })}
      </div>
    </div>
  );
}