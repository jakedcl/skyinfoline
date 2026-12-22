import { notFound } from "next/navigation";
import { CollectionPage, SideLinks } from "@/components/play/browse";
import {
  eraIndex,
  eraNeighbors,
  eraPath,
  mapHomePathForEra,
  referenceBuildingCards,
  resolveEra,
  yearRangeForBuildingIds,
} from "@/lib/atlas-reference";
import { heroPhoto } from "@/lib/browse";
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
  const range = yearRangeForBuildingIds(era.buildingIds);
  const neighbors = eraNeighbors(era.key);
  const back = eraPath(slug);

  return (
    <CollectionPage
      section="/eras"
      sectionLabel="eras"
      name={era.name}
      range={range}
      cards={cards}
      hero={heroPhoto(era.buildingIds)}
      mapHref={mapHomePathForEra(era.key)}
      back={back}
    >
      <SideLinks
        label="Before and after"
        links={[neighbors.prev, neighbors.next].filter((item) => item !== null).map((item) => ({ href: eraPath(item.key), name: item.name }))}
      />
    </CollectionPage>
  );
}
