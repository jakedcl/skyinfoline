import Link from "next/link";
import { notFound } from "next/navigation";
import { ReferenceBuildingPhotoCard } from "@/components/atlas-reference/reference-building-card";
import {
  architectIndex,
  architectPath,
  architectRecordedSpellings,
  mapHomePathForArchitect,
  referenceBuildingCards,
  resolveArchitect,
  similarNamedArchitects,
  yearRangeLabel,
} from "@/lib/atlas-reference";
import { pageMetadata } from "@/lib/site-metadata";

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  return architectIndex().map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const architect = resolveArchitect(slug);
  if (!architect) return {};
  return pageMetadata(
    architectPath(slug),
    architect.name,
    `${architect.buildingIds.length.toLocaleString("en-US")} catalog buildings attributed to ${architect.name}.`,
  );
}

export default async function ArchitectPage({ params }: Props) {
  const { slug } = await params;
  const architect = resolveArchitect(slug);
  if (!architect) notFound();

  const cards = referenceBuildingCards(architect.buildingIds);
  const range = yearRangeLabel(cards);
  const spellings = architectRecordedSpellings(architect.key, architect.buildingIds);
  const similar = similarNamedArchitects(architect.name, architect.key);
  const back = architectPath(slug);

  return (
    <div className="frame ref-page">
      <nav className="ref-breadcrumbs" aria-label="Breadcrumb">
        <Link href="/architects">Architects</Link>
      </nav>
      <h1>{architect.name}</h1>
      <p className="ref-lead">
        <strong>{architect.buildingIds.length.toLocaleString("en-US")}</strong>
        {architect.buildingIds.length === 1 ? " building" : " buildings"}
        {range ? ` · completed ${range}` : ""}
      </p>
      <p>
        <Link className="text-link" href={mapHomePathForArchitect(architect.key)}>
          Show on the 3D map
        </Link>
        <span className="ref-note"> (map home filters arrive in Atlas Reference phase 2)</span>
      </p>

      {spellings.length > 0 && (
        <section className="ref-panel" aria-labelledby="spellings-title">
          <h2 id="spellings-title" className="ref-section-title">Recorded spellings</h2>
          <ul className="ref-spelling-list">
            {spellings.map((row) => (
              <li key={row.spelling}>
                <span>{row.spelling}</span>
                <span>{row.count.toLocaleString("en-US")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {similar.length > 0 && (
        <section className="ref-panel" aria-labelledby="similar-arch-title">
          <h2 id="similar-arch-title" className="ref-section-title">Similarly named architects</h2>
          <ul className="ref-related-links">
            {similar.map((item) => (
              <li key={item.slug}>
                <Link href={`/architects/${item.slug}`}>
                  {item.name}
                  <span>{item.count.toLocaleString("en-US")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="buildings-title">
        <h2 id="buildings-title" className="ref-section-title">Buildings</h2>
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