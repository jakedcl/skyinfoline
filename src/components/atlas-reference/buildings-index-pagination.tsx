import Link from "next/link";
import {
  buildingsIndexPath,
  type BuildingsIndexFilters,
  type BuildingsIndexSort,
} from "@/lib/buildings-index";

export function BuildingsIndexPagination({
  filters,
  sort,
  order,
  page,
  totalPages,
  totalRows,
}: {
  filters: BuildingsIndexFilters;
  sort: BuildingsIndexSort;
  order: "asc" | "desc";
  page: number;
  totalPages: number;
  totalRows: number;
}) {
  if (totalRows <= 0 || totalPages <= 1) return null;

  const base = { ...filters, sort, order };
  return (
    <nav className="br-pages" aria-label="Pages of buildings">
      {page > 1 && <Link className="pl-btn" href={buildingsIndexPath({ ...base, page: page - 1 })}>Back</Link>}
      <span>Page {page.toLocaleString("en-US")} of {totalPages.toLocaleString("en-US")}</span>
      {page < totalPages && <Link className="pl-btn" href={buildingsIndexPath({ ...base, page: page + 1 })}>More</Link>}
    </nav>
  );
}
