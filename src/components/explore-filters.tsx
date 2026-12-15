import Link from "next/link";
import { designationNames, eraNames, explorePath, statusGroupNames } from "@/lib/presentation";
import type { SearchFilters } from "@/lib/search-types";

export type FacetCounts = {
  boroughs: { id: string; label: string; count: number }[];
  statuses: { id: string; label: string; count: number }[];
  eras: { id: string; label: string; count: number }[];
  types: { id: string; label: string; count: number }[];
  styles: { id: string; label: string; count: number }[];
  designations: { id: string; label: string; count: number }[];
  photos: { with: number; without: number };
};

function filterLink(current: SearchFilters, next: Partial<SearchFilters>, pane?: string) {
  return explorePath({ ...current, ...next, pane: pane ?? "" });
}

export function ExploreFilterChips({
  filters,
  pane,
}: {
  filters: SearchFilters;
  pane: string;
}) {
  const chips: { key: string; label: string; href: string }[] = [];
  if (filters.q) chips.push({ key: "q", label: `“${filters.q}”`, href: filterLink(filters, { q: "" }, pane) });
  if (filters.borough) chips.push({ key: "borough", label: filters.borough, href: filterLink(filters, { borough: "" }, pane) });
  if (filters.status) {
    chips.push({
      key: "status",
      label: statusGroupNames[filters.status as keyof typeof statusGroupNames] ?? filters.status,
      href: filterLink(filters, { status: "" }, pane),
    });
  }
  if (filters.era) chips.push({ key: "era", label: eraNames[filters.era] ?? filters.era, href: filterLink(filters, { era: "" }, pane) });
  if (filters.type) chips.push({ key: "type", label: filters.type, href: filterLink(filters, { type: "" }, pane) });
  if (filters.designation) {
    chips.push({
      key: "designation",
      label: designationNames[filters.designation] ?? filters.designation,
      href: filterLink(filters, { designation: "" }, pane),
    });
  }
  if (filters.style) chips.push({ key: "style", label: filters.style, href: filterLink(filters, { style: "" }, pane) });
  if (filters.architect) chips.push({ key: "architect", label: filters.architect, href: filterLink(filters, { architect: "" }, pane) });
  if (filters.photos === "1") chips.push({ key: "photos", label: "With photos", href: filterLink(filters, { photos: "" }, pane) });

  if (!chips.length) return null;
  return (
    <div className="filter-chips" aria-label="Active filters">
      {chips.map((chip) => (
        <Link key={chip.key} className="filter-chip" href={chip.href}>
          {chip.label} <span aria-hidden="true">×</span>
        </Link>
      ))}
      <Link className="filter-chip filter-chip-clear" href={explorePath({ pane })}>Clear all</Link>
    </div>
  );
}

export function ExploreFilterSidebar({
  filters,
  facets,
  pane,
}: {
  filters: SearchFilters;
  facets: FacetCounts;
  pane: string;
}) {
  return (
    <aside className="explore-sidebar" aria-label="Filters">
      <div className="explore-sidebar-block">
        <h2>Borough</h2>
        <ul>
          <li>
            <Link href={filterLink(filters, { borough: "" }, pane)} aria-current={!filters.borough ? "page" : undefined}>
              All boroughs
            </Link>
          </li>
          {facets.boroughs.filter((item) => item.count > 0).map((item) => (
            <li key={item.id}>
              <Link
                href={filterLink(filters, { borough: item.id }, pane)}
                aria-current={filters.borough === item.id ? "page" : undefined}
              >
                {item.label} <span>{item.count.toLocaleString("en-US")}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="explore-sidebar-block">
        <h2>Status</h2>
        <ul>
          <li>
            <Link href={filterLink(filters, { status: "" }, pane)} aria-current={!filters.status ? "page" : undefined}>
              All statuses
            </Link>
          </li>
          {facets.statuses.filter((item) => item.count > 0).map((item) => (
            <li key={item.id}>
              <Link
                href={filterLink(filters, { status: item.id }, pane)}
                aria-current={filters.status === item.id ? "page" : undefined}
              >
                {item.label} <span>{item.count.toLocaleString("en-US")}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="explore-sidebar-block">
        <h2>Era</h2>
        <ul>
          <li>
            <Link href={filterLink(filters, { era: "" }, pane)} aria-current={!filters.era ? "page" : undefined}>
              All eras
            </Link>
          </li>
          {facets.eras.filter((item) => item.count > 0).map((item) => (
            <li key={item.id}>
              <Link
                href={filterLink(filters, { era: item.id }, pane)}
                aria-current={filters.era === item.id ? "page" : undefined}
              >
                {item.label} <span>{item.count.toLocaleString("en-US")}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="explore-sidebar-block">
        <h2>Building type</h2>
        <ul>
          <li>
            <Link href={filterLink(filters, { type: "" }, pane)} aria-current={!filters.type ? "page" : undefined}>
              All types
            </Link>
          </li>
          {facets.types.filter((item) => item.count > 0).map((item) => (
            <li key={item.id}>
              <Link
                href={filterLink(filters, { type: item.id }, pane)}
                aria-current={filters.type === item.id ? "page" : undefined}
              >
                {item.label} <span>{item.count.toLocaleString("en-US")}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="explore-sidebar-block">
        <h2>Designation</h2>
        <ul>
          <li>
            <Link href={filterLink(filters, { designation: "" }, pane)} aria-current={!filters.designation ? "page" : undefined}>
              Any
            </Link>
          </li>
          {facets.designations.filter((item) => item.count > 0).map((item) => (
            <li key={item.id}>
              <Link
                href={filterLink(filters, { designation: item.id }, pane)}
                aria-current={filters.designation === item.id ? "page" : undefined}
              >
                {item.label} <span>{item.count.toLocaleString("en-US")}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="explore-sidebar-block">
        <h2>Style</h2>
        <ul>
          <li>
            <Link href={filterLink(filters, { style: "" }, pane)} aria-current={!filters.style ? "page" : undefined}>
              All styles
            </Link>
          </li>
          {facets.styles.filter((item) => item.count > 0).map((item) => (
            <li key={item.id}>
              <Link
                href={filterLink(filters, { style: item.id }, pane)}
                aria-current={filters.style === item.id ? "page" : undefined}
              >
                {item.label} <span>{item.count.toLocaleString("en-US")}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="explore-sidebar-block">
        <h2>Photos</h2>
        <Link
          className="photos-toggle"
          href={filterLink(filters, { photos: filters.photos === "1" ? "" : "1" }, pane)}
          aria-pressed={filters.photos === "1"}
        >
          <span>Only with photos</span>
          <span className="photos-toggle-count">{facets.photos.with.toLocaleString("en-US")}</span>
        </Link>
      </div>
    </aside>
  );
}