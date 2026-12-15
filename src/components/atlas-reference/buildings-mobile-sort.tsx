"use client";

import { useRouter } from "next/navigation";
import type { BuildingsIndexFilters, BuildingsIndexSort } from "@/lib/buildings-index-url";
import { buildingsIndexPath, buildingsSortOptions } from "@/lib/buildings-index-url";

export function BuildingsMobileSort({
  filters,
  sort,
  order,
}: {
  filters: BuildingsIndexFilters;
  sort: BuildingsIndexSort;
  order: "asc" | "desc";
}) {
  const router = useRouter();

  return (
    <label className="ref-mobile-sort">
      <span>Sort</span>
      <select
        value={`${sort}:${order}`}
        onChange={(event) => {
          const [nextSort, nextOrder] = event.target.value.split(":") as [BuildingsIndexSort, "asc" | "desc"];
          router.push(buildingsIndexPath({ ...filters, sort: nextSort, order: nextOrder }));
        }}
      >
        {buildingsSortOptions.flatMap((option) => [
          <option key={`${option.value}-asc`} value={`${option.value}:asc`}>
            {option.label} (A→Z / low→high)
          </option>,
          <option key={`${option.value}-desc`} value={`${option.value}:desc`}>
            {option.label} (Z→A / high→low)
          </option>,
        ])}
      </select>
    </label>
  );
}