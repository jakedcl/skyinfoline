import Link from "next/link";
import { BuildingsFilterTokens } from "@/components/atlas-reference/filter-tokens";
import { BuildingsIndexFiltersForm } from "@/components/atlas-reference/buildings-index-filters";
import { BuildingsIndexPagination } from "@/components/atlas-reference/buildings-index-pagination";
import { BuildingsSort } from "@/components/atlas-reference/buildings-sort";
import { BrowsePage, BuildingTile } from "@/components/play/browse";
import {
  buildingsIndexPath,
  filterBuildingsIndexRows,
  mapHomePathFromBuildingsFilters,
  paginateBuildingsIndexRows,
  readBuildingsIndexParams,
  sortBuildingsIndexRows,
} from "@/lib/buildings-index";
import { referenceBuildingCard } from "@/lib/atlas-reference";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "/buildings",
  "All buildings",
  "Every New York City building in the catalog, best known first, with filters by borough, era, style and architect.",
);

type Params = Record<string, string | string[] | undefined>;

export default async function BuildingsIndexPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const { filters, sort, order, page } = readBuildingsIndexParams(params);
  const filtered = filterBuildingsIndexRows(filters);
  const sorted = sortBuildingsIndexRows(filtered, sort, order);
  const { rows: pageRows, page: currentPage, totalPages } = paginateBuildingsIndexRows(sorted, page);
  const mappedCount = sorted.filter(row => row.mapped).length;

  const back = buildingsIndexPath({ ...filters, sort, order, page: currentPage });
  const filtering = Object.values(filters).some(Boolean);

  return (
    <BrowsePage title="All the buildings" current="/buildings">
      <details className="br-more br-filters">
        <summary>Narrow it down</summary>
        <BuildingsIndexFiltersForm filters={filters} sort={sort} order={order} />
      </details>
      <BuildingsFilterTokens filters={filters} sort={sort} order={order} />

      <div className="br-bar">
        <p><strong>{sorted.length.toLocaleString("en-US")}</strong> {sorted.length === 1 ? "building" : "buildings"}</p>
        {filtering && mappedCount > 0 && (
          <Link className="pl-btn is-red" href={mapHomePathFromBuildingsFilters(filters)}>Light up {mappedCount.toLocaleString("en-US")} on the map</Link>
        )}
        <BuildingsSort filters={filters} sort={sort} order={order} />
      </div>

      {pageRows.length > 0 ? (
        <ul className="br-grid">
          {pageRows.map((row) => {
            const card = referenceBuildingCard(row.id);
            return card && <li key={row.id}><BuildingTile building={card} back={back} /></li>;
          })}
        </ul>
      ) : <p className="br-lead">Nothing matches all of that. Try removing a filter.</p>}

      <BuildingsIndexPagination
        filters={filters}
        sort={sort}
        order={order}
        page={currentPage}
        totalPages={totalPages}
        totalRows={sorted.length}
      />
    </BrowsePage>
  );
}
