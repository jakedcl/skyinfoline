"use client";

import { useRouter } from "next/navigation";
import type { BuildingsIndexFilters, BuildingsIndexSort } from "@/lib/buildings-index-url";
import { buildingsIndexPath } from "@/lib/buildings-index-url";

const CHOICES = [
  ["famous:desc", "Best known first"],
  ["completed:asc", "Oldest first"],
  ["completed:desc", "Newest first"],
  ["height:desc", "Tallest first"],
  ["name:asc", "A to Z"],
] as const;

export function BuildingsSort({ filters, sort, order }: {
  filters: BuildingsIndexFilters; sort: BuildingsIndexSort; order: "asc" | "desc";
}) {
  const router = useRouter();
  const value = `${sort}:${order}`;
  return (
    <label className="br-sort">
      <span>Sort</span>
      <select
        value={value}
        onChange={(event) => {
          const [nextSort, nextOrder] = event.target.value.split(":") as [BuildingsIndexSort, "asc" | "desc"];
          router.push(buildingsIndexPath({ ...filters, sort: nextSort, order: nextOrder }));
        }}
      >
        {CHOICES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        {!CHOICES.some(([key]) => key === value) && <option value={value}>Custom order</option>}
      </select>
    </label>
  );
}
