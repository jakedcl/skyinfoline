import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BuildingReferenceArticle } from "@/components/building-reference/building-reference-article";
import "@/components/building-reference/reference.css";
import { getBuilding, getBuildingPhotos, getLocation, publicBuildings } from "@/lib/catalog";
import { buildBuildingReference, mapHomeHref } from "@/lib/building-reference";
import { buildingPath } from "@/lib/presentation";
import { pageMetadata } from "@/lib/site-metadata";
import { buildingStructuredData } from "@/lib/structured-data";

type PageProps = {
  params: Promise<{ id: string }>;
};

export const dynamicParams = false;

export function generateStaticParams() {
  return publicBuildings.map(({ id }) => ({ id }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const building = getBuilding(id);
  if (!building) return { title: "Building not found" };

  const description = `${building.canonical_name}, ${building.borough}. Sourced facts, map link, and nearby buildings in the SkyInfoLine catalog.`;
  const [photo] = getBuildingPhotos(id);
  return pageMetadata(buildingPath(id), building.canonical_name, description, photo && {
    url: photo.path, width: photo.width, height: photo.height, alt: photo.alt,
  });
}

export default async function BuildingPage({ params }: PageProps) {
  const { id } = await params;
  const model = buildBuildingReference(id);
  if (!model) notFound();

  const { building, primaryStyle, point, leadPhoto } = model;
  const { point: locationPoint } = getLocation(building);
  const mapHref = mapHomeHref(building.id, point);

  return (
    <article className="frame ref-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: buildingStructuredData(building, locationPoint, leadPhoto) }}
      />

      <nav className="ref-breadcrumb" aria-label="Breadcrumb">
        {mapHref ? (
          <Link href={mapHref}>Map</Link>
        ) : (
          <span>Map</span>
        )}
        <span aria-hidden="true">›</span>
        <Link href={`/explore?borough=${encodeURIComponent(building.borough)}`}>{building.borough}</Link>
        <span aria-hidden="true">›</span>
        <span aria-current="page">{building.canonical_name}</span>
      </nav>

      {primaryStyle && primaryStyle.total > 0 && (
        <nav className="ref-style-nav" aria-label="Style sequence by year">
          {primaryStyle.prev ? (
            <Link href={buildingPath(primaryStyle.prev.id)}>← {primaryStyle.prev.name}</Link>
          ) : <span className="ref-style-nav-empty" />}
          <span className="ref-style-nav-label">
            {primaryStyle.styleName}, by year · {primaryStyle.position} of {primaryStyle.total}
          </span>
          {primaryStyle.next ? (
            <Link href={buildingPath(primaryStyle.next.id)}>{primaryStyle.next.name} →</Link>
          ) : <span className="ref-style-nav-empty" />}
        </nav>
      )}

      <BuildingReferenceArticle model={model} />
    </article>
  );
}