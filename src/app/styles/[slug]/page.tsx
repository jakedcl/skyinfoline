import Link from "next/link";
import { notFound } from "next/navigation";
import { ReferenceBuildingPhotoCard } from "@/components/atlas-reference/reference-building-card";
import { StyleYearAxis } from "@/components/atlas-reference/style-year-axis";
import {
  mapHomePathForStyle,
  referenceBuildingCards,
  relatedStyleLinks,
  resolveStyle,
  styleIndex,
  stylePath,
  styleYearAxis,
  yearRangeLabel,
} from "@/lib/atlas-reference";
import { pageMetadata } from "@/lib/site-metadata";

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  return styleIndex().map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const style = resolveStyle(slug);
  if (!style) return {};
  return pageMetadata(
    stylePath(slug),
    style.name,
    `${style.buildingIds.length.toLocaleString("en-US")} catalog buildings recorded with the ${style.name} style.`,
  );
}

export default async function StylePage({ params }: Props) {
  const { slug } = await params;
  const style = resolveStyle(slug);
  if (!style) notFound();

  const cards = referenceBuildingCards(style.buildingIds);
  const range = yearRangeLabel(cards);
  const axis = styleYearAxis(style.key, style.buildingIds);
  const related = relatedStyleLinks(style.key);
  const back = stylePath(slug);

  return (
    <div className="frame ref-page">
      <nav className="ref-breadcrumbs" aria-label="Breadcrumb">
        <Link href="/styles">Styles</Link>
      </nav>
      <h1>{style.name}</h1>
      <p className="ref-lead">
        <strong>{style.buildingIds.length.toLocaleString("en-US")}</strong>
        {style.buildingIds.length === 1 ? " building" : " buildings"}
        {range ? ` · completed ${range}` : ""}
      </p>
      <p>
        <Link className="text-link" href={mapHomePathForStyle(style.key)}>
          Show on the 3D map
        </Link>
        <span className="ref-note"> (map home filters arrive in Atlas Reference phase 2)</span>
      </p>

      {(related.prev || related.next) && (
        <nav className="ref-related-nav" aria-label="Adjacent styles">
          {related.prev ? (
            <Link href={`/styles/${related.prev.slug}`}>← {related.prev.name}</Link>
          ) : (
            <span />
          )}
          {related.next ? (
            <Link href={`/styles/${related.next.slug}`}>{related.next.name} →</Link>
          ) : (
            <span />
          )}
        </nav>
      )}

      <StyleYearAxis items={axis.items} minYear={axis.minYear} maxYear={axis.maxYear} back={back} />

      <section aria-labelledby="style-buildings-title">
        <h2 id="style-buildings-title" className="ref-section-title">Buildings</h2>
        <ul className="ref-photo-grid">
          {cards.map((building) => (
            <li key={building.id}>
              <ReferenceBuildingPhotoCard building={building} back={back} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}