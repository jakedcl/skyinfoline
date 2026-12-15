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
          <span className="atlas-filter-chip-cue" aria-hidden="true">
            <ChevronRight size={16} />
          </span>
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

export function filterChipsFromState(
  filters: AtlasFilters,
  labels: { era?: string; style?: string; architect?: string },
): FilterChip[] {
  return [
    { id: "borough", label: "Borough", active: Boolean(filters.borough), valueLabel: filters.borough || undefined },
    { id: "era", label: "Era", active: Boolean(filters.era), valueLabel: labels.era },
    {
      id: "style",
      label: "Style",
      active: Boolean(filters.style || filters.styleRec || filters.styleSlug),
      valueLabel: labels.style,
    },
    { id: "arch", label: "Architect", active: Boolean(filters.arch), valueLabel: labels.architect },
    { id: "landmark", label: "Landmark", active: filters.landmark },
    { id: "photo", label: "Has photo", active: filters.photo },
    { id: "all", label: "All filters", active: false },
  ];
}