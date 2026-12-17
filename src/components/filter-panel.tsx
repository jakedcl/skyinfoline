"use client";

import { useEffect, useRef, useState } from "react";
import { statusGroupNames } from "@/lib/presentation";
import { buildingsMatchCountLabel, type FilterChip } from "@/components/filter-bar";
import type { AtlasFilters } from "@/lib/atlas-filters";
import { EMPTY_ATLAS_FILTERS } from "@/lib/atlas-filters";
import type { FacetOption } from "@/lib/atlas-filter-facets";

type Props = {
  open: boolean;
  section: FilterChip["id"];
  onShow: () => void;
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
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);
  const available = options.filter(option => option.count > 0 || option.value === value);
  const visible = available.filter(option => option.label.toLowerCase().includes(query.trim().toLowerCase()));
  const searchable = title === "Architect" || title === "Style";
  return (
    <section className="atlas-filter-section" data-section={title === "Architect" ? "arch" : title.toLowerCase()}>
      <h3>{title}</h3>
      {searchable && (
        <input type="search" aria-label={`Find ${title.toLowerCase()}`} placeholder={`Find ${title.toLowerCase()}…`}
          value={query} onChange={event => setQuery(event.target.value)} />
      )}
      {!visible.length && <p>No matching options</p>}
      <ul className="atlas-filter-options">
        {(expanded ? visible : visible.slice(0, 12)).map((option) => (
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
      {visible.length > 12 && (
        <button className="text-link" onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show fewer" : `Show all ${visible.length}`}
        </button>
      )}
    </section>
  );
}

export function FilterPanel({
  open,
  section,
  onShow,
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
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const target = body.current?.querySelector<HTMLElement>(`[data-section="${section === "all" ? "q" : section}"]`);
    target?.scrollIntoView({ block: "start" });
    if (section !== "all") target?.querySelector<HTMLElement>("input,select,button")?.focus({ preventScroll: true });
  }, [open, section]);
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

      <div className="atlas-filter-panel-body" ref={body}>
        <label className="atlas-filter-section" data-section="q">
          Building name or address
          <input type="search" value={filters.q} maxLength={200} placeholder="Search buildings…"
            onChange={event => onChange({ ...filters, q: event.target.value })} />
        </label>
        <label className="atlas-filter-section" data-section="status">
          Status
          <select value={filters.status} onChange={event => onChange({ ...filters, status: event.target.value as AtlasFilters["status"] })}>
            <option value="">All statuses</option>
            {Object.entries(statusGroupNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="atlas-filter-section" data-section="designation">
          Designation
          <select value={filters.designation} onChange={event => onChange({ ...filters, designation: event.target.value as AtlasFilters["designation"] })}>
            <option value="">All designations</option>
            <option value="district">Historic district</option>
            <option value="nrhp">National Register</option>
          </select>
        </label>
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
                onClick={() => onChange({ ...filters, photo: !filters.photo, photoNo: false })}
              >
                <span>Has photo</span>
                <span className="atlas-filter-count">{photoCount.toLocaleString("en-US")}</span>
              </button>
            </li>
            <li>
              <button type="button" aria-pressed={filters.photoNo} className={filters.photoNo ? "is-selected" : undefined}
                onClick={() => onChange({ ...filters, photoNo: !filters.photoNo, photo: false })}>
                No photo
              </button>
            </li>
          </ul>
        </section>
      </div>

      <footer className="atlas-filter-panel-foot">
        <button type="button" className="atlas-filter-clear-all" onClick={() => onChange(EMPTY_ATLAS_FILTERS)}>
          Clear
        </button>
        <button type="button" className="atlas-filter-show" disabled={!totalCount} onClick={onShow}>Show on map</button>
      </footer>
    </aside>
  </>
  );
}