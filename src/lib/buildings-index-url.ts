import type { BuildingsIndexFilters } from "./catalog-filter-url";
import { encodeFilterQuery } from "./filter-query";

export type BuildingsIndexSort =
  | "famous"
  | "name"
  | "completed"
  | "height"
  | "style"
  | "architect"
  | "landmark"
  | "photos";

export type { BuildingsIndexFilters } from "./catalog-filter-url";

export const buildingsSortOptions: { value: BuildingsIndexSort; label: string }[] = [
  { value: "famous", label: "Best known" },
  { value: "name", label: "Name" },
  { value: "completed", label: "Completed" },
  { value: "height", label: "Height" },
  { value: "style", label: "Style" },
  { value: "architect", label: "Architect" },
  { value: "landmark", label: "Landmark number" },
  { value: "photos", label: "Photo count" },
];

export const BUILDINGS_INDEX_PAGE_SIZE = 48;

export type BuildingsIndexPathInput = BuildingsIndexFilters & {
  sort?: string;
  order?: string;
  page?: number;
};

export function buildingsIndexPath(filters: BuildingsIndexPathInput) {
  const { page, ...rest } = filters;
  const query = encodeFilterQuery({ ...rest, page: page && page > 1 ? String(page) : "" });
  return query ? `/buildings?${query}` : "/buildings";
}