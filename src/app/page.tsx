import Link from "next/link";
import { AtlasHomeClient } from "@/components/atlas-home-client";
import { AtlasHomePreload } from "@/components/atlas-home-preload";
import { AtlasHomeListRow } from "@/components/atlas-home-list-row";
import {
  atlasHomeStaticFallback,
  atlasPointsPayload,
  resolveAtlasHomeCamera,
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
  const camera = resolveAtlasHomeCamera(atParam, initialSel);
  const backSearch = new URLSearchParams();
  backSearch.set("at", serializeAtlasCamera(camera));
  if (initialSel) backSearch.set("sel", initialSel);
  if (initialSel && initialTab !== "nearby") backSearch.set("tab", initialTab);
  writeAtlasFilters(backSearch, initialFilters);
  const backAt = `/?${backSearch.toString()}`;
  const fallback = atlasHomeStaticFallback();
  const locatedCount = atlasPointsPayload().points.length;

  return (
    <div className="atlas-home">
      <style
        dangerouslySetInnerHTML={{
          __html:
            ".atlas-home-fallback{display:none}@media(scripting:none){.atlas-home-fallback{display:block}.atlas-home-shell{display:none}}",
        }}
      />
      <link rel="preload" href="/data/points.json" as="fetch" crossOrigin="anonymous" />
      <AtlasHomePreload />
      <AtlasHomeClient
        initialCamera={camera}
        initialSel={initialSel}
        initialTab={initialTab}
        initialFilters={initialFilters}
        styleNames={styleNames}
        architectNames={architectNames}
      />

      <section className="atlas-home-fallback" aria-label="Map home without JavaScript">
        <div className="atlas-home-fallback-inner">
          <h1 className="atlas-home-fallback-title">{homeDescription}</h1>
          <p>
            <strong>{locatedCount.toLocaleString("en-US")}</strong>
            {locatedCount === 1 ? " building" : " buildings"} on the catalog map.
          </p>
          <p>
            The interactive 3D map needs JavaScript.{" "}
            <Link href="/explore">Search the catalog</Link>
            {" or "}
            <Link href="/buildings">open the buildings index</Link>.
          </p>
          <h2 className="atlas-home-fallback-subtitle">Buildings by borough</h2>
          <ul className="atlas-home-fallback-boroughs">
            {fallback.boroughCounts.map((row) => (
              <li key={row.name}>
                <Link href={`/buildings?borough=${encodeURIComponent(row.name)}`}>
                  {row.name} ({row.count.toLocaleString("en-US")})
                </Link>
              </li>
            ))}
          </ul>
          <h2 className="atlas-home-fallback-subtitle">Tallest on the map</h2>
          <div className="atlas-home-list atlas-home-fallback-list">
            {fallback.tallest.map((building) => (
              <AtlasHomeListRow key={building.id} building={building} back={backAt} />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}