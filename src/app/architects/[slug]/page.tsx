import { notFound } from "next/navigation";
import { CollectionPage, SideLinks } from "@/components/play/browse";
import {
  architectIndex,
  architectPath,
  architectRecordedSpellings,
  mapHomePathForArchitect,
  referenceBuildingCards,
  resolveArchitect,
  similarNamedArchitects,
  yearRangeForBuildingIds,
} from "@/lib/atlas-reference";
import { heroPhoto } from "@/lib/browse";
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
  const range = yearRangeForBuildingIds(architect.buildingIds);
  const spellings = architectRecordedSpellings(architect.key, architect.buildingIds);
  const similar = similarNamedArchitects(architect.name, architect.key);
  const back = architectPath(slug);

  return (
    <CollectionPage
      section="/architects"
      sectionLabel="architects"
      name={architect.name}
      range={range}
      cards={cards}
      hero={heroPhoto(architect.buildingIds)}
      mapHref={mapHomePathForArchitect(architect.key)}
      back={back}
    >
      <SideLinks label="Similar names" links={similar.map((item) => ({ href: architectPath(item.slug), name: item.name }))} />
      {spellings.length > 0 && (
        <details className="br-more">
          <summary>How records spell this name</summary>
          <ul className="br-spellings">
            {spellings.map((row) => <li key={row.spelling}>{row.spelling} <small>{row.count.toLocaleString("en-US")}</small></li>)}
          </ul>
        </details>
      )}
    </CollectionPage>
  );
}
