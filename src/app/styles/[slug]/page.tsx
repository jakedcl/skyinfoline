import { notFound } from "next/navigation";
import { CollectionPage, SideLinks } from "@/components/play/browse";
import {
  mapHomePathForStyle,
  referenceBuildingCards,
  relatedStyleLinks,
  resolveStyle,
  styleIndex,
  stylePath,
  yearRangeForBuildingIds,
} from "@/lib/atlas-reference";
import { heroPhoto, styleHint } from "@/lib/browse";
import { pageMetadata } from "@/lib/site-metadata";

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  return styleIndex().filter((item) => item.count > 0).map((item) => ({ slug: item.slug }));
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
  const range = yearRangeForBuildingIds(style.buildingIds);
  const related = relatedStyleLinks(style.key);
  const back = stylePath(slug);

  return (
    <CollectionPage
      section="/styles"
      sectionLabel="styles"
      name={style.name}
      hint={styleHint(style.name)}
      range={range}
      cards={cards}
      hero={heroPhoto(style.buildingIds, style.name)}
      mapHref={mapHomePathForStyle(style.name)}
      back={back}
    >
      <SideLinks
        label="Try another"
        links={[related.prev, related.next].filter((item) => item !== null).map((item) => ({ href: stylePath(item.slug), name: item.name }))}
      />
    </CollectionPage>
  );
}
