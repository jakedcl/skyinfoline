import Link from "next/link";
import { MapPanel } from "@/components/map-panel";
import { BuildingCardGrid } from "@/components/building-card";
import { ExploreFilterChips, ExploreFilterSidebar } from "@/components/explore-filters";
import { ExploreMobileBar } from "@/components/explore-mobile-bar";
import {
  availableTypes,
  enrichSummaries,
  filterFacetCounts,
  markersFor,
  searchBuildings,
  searchResults,
} from "@/lib/catalog";
import { boroughs, designationNames, eraNames, explorePath, statusGroupNames } from "@/lib/presentation";
import { emptySearchFilters } from "@/lib/search-types";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "/explore",
  "Explore the catalog",
  "Browse New York City buildings with photos, filters, and a live map.",
);

type Params = Record<string, string | string[] | undefined>;

function read(params: Params, key: string) {
  const value = params[key];
  return typeof value === "string" ? value.trim().slice(0, 160) : "";
}

const pageSize = 24;

export default async function ExplorePage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const borough = read(params, "borough");
  const era = read(params, "era");
  const designation = read(params, "designation");
  const status = read(params, "status");
  const type = read(params, "type");
  const style = read(params, "style");
  const architect = read(params, "architect");
  const filters = {
    ...emptySearchFilters(),
    q: read(params, "q"),
    borough: boroughs.some((value) => value === borough) ? borough : "",
    status: Object.hasOwn(statusGroupNames, status) ? status : "",
    era: Object.hasOwn(eraNames, era) ? era : "",
    type: availableTypes.includes(type) ? type : "",
    designation: Object.hasOwn(designationNames, designation) ? designation : "",
    style,
    architect,
    photos: read(params, "photos") === "1" ? "1" : "",
  };
  const pane = read(params, "pane") === "map" ? "map" : "";
  const matches = searchBuildings(filters);
  const facets = filterFacetCounts(filters);
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const requestedPage = Number(read(params, "page"));
  const page = Number.isSafeInteger(requestedPage) ? Math.min(pages, Math.max(1, requestedPage)) : 1;
  const localPath = explorePath({ ...filters, pane, page: page > 1 ? String(page) : "" });
  const markers = markersFor(matches.map(({ record }) => record));
  const results = enrichSummaries(searchResults(matches.slice((page - 1) * pageSize, page * pageSize)));

  return (
    <div className="explore-shell">
      <div className="frame explore-intro">
        <h1>Explore</h1>
        <p className="explore-lede">
          {matches.length.toLocaleString("en-US")} buildings match.
          {markers.features.length > 0 && (
            <> {markers.features.length.toLocaleString("en-US")} on the map.</>
          )}
        </p>
      </div>

      <ExploreMobileBar
        filters={filters}
        pane={pane}
        resultCount={matches.length}
        filterPanel={<ExploreFilterSidebar filters={filters} facets={facets} pane={pane} />}
      />
      <ExploreFilterChips filters={filters} pane={pane} />

      <div className={`explore-workspace${pane === "map" ? " mobile-map" : ""}`}>
        <ExploreFilterSidebar filters={filters} facets={facets} pane={pane} />

        <div className="explore-results">
          {!matches.length && (
            <div className="empty-state">
              <h2>No matching buildings</h2>
              <p>Try fewer filters or a shorter search term.</p>
            </div>
          )}
          {matches.length > 0 && (
            <>
              <BuildingCardGrid buildings={results} back={localPath} />
              {pages > 1 && (
                <nav className="pagination" aria-label="Results pages">
                  {page > 1 ? (
                    <Link href={explorePath({ ...filters, pane, page: String(page - 1) })}>Previous</Link>
                  ) : (
                    <span />
                  )}
                  <span>Page {page} of {pages}</span>
                  {page < pages ? (
                    <Link href={explorePath({ ...filters, pane, page: String(page + 1) })}>Next</Link>
                  ) : (
                    <span />
                  )}
                </nav>
              )}
            </>
          )}
        </div>

        <div className="explore-map-panel">
          {markers.features.length > 0 ? (
            <MapPanel key={localPath} markers={markers} back={localPath} />
          ) : (
            <div className="explore-map-empty">
              <p>No mapped locations in this set.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}