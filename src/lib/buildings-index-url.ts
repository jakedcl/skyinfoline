export type BuildingsIndexSort =
  | "name"
  | "completed"
  | "height"
  | "style"
  | "architect"
  | "landmark"
  | "photos";

export type BuildingsIndexFilters = {
  q: string;
  borough: string;
  status: string;
  era: string;
  style: string;
  architect: string;
  designation: string;
  photo: string;
};

export const buildingsSortOptions: { value: BuildingsIndexSort; label: string }[] = [
  { value: "name", label: "Name" },
  { value: "completed", label: "Completed" },
  { value: "height", label: "Height" },
  { value: "style", label: "Style" },
  { value: "architect", label: "Architect" },
  { value: "landmark", label: "Landmark number" },
  { value: "photos", label: "Photo count" },
];

export function buildingsIndexPath(filters: BuildingsIndexFilters & { sort?: string; order?: string }) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return query ? `/buildings?${query}` : "/buildings";
}