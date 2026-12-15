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
    <nav className="ref-pagination" aria-label="Buildings index pages">
      <p className="ref-pagination-summary">
        Page {page.toLocaleString("en-US")} of {totalPages.toLocaleString("en-US")}
        {" · "}
        {totalRows.toLocaleString("en-US")} {totalRows === 1 ? "building" : "buildings"} total
      </p>
      <p className="ref-pagination-links">
        {page > 1 ? (
          <Link href={buildingsIndexPath({ ...base, page: page - 1 })}>Previous</Link>
        ) : (
          <span aria-hidden="true">Previous</span>
        )}
        {" · "}
        {page < totalPages ? (
          <Link href={buildingsIndexPath({ ...base, page: page + 1 })}>Next</Link>
        ) : (
          <span aria-hidden="true">Next</span>
        )}
      </p>
    </nav>
  );
}