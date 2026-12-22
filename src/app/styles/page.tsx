import { BrowsePage, BrowseTiles } from "@/components/play/browse";
import { NameList } from "@/components/play/name-list";
import { browseStyles } from "@/lib/browse";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "/styles",
  "Architectural styles",
  "Pick a look, from Art Deco to brownstones, and see where it stands in New York City.",
);

export default function StylesIndexPage() {
  const { tiles, rest } = browseStyles();
  return (
    <BrowsePage title="What's your style?" current="/styles">
      <BrowseTiles tiles={tiles} />
      <NameList title="More styles" placeholder="Find a style" links={rest} />
    </BrowsePage>
  );
}
