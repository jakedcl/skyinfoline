import { BrowsePage, BrowseTiles } from "@/components/play/browse";
import { NameList } from "@/components/play/name-list";
import { browseArchitects } from "@/lib/browse";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "/architects",
  "Architects",
  "See who designed New York City's buildings, and everything else they built here.",
);

export default function ArchitectsIndexPage() {
  const { tiles, rest } = browseArchitects();
  return (
    <BrowsePage title="Who designed it?" current="/architects">
      <BrowseTiles tiles={tiles} />
      <NameList title="Everyone else, A to Z" placeholder="Find an architect" links={rest} />
    </BrowsePage>
  );
}
