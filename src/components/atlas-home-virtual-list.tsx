"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AtlasHomeListRow } from "@/components/atlas-home-list-row";
import type { AtlasListBuilding } from "@/lib/atlas-home-data";

/** Approximate row block height (row + “Open page” link); slight underestimate is safer for scroll range. */
const ROW_HEIGHT_PX = 90;
const OVERSCAN_ROWS = 10;

type Props = {
  buildingIds: string[];
  summariesById: Record<string, AtlasListBuilding>;
  back: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  className?: string;
  scrollSelectedIntoView?: boolean;
};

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
  const [viewportHeight, setViewportHeight] = useState(480);
  const [scrollTop, setScrollTop] = useState(0);
  const listLengthRef = useRef(buildingIds.length);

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

  useEffect(() => {
    if (buildingIds.length === listLengthRef.current) return;
    listLengthRef.current = buildingIds.length;
    updateRange();
  }, [buildingIds.length, updateRange]);

  useLayoutEffect(() => {
    if (!scrollSelectedIntoView || !selectedId) return;
    const index = buildingIds.indexOf(selectedId);
    if (index < 0) return;
    const el = rootRef.current;
    if (!el) return;
    const rowTop = index * ROW_HEIGHT_PX;
    const rowBottom = rowTop + ROW_HEIGHT_PX;
    if (rowTop < el.scrollTop) {
      el.scrollTop = rowTop;
    } else if (rowBottom > el.scrollTop + el.clientHeight) {
      el.scrollTop = rowBottom - el.clientHeight;
    }
    updateRange();
  }, [buildingIds, scrollSelectedIntoView, selectedId, updateRange]);

  const totalHeight = buildingIds.length * ROW_HEIGHT_PX;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT_PX) - OVERSCAN_ROWS);
  const endIndex = Math.min(
    buildingIds.length,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT_PX) + OVERSCAN_ROWS,
  );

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
          return (
            <div
              key={id}
              role="listitem"
              style={{
                position: "absolute",
                top: index * ROW_HEIGHT_PX,
                left: 0,
                right: 0,
                minHeight: ROW_HEIGHT_PX,
              }}
            >
              <AtlasHomeListRow
                building={building}
                back={back}
                selected={id === selectedId}
                onSelect={onSelect}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}