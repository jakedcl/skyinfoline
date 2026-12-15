"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { List, Map, SlidersHorizontal } from "lucide-react";
import { explorePath } from "@/lib/presentation";
import type { SearchFilters } from "@/lib/search-types";

export function ExploreMobileBar({
  filters,
  pane,
  resultCount,
  filterPanel,
}: {
  filters: SearchFilters;
  pane: string;
  resultCount: number;
  filterPanel: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const listHref = explorePath({ ...filters, pane: "" });
  const mapHref = explorePath({ ...filters, pane: "map" });

  return (
    <div className="explore-mobile-bar">
      <button className="explore-mobile-filters" type="button" onClick={() => setOpen(true)}>
        <SlidersHorizontal size={17} aria-hidden="true" />
        Filters
      </button>
      <span className="explore-mobile-count">{resultCount.toLocaleString("en-US")} buildings</span>
      <nav className="view-toggle explore-mobile-toggle" aria-label="Results view">
        <Link aria-current={pane === "map" ? undefined : "page"} href={listHref}>
          <List size={16} aria-hidden="true" /> List
        </Link>
        <Link aria-current={pane === "map" ? "page" : undefined} href={mapHref}>
          <Map size={16} aria-hidden="true" /> Map
        </Link>
      </nav>
      {open && (
        <dialog className="filter-drawer" open>
          <div className="filter-drawer-panel">
            <header>
              <h2>Filters</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close filters">×</button>
            </header>
            {filterPanel}
            <button className="button-accent filter-drawer-done" type="button" onClick={() => setOpen(false)}>
              Show results
            </button>
          </div>
          <button className="filter-drawer-backdrop" type="button" aria-label="Close filters" onClick={() => setOpen(false)} />
        </dialog>
      )}
    </div>
  );
}