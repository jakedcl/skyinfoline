"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { AtlasFilters } from "@/lib/atlas-filters";

export type FilterChip = {
  id: keyof AtlasFilters | "all";
  label: string;
  active: boolean;
  valueLabel?: string;
};

type Props = {
  chips: FilterChip[];
  onChip: (id: FilterChip["id"]) => void;
  onClear: () => void;
  filtersActive: boolean;
};

export function FilterBar({ chips, onChip, onClear, filtersActive: hasFilters }: Props) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [showCue, setShowCue] = useState(false);

  useEffect(() => {
    const node = scrollerRef.current;
    if (!node) return;
    const update = () => {
      const overflow = node.scrollWidth - node.clientWidth > 4;
      const atEnd = node.scrollLeft + node.clientWidth >= node.scrollWidth - 4;
      setShowCue(overflow && !atEnd);
    };
    update();
    node.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => {
      node.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [chips]);

  return (
    <div className="atlas-filter-bar">
      <div className={`atlas-filter-chip-row${showCue ? " has-overflow" : ""}`}>
        <div className="atlas-filter-chip-scroll" ref={scrollerRef}>
          {chips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              className={[
                "atlas-filter-chip",
                chip.active || (chip.id !== "all" && chip.valueLabel) ? "is-active" : "",
                chip.id === "all" ? "is-all" : "",
              ].filter(Boolean).join(" ")}
              aria-pressed={chip.id === "all" ? undefined : chip.active || Boolean(chip.valueLabel)}
              onClick={() => onChip(chip.id)}
            >
              {chip.valueLabel ? (
                <>
                  <span className="atlas-filter-chip-kind">{chip.label}</span>
                  <span className="atlas-filter-chip-value">{chip.valueLabel}</span>
                </>
              ) : (
                chip.label
              )}
            </button>
          ))}
        </div>
        {showCue && (
          <button type="button" className="atlas-filter-chip-cue" aria-label="More filters"
            onClick={() => scrollerRef.current?.scrollBy({ left: scrollerRef.current.clientWidth * .8 })}>
            <ChevronRight size={16} />
          </button>
        )}
      </div>
      {hasFilters && (
        <button type="button" className="atlas-filter-clear" onClick={onClear}>
          Clear
        </button>
      )}
    </div>
  );
}

export function clearAtlasFilterChip(filters: AtlasFilters, id: FilterChip["id"]): AtlasFilters {
  if (id === "all") return filters;
  if (id === "style") return { ...filters, style: "", styleRec: "", styleSlug: "" };
  if (id === "landmark") return { ...filters, landmark: false };
  if (id === "photo") return { ...filters, photo: false };
  if (id === "photoNo") return { ...filters, photoNo: false };
  if (id === "q") return { ...filters, q: "" };
  if (id === "status") return { ...filters, status: "" };
  if (id === "designation") return { ...filters, designation: "" };
  if (id === "borough" || id === "era" || id === "arch") return { ...filters, [id]: "" };
  return filters;
}

export function filterChipHasActiveValue(chip: FilterChip, filters: AtlasFilters) {
  if (chip.id === "landmark") return filters.landmark;
  if (chip.id === "photo") return filters.photo;
  if (chip.id === "photoNo") return filters.photoNo;
  return Boolean(chip.valueLabel);
}

export function buildingsMatchCountLabel(count: number) {
  const formatted = count.toLocaleString("en-US");
  return count === 1 ? `${formatted} building matches` : `${formatted} buildings match`;
}

export function filterChipsFromState(
  filters: AtlasFilters,
  labels: {
    era?: string;
    style?: string;
    architect?: string;
    status?: string;
    designation?: string;
  },
): FilterChip[] {
  return [
    { id: "q", label: "Search", active: Boolean(filters.q), valueLabel: filters.q || undefined },
    { id: "borough", label: "Borough", active: Boolean(filters.borough), valueLabel: filters.borough || undefined },
    { id: "era", label: "Era", active: Boolean(filters.era), valueLabel: labels.era },
    { id: "status", label: "Status", active: Boolean(filters.status), valueLabel: labels.status },
    {
      id: "style",
      label: "Style",
      active: Boolean(filters.style || filters.styleRec || filters.styleSlug),
      valueLabel: labels.style,
    },
    { id: "arch", label: "Architect", active: Boolean(filters.arch), valueLabel: labels.architect },
    { id: "landmark", label: "Landmark", active: filters.landmark },
    {
      id: "designation",
      label: "Designation",
      active: Boolean(filters.designation),
      valueLabel: labels.designation,
    },
    { id: "photo", label: "Has photo", active: filters.photo },
    { id: "photoNo", label: "No photo", active: filters.photoNo },
    { id: "all", label: "All filters", active: false },
  ];
}