import Link from "next/link";
import { AtlasHomeClient } from "@/components/atlas-home-client";
import { AtlasHomeListRow } from "@/components/atlas-home-list-row";
import {
  allLocatedSummaries,
  atlasCatalogMarkers,
  boroughLabelGeoJson,
  buildingsInAtlasViewport,
} from "@/lib/atlas-home-data";
import { serializeAtlasCamera } from "@/lib/atlas-camera";
import { parseAtlasFilters, writeAtlasFilters } from "@/lib/atlas-filters";
import { atlasSearch } from "@/lib/atlas";
import { parseAtlasPanelTab } from "@/lib/atlas-selection-url";
import { homeDescription, homeTitle, pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "/",
  homeTitle,
  "Explore New York City buildings on a citywide 3D map. Browse catalog entries in view and open building pages for architecture, history, and sources.",
);

type Params = Record<string, string | string[] | undefined>;

function readAt(params: Params) {
  const value = params.at;
  return typeof value === "string" ? value : undefined;
}

function readSel(params: Params) {
  const value = params.sel;
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readTab(params: Params) {
  const value = params.tab;
  return parseAtlasPanelTab(typeof value === "string" ? value : undefined);
}

export default async function Home({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const atParam = readAt(params);
  const initialSel = readSel(params);
  const initialTab = readTab(params);
  const filterParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") filterParams.set(key, value);
  }
  const initialFilters = parseAtlasFilters(filterParams);
  const searchIndex = atlasSearch();
  const styleNames = Object.fromEntries(searchIndex.styles.map((row) => [row.key, row.name]));
  const architectNames = Object.fromEntries(searchIndex.architects.map((row) => [row.key, row.name]));
  const { buildings, count, camera } = buildingsInAtlasViewport(atParam, undefined, initialSel);
  const backSearch = new URLSearchParams();
  backSearch.set("at", serializeAtlasCamera(camera));
  if (initialSel) backSearch.set("sel", initialSel);
  if (initialSel && initialTab !== "nearby") backSearch.set("tab", initialTab);
  writeAtlasFilters(backSearch, initialFilters);
  const backAt = `/?${backSearch.toString()}`;
  const markers = atlasCatalogMarkers();
  const boroughLabels = boroughLabelGeoJson();
  const summaries = allLocatedSummaries();
  const summariesById = Object.fromEntries(summaries.map((item) => [item.id, item]));

  return (
    <div className="atlas-home">
      <script
        dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }}
      />
      <AtlasHomeClient
        initialCamera={camera}
        initialBuildings={buildings}
        initialCount={count}
        initialSel={initialSel}
        initialTab={initialTab}
        initialFilters={initialFilters}
        initialAtFromUrl={Boolean(atParam)}
        styleNames={styleNames}
        architectNames={architectNames}
        markers={markers}
        boroughLabels={boroughLabels}
        summariesById={summariesById}
      />

      <section className="atlas-home-fallback" aria-label="Buildings in view without JavaScript">
        <div className="atlas-home-fallback-inner">
          <h1 className="atlas-home-fallback-title">{homeDescription}</h1>
          <p>
            <strong>{count.toLocaleString("en-US")}</strong>
            {count === 1 ? " building" : " buildings"} in the default map view
            {atParam ? " for this camera link" : ""}.
          </p>
          <p>
            The interactive map needs JavaScript.{" "}
            <Link href="/explore">Browse the full catalog</Link> or open buildings below.
          </p>
          <div className="atlas-home-list atlas-home-fallback-list">
            {buildings.map((building) => (
              <AtlasHomeListRow key={building.id} building={building} back={backAt} />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}