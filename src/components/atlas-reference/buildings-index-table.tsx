import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";
import {
  buildingsIndexPath,
  type BuildingsIndexFilters,
  type BuildingsIndexRow,
  type BuildingsIndexSort,
} from "@/lib/buildings-index";
import { buildingPath } from "@/lib/presentation";
import { atlasHomePath } from "@/lib/atlas-selection-url";

function dash(value: string | number | null | undefined) {
  if (value == null || value === "" || value === 0) return "—";
  return value;
}

function sortHref(
  filters: BuildingsIndexFilters,
  sort: BuildingsIndexSort,
  order: "asc" | "desc",
  column: BuildingsIndexSort,
) {
  const nextOrder = sort === column && order === "asc" ? "desc" : "asc";
  return buildingsIndexPath({ ...filters, sort: column, order: nextOrder });
}

function SortIndicator({ active, order }: { active: boolean; order: "asc" | "desc" }) {
  if (!active) return null;
  return order === "asc" ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />;
}

export function BuildingsIndexTable({
  rows,
  page,
  filters,
  sort,
  order,
}: {
  rows: BuildingsIndexRow[];
  page: number;
  filters: BuildingsIndexFilters;
  sort: BuildingsIndexSort;
  order: "asc" | "desc";
}) {
  const back = buildingsIndexPath({ ...filters, sort, order, page });

  const columns: { key: BuildingsIndexSort; label: string; className?: string }[] = [
    { key: "name", label: "Name" },
    { key: "completed", label: "Completed" },
    { key: "height", label: "Height (ft)" },
    { key: "style", label: "Style" },
    { key: "architect", label: "Architect (recorded)" },
    { key: "landmark", label: "Landmark no." },
    { key: "photos", label: "Photos" },
  ];

  return (
    <div className="ref-table-wrap">
      <table className="ref-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col">
                <Link href={sortHref(filters, sort, order, column.key)}>
                  {column.label}
                  <SortIndicator active={sort === column.key} order={order} />
                </Link>
              </th>
            ))}
            <th scope="col">Map</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <th scope="row">
                <Link prefetch={false} href={buildingPath(row.id, back)}>{row.name}</Link>
              </th>
              <td>{dash(row.completed)}</td>
              <td>{dash(row.heightFt ? Math.round(row.heightFt) : null)}</td>
              <td>{dash(row.style)}</td>
              <td>{dash(row.architect)}</td>
              <td>{dash(row.landmark)}</td>
              <td>{dash(row.photos || null)}</td>
              <td>
                {row.mapped ? (
                  <Link prefetch={false} href={atlasHomePath({ sel: row.id })} className="ref-map-link" aria-label={`Map ${row.name}`}>
                    Map
                  </Link>
                ) : <span title="Location unavailable">—</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BuildingsIndexCards({
  rows,
  page,
  filters,
  sort,
  order,
}: {
  rows: BuildingsIndexRow[];
  page: number;
  filters: BuildingsIndexFilters;
  sort: BuildingsIndexSort;
  order: "asc" | "desc";
}) {
  const back = buildingsIndexPath({ ...filters, sort, order, page });
  return (
    <ul className="ref-building-cards">
      {rows.map((row) => (
        <li key={row.id}>
          <div className="ref-building-card-head">
            <Link prefetch={false} href={buildingPath(row.id, back)}>
              <strong>{row.name}</strong>
            </Link>
            {row.mapped ? (
                  <Link prefetch={false} href={atlasHomePath({ sel: row.id })} className="ref-map-link" aria-label={`Map ${row.name}`}>
                    Map
                  </Link>
                ) : <span title="Location unavailable">—</span>}
          </div>
          <dl>
            <div><dt>Completed</dt><dd>{dash(row.completed)}</dd></div>
            <div><dt>Height</dt><dd>{dash(row.heightFt ? `${Math.round(row.heightFt)} ft` : null)}</dd></div>
            <div><dt>Style</dt><dd>{dash(row.style)}</dd></div>
            <div><dt>Architect</dt><dd>{dash(row.architect)}</dd></div>
            <div><dt>Landmark</dt><dd>{dash(row.landmark)}</dd></div>
            <div><dt>Photos</dt><dd>{dash(row.photos || null)}</dd></div>
          </dl>
        </li>
      ))}
    </ul>
  );
}