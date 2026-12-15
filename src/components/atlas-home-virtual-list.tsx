"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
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
};

function buildOffsets(ids: string[], heightForId: (id: string) => number) {
  const offsets = new Array<number>(ids.length + 1);
  offsets[0] = 0;
  for (let i = 0; i < ids.length; i++) {
    offsets[i + 1] = offsets[i] + heightForId(ids[i]);
  }
  return offsets;
}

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

function VirtualListRow({
  id,
  top,
  onHeight,
  children,
}: {
  id: string;
  top: number;
  onHeight: (id: string, height: number) => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const height = el.getBoundingClientRect().height;
      if (height > 0) onHeight(id, height);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [id, onHeight]);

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
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [heightsById, setHeightsById] = useState<Record<string, number>>({});
  const [viewportHeight, setViewportHeight] = useState(480);
  const [scrollTop, setScrollTop] = useState(0);

  const reportHeight = useCallback((id: string, height: number) => {
    const rounded = Math.ceil(height);
    setHeightsById((prev) => {
      if (prev[id] === rounded) return prev;
      return { ...prev, [id]: rounded };
    });
  }, []);

  const offsets = useMemo(() => {
    return buildOffsets(buildingIds, (id) => heightsById[id] ?? ESTIMATED_ROW_HEIGHT_PX);
  }, [buildingIds, heightsById]);

  const totalHeight = offsets[buildingIds.length] ?? 0;

  const updateRange = useCallback(() => {
    const el = rootRef.current;
    if (!el) return;
    setScrollTop(el.scrollTop);
    setViewportHeight(el.clientHeight || 480);
  }, []);

  useEffect(() => {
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
    const rowBottom = offsets[index + 1] ?? rowTop + (heightsById[selectedId] ?? ESTIMATED_ROW_HEIGHT_PX);
    if (rowTop < el.scrollTop) {
      el.scrollTop = rowTop;
    } else if (rowBottom > el.scrollTop + el.clientHeight) {
      el.scrollTop = rowBottom - el.clientHeight;
    }
    updateRange();
  }, [buildingIds, heightsById, offsets, scrollSelectedIntoView, selectedId, updateRange]);

  const overscanTop = Math.max(0, scrollTop - OVERSCAN_PX);
  const overscanBottom = scrollTop + viewportHeight + OVERSCAN_PX;

  const startIndex = indexAtScrollTop(offsets, buildingIds.length, overscanTop);
  let endIndex = startIndex;
  while (endIndex < buildingIds.length && (offsets[endIndex] ?? 0) < overscanBottom) {
    endIndex += 1;
  }

  const visibleIds = buildingIds.slice(startIndex, endIndex);

  return (
    <div
      ref={rootRef}
      className={className ?? "atlas-home-list"}
      role="list"
      aria-busy={buildingIds.length === 0}
    >
      <div style={{ height: totalHeight, position: "relative" }}>
        {visibleIds.map((id, offset) => {
          const building = summariesById[id];
          if (!building) return null;
          const index = startIndex + offset;
          const top = offsets[index] ?? 0;
          return (
            <VirtualListRow key={id} id={id} top={top} onHeight={reportHeight}>
              <AtlasHomeListRow
                building={building}
                back={back}
                selected={id === selectedId}
                onSelect={onSelect}
              />
            </VirtualListRow>
          );
        })}
      </div>
    </div>
  );
}