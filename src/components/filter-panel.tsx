"use client";

import { buildingsMatchCountLabel } from "@/components/filter-bar";
import type { AtlasFilters } from "@/lib/atlas-filters";
import { EMPTY_ATLAS_FILTERS } from "@/lib/atlas-filters";
import type { FacetOption } from "@/lib/atlas-filter-facets";

type Props = {
  open: boolean;
  variant: "desktop" | "sheet";
  filters: AtlasFilters;
  totalCount: number;
  boroughs: FacetOption[];
  eras: FacetOption[];
  styles: FacetOption[];
  architects: FacetOption[];
  landmarkCount: number;
  photoCount: number;
  onChange: (filters: AtlasFilters) => void;
  onClose: () => void;
};

function FacetSection({
  title,
  options,
  value,
  onPick,
}: {
  title: string;
  options: FacetOption[];
  value: string;
  onPick: (value: string) => void;
}) {
  const visible = options.filter((option) => option.count > 0).slice(0, 40);
  if (!visible.length) return null;
  return (
    <section className="atlas-filter-section">
      <h3>{title}</h3>
      <ul className="atlas-filter-options">
        {visible.map((option) => (
          <li key={option.value}>
            <button
              type="button"
              className={value === option.value ? "is-selected" : undefined}
              aria-pressed={value === option.value}
              onClick={() => onPick(value === option.value ? "" : option.value)}
            >
              <span>{option.label}</span>
              <span className="atlas-filter-count">{option.count.toLocaleString("en-US")}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FilterPanel({
  open,
  variant,
  filters,
  totalCount,
  boroughs,
  eras,
  styles,
  architects,
  landmarkCount,
  photoCount,
  onChange,
  onClose,
}: Props) {
  if (!open) return null;

  const shellClass = ["atlas-filter-panel", `is-${variant}`].join(" ");

  return (
  <>
    {variant === "sheet" && (
      <button type="button" className="atlas-filter-backdrop" aria-label="Close filters" onClick={onClose} />
    )}
    <aside className={shellClass} aria-label="All filters">
      <header className="atlas-filter-panel-head">
        <div>
          <h2>Filters</h2>
          <p role="status" aria-live="polite">
            {buildingsMatchCountLabel(totalCount)}
          </p>
        </div>
        <button type="button" className="atlas-filter-panel-close" onClick={onClose} aria-label="Close filters">
          ×
        </button>
      </header>

      <div className="atlas-filter-panel-body">
        <FacetSection
          title="Borough"
          options={boroughs}
          value={filters.borough}
          onPick={(borough) => onChange({ ...filters, borough })}
        />
        <FacetSection
          title="Era"
          options={eras}
          value={filters.era}
          onPick={(era) => onChange({ ...filters, era })}
        />
        <FacetSection
          title="Style"
          options={styles}
          value={filters.style}
          onPick={(style) => onChange({ ...filters, style, styleRec: "", styleSlug: "" })}
        />
        <FacetSection
          title="Architect"
          options={architects}
          value={filters.arch}
          onPick={(arch) => onChange({ ...filters, arch })}
        />

        <section className="atlas-filter-section">
          <h3>More</h3>
          <ul className="atlas-filter-options">
            <li>
              <button
                type="button"
                className={filters.landmark ? "is-selected" : undefined}
                aria-pressed={filters.landmark}
                onClick={() => onChange({ ...filters, landmark: !filters.landmark })}
              >
                <span>Landmark</span>
                <span className="atlas-filter-count">{landmarkCount.toLocaleString("en-US")}</span>
              </button>
            </li>
            <li>
              <button
                type="button"
                className={filters.photo ? "is-selected" : undefined}
                aria-pressed={filters.photo}
                onClick={() => onChange({ ...filters, photo: !filters.photo })}
              >
                <span>Has photo</span>
                <span className="atlas-filter-count">{photoCount.toLocaleString("en-US")}</span>
              </button>
            </li>
          </ul>
        </section>
      </div>

      <footer className="atlas-filter-panel-foot">
        <button type="button" className="atlas-filter-clear-all" onClick={() => onChange(EMPTY_ATLAS_FILTERS)}>
          Clear
        </button>
      </footer>
    </aside>
  </>
  );
}