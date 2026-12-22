import Link from "next/link";
import type { BuildingsIndexFilters } from "@/lib/buildings-index";
import { buildingsIndexPath, buildingsFilterFacets } from "@/lib/buildings-index";

export function BuildingsIndexFiltersForm({
  filters,
  sort,
  order,
}: {
  filters: BuildingsIndexFilters;
  sort: string;
  order: string;
}) {
  const facets = buildingsFilterFacets(filters);

  return (
    <form className="ref-filter-form" action="/buildings" method="get" aria-label="Filter buildings">
      <input type="hidden" name="sort" value={sort} />
      <input type="hidden" name="order" value={order} />
      <label>
        <span>Search</span>
        <input type="search" name="q" placeholder="Name or address" defaultValue={filters.q} autoComplete="off" />
      </label>
      <label>
        <span>Borough</span>
        <select name="borough" defaultValue={filters.borough}>
          <option value="">All ({facets.total.toLocaleString("en-US")})</option>
          {facets.boroughs.map((item) => (
            <option key={item.name} value={item.name}>
              {item.name} ({item.count.toLocaleString("en-US")})
            </option>
          ))}
        </select>
      </label>
      {(["type", "district"] as const).map((key) => facets[key].length > 0 && (
        <label key={key}>
          <span>{key === "type" ? "Building type" : "Historic district"}</span>
          <select name={key} defaultValue={filters[key]}>
            <option value="">All</option>
            {facets[key].map(({ name, count }) => (
              <option key={name} value={name}>{name} ({count.toLocaleString("en-US")})</option>
            ))}
          </select>
        </label>
      ))}
      <label>
        <span>Status</span>
        <select name="status" defaultValue={filters.status}>
          <option value="">All</option>
          {facets.statuses.map((item) => (
            <option key={item.key} value={item.key}>
              {item.name} ({item.count.toLocaleString("en-US")})
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Era</span>
        <select name="era" defaultValue={filters.era}>
          <option value="">All</option>
          {facets.eras.map((item) => (
            <option key={item.key} value={item.key}>
              {item.name} ({item.count.toLocaleString("en-US")})
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Style</span>
        <select name="style" defaultValue={filters.style}>
          <option value="">All</option>
          {facets.styles.map((item) => (
            <option key={item.slug} value={item.slug}>
              {item.name} ({item.count.toLocaleString("en-US")})
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Architect</span>
        <select name="architect" defaultValue={filters.architect}>
          <option value="">All</option>
          {facets.architects.map((item) => (
            <option key={item.slug} value={item.slug}>
              {item.name} ({item.count.toLocaleString("en-US")})
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Designation</span>
        <select name="designation" defaultValue={filters.designation}>
          <option value="">Any</option>
          {facets.designations.map((item) => (
            <option key={item.key} value={item.key}>
              {item.name} ({item.count.toLocaleString("en-US")})
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Photo</span>
        <select name="photo" defaultValue={filters.photo}>
          <option value="">Any</option>
          <option value="yes">Has photo ({facets.photos.yes.toLocaleString("en-US")})</option>
          <option value="no">No photo ({facets.photos.no.toLocaleString("en-US")})</option>
        </select>
      </label>
      <button type="submit" className="button-accent">Apply</button>
      {Object.values(filters).some(Boolean) && (
        <Link
          className="ref-clear-filters"
          href={buildingsIndexPath({
            q: "",
            type: "",
            district: "",
            borough: "",
            status: "",
            era: "",
            style: "",
            architect: "",
            designation: "",
            photo: "",
            sort,
            order,
          })}
        >
          Clear
        </Link>
      )}
    </form>
  );
}