import Link from "next/link";
import { notFound } from "next/navigation";
import { ReferenceBuildingPhotoCard } from "@/components/atlas-reference/reference-building-card";
import {
  eraIndex,
  eraNeighbors,
  eraPath,
  eraStyleBreakdown,
  eraTallestWithPhotos,
  mapHomePathForEra,
  referenceBuildingCards,
  resolveEra,
  yearRangeLabel,
} from "@/lib/atlas-reference";
import { pageMetadata } from "@/lib/site-metadata";

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  return eraIndex().map((item) => ({ slug: item.key }));
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const era = resolveEra(slug);
  if (!era) return {};
  return pageMetadata(
    eraPath(slug),
    era.name,
    `${era.buildingIds.length.toLocaleString("en-US")} catalog buildings in the ${era.name} era.`,
  );
}

export default async function EraPage({ params }: Props) {
  const { slug } = await params;
  const era = resolveEra(slug);
  if (!era) notFound();

  const cards = referenceBuildingCards(era.buildingIds);
  const range = yearRangeLabel(cards);
  const neighbors = eraNeighbors(era.key);
  const tallest = eraTallestWithPhotos(era.buildingIds);
  const styles = eraStyleBreakdown(era.buildingIds);
  const back = eraPath(slug);

  return (
    <div className="frame ref-page">
      <nav className="ref-breadcrumbs" aria-label="Breadcrumb">
        <Link href="/eras">Eras</Link>
      </nav>
      <h1>{era.name}</h1>
      <p className="ref-lead">
        <strong>{era.buildingIds.length.toLocaleString("en-US")}</strong>
        {era.buildingIds.length === 1 ? " building" : " buildings"}
        {range ? ` · completed ${range}` : ""}
      </p>
      <p>
        <Link className="text-link" href={mapHomePathForEra(era.key)}>
          Show on the 3D map
        </Link>
        <span className="ref-note"> (map home filters arrive in Atlas Reference phase 2)</span>
      </p>

      <nav className="ref-related-nav" aria-label="Adjacent eras">
        {neighbors.prev ? (
          <Link href={eraPath(neighbors.prev.key)}>← {neighbors.prev.name}</Link>
        ) : (
          <span />
        )}
        {neighbors.next ? (
          <Link href={eraPath(neighbors.next.key)}>{neighbors.next.name} →</Link>
        ) : (
          <span />
        )}
      </nav>

      <section className="ref-split" aria-labelledby="tallest-title">
        <h2 id="tallest-title" className="ref-section-title">Tallest with photos</h2>
        <ul className="ref-photo-grid ref-photo-grid-compact">
          {tallest.map((building) => (
            <li key={building.id}>
              <ReferenceBuildingPhotoCard building={building} back={back} />
              <p className="ref-height-caption">{Math.round(building.heightFt).toLocaleString("en-US")} ft roof</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="ref-panel" aria-labelledby="style-breakdown-title">
        <h2 id="style-breakdown-title" className="ref-section-title">Style breakdown</h2>
        <ul className="ref-breakdown-list">
          {styles.map((row) => (
            <li key={row.name}>
              <span>{row.name}</span>
              <span>{row.count.toLocaleString("en-US")}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="era-buildings-title">
        <h2 id="era-buildings-title" className="ref-section-title">All buildings in this era</h2>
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