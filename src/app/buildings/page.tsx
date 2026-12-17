import Link from "next/link";
import { BuildingsFilterTokens } from "@/components/atlas-reference/filter-tokens";
import { BuildingsIndexFiltersForm } from "@/components/atlas-reference/buildings-index-filters";
import { BuildingsIndexCards, BuildingsIndexTable } from "@/components/atlas-reference/buildings-index-table";
import { BuildingsIndexPagination } from "@/components/atlas-reference/buildings-index-pagination";
import { BuildingsMobileSort } from "@/components/atlas-reference/buildings-mobile-sort";
import {
  filterBuildingsIndexRows,
  mapHomePathFromBuildingsFilters,
  paginateBuildingsIndexRows,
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
  const { filters, sort, order, page } = readBuildingsIndexParams(params);
  const filtered = filterBuildingsIndexRows(filters);
  const sorted = sortBuildingsIndexRows(filtered, sort, order);
  const { rows: pageRows, page: currentPage, totalPages } = paginateBuildingsIndexRows(sorted, page);
  const mappedCount = sorted.filter(row => row.mapped).length;
  const counts = referenceCatalogCounts();

  return (
    <div className="frame ref-page">
      <h1>Buildings</h1>
      <p className="ref-lead">
        {counts.buildings.toLocaleString("en-US")} published buildings.
      </p>

      <BuildingsIndexFiltersForm filters={filters} sort={sort} order={order} />
      <BuildingsFilterTokens filters={filters} sort={sort} order={order} />

      <div className="ref-result-bar">
        <p>
          <strong>{sorted.length.toLocaleString("en-US")}</strong>
          {sorted.length === 1 ? " row" : " rows"}
        </p>
        {mappedCount > 0 && (
          <Link className="text-link" href={mapHomePathFromBuildingsFilters(filters)}>
            Show {mappedCount.toLocaleString("en-US")} on map
          </Link>
        )}
      </div>

      <BuildingsMobileSort filters={filters} sort={sort} order={order} />

      <BuildingsIndexPagination
        filters={filters}
        sort={sort}
        order={order}
        page={currentPage}
        totalPages={totalPages}
        totalRows={sorted.length}
      />

      <div className="ref-desktop-only">
        <BuildingsIndexTable page={currentPage} rows={pageRows} filters={filters} sort={sort} order={order} />
      </div>
      <div className="ref-mobile-only">
        <BuildingsIndexCards page={currentPage} rows={pageRows} filters={filters} sort={sort} order={order} />
      </div>

      <BuildingsIndexPagination
        filters={filters}
        sort={sort}
        order={order}
        page={currentPage}
        totalPages={totalPages}
        totalRows={sorted.length}
      />
    </div>
  );
}