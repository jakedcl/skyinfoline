import Link from "next/link";
import { AtlasHomeListRow } from "@/components/atlas-home-list-row";
import { AtlasHomePreload } from "@/components/atlas-home-preload";
import { PlayMap } from "@/components/play/play-map";
import { atlasSearch } from "@/lib/atlas";
import { atlasHomeStaticFallback, resolveAtlasHomeCamera } from "@/lib/atlas-home-data";
import type { AtlasFilters } from "@/lib/atlas-filters";
import { atlasKeyFromSlug } from "@/lib/atlas-slugs";
import { readAtlasHomeParams } from "@/lib/atlas-selection-url";
import { eraNames, statusGroupNames } from "@/lib/presentation";
import { homeDescription, homeTitle, pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "/",
  homeTitle,
  "Fly over New York City in 3D, watch it grow from 1800 to today, and tap any building to see its story.",
);

type Params = Record<string, string | string[] | undefined>;

/** What the filter chip on the map says. */
function filterLabel(filters: AtlasFilters) {
  const { architects, styles } = atlasSearch();
  const styleName = (key: string) => styles.find((row) => row.key === key)?.name ?? key;
  return [
    filters.styleRec,
    filters.style && styleName(filters.style),
    filters.styleSlug && styleName(atlasKeyFromSlug(filters.styleSlug)),
    filters.arch && (architects.find((row) => row.key === filters.arch)?.name ?? filters.arch),
    filters.era && eraNames[filters.era],
    filters.borough,
    filters.type,
    filters.district,
    filters.landmark && "Landmarks",
    filters.designation === "district" && "Historic districts",
    filters.designation === "nrhp" && "National Register",
    filters.photo && "With photos",
    filters.photoNo && "No photo yet",
    filters.status && statusGroupNames[filters.status],
    filters.q && `“${filters.q}”`,
  ].filter(Boolean).join(", ") || null;
}

export default async function Home({ searchParams }: { searchParams: Promise<Params> }) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") query.set(key, value);
  }
  const { at, sel, filters, year, light } = readAtlasHomeParams(query.toString());
  const fallback = atlasHomeStaticFallback();

  return (
    <div className="pl-home">
      <link rel="preload" href="/data/points.json" as="fetch" crossOrigin="anonymous" />
      <AtlasHomePreload />
      <PlayMap
        initialCamera={resolveAtlasHomeCamera(at, sel)}
        initialSel={sel}
        initialFilters={filters}
        initialYear={year}
        initialLight={light}
        filterLabel={filterLabel(filters)}
        totalCount={fallback.locatedCount}
      />

      <section className="pl-nojs frame" aria-label="Buildings without the map">
        <h1>{homeDescription}</h1>
        <p>
          The 3D map needs JavaScript. You can still <Link href="/styles">browse by style</Link>,{" "}
          <Link href="/explore">search</Link> or <Link href="/buildings">see all {fallback.totalCount.toLocaleString("en-US")} buildings</Link>.
        </p>
        <h2>By borough</h2>
        <ul>
          {fallback.boroughCounts.map((row) => (
            <li key={row.name}>
              <Link href={`/buildings?borough=${encodeURIComponent(row.name)}`}>{row.name} ({row.count.toLocaleString("en-US")})</Link>
            </li>
          ))}
        </ul>
        <h2>The tallest</h2>
        {fallback.tallest.map((building) => <AtlasHomeListRow key={building.id} building={building} back="/" />)}
      </section>
    </div>
  );
}
