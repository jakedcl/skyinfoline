export type BuildingsIndexSort =
  | "famous"
  | "name"
  | "completed"
  | "height"
  | "style"
  | "architect"
  | "landmark"
  | "photos";

export type BuildingsIndexFilters = {
  q: string;
  type: string;
  district: string;
  borough: string;
  status: string;
  era: string;
  style: string;
  architect: string;
  designation: string;
  photo: string;
};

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
  const params = new URLSearchParams();
  const { page, ...rest } = filters;
  for (const [key, value] of Object.entries(rest)) {
    if (value) params.set(key, value);
  }
  if (page && page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/buildings?${query}` : "/buildings";
}