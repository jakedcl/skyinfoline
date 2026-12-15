export type SearchFilters = {
  q: string;
  borough: string;
  status: string;
  era: string;
  type: string;
  designation: string;
  style: string;
  photos: string;
  architect: string;
};

export function emptySearchFilters(): SearchFilters {
  return {
    q: "",
    borough: "",
    status: "",
    era: "",
    type: "",
    designation: "",
    style: "",
    photos: "",
    architect: "",
  };
}