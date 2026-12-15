import Link from "next/link";
import { BuildingsFilterTokens } from "@/components/atlas-reference/filter-tokens";
import { BuildingsIndexFiltersForm } from "@/components/atlas-reference/buildings-index-filters";
import { BuildingsIndexCards, BuildingsIndexTable } from "@/components/atlas-reference/buildings-index-table";
import { BuildingsMobileSort } from "@/components/atlas-reference/buildings-mobile-sort";
import {
  filterBuildingsIndexRows,
  mapHomePathFromBuildingsFilters,
  readBuildingsIndexParams,
  sortBuildingsIndexRows,
} from "@/lib/buildings-index";
import { referenceCatalogCounts } from "@/lib/atlas-reference";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "/buildings",
  "Buildings index",
  "Sortable table of every published catalog building with filters and map links.",
);

type Params = Record<string, string | string[] | undefined>;

export default async function BuildingsIndexPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const { filters, sort, order } = readBuildingsIndexParams(params);
  const filtered = filterBuildingsIndexRows(filters);
  const rows = sortBuildingsIndexRows(filtered, sort, order);
  const counts = referenceCatalogCounts();

  return (
    <div className="frame ref-page">
      <h1>Buildings</h1>
      <p className="ref-lead">
        {counts.buildings.toLocaleString("en-US")} published buildings. Sorting uses URL query parameters so it works without JavaScript.
      </p>

      <BuildingsIndexFiltersForm filters={filters} sort={sort} order={order} />
      <BuildingsFilterTokens filters={filters} sort={sort} order={order} />

      <div className="ref-result-bar">
        <p>
          <strong>{rows.length.toLocaleString("en-US")}</strong>
          {rows.length === 1 ? " row" : " rows"}
        </p>
        <Link className="text-link" href={mapHomePathFromBuildingsFilters(filters)}>
          Show these on the 3D map
        </Link>
      </div>

      <BuildingsMobileSort filters={filters} sort={sort} order={order} />

      <div className="ref-desktop-only">
        <BuildingsIndexTable rows={rows} filters={filters} sort={sort} order={order} />
      </div>
      <div className="ref-mobile-only">
        <BuildingsIndexCards rows={rows} filters={filters} sort={sort} order={order} />
      </div>
    </div>
  );
}