import { BrowsePage, BrowseTiles } from "@/components/play/browse";
import { browseTypes } from "@/lib/browse";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "/types",
  "Building types",
  "Explore New York City buildings by use, from houses and tenements to theaters and libraries.",
);

export default function TypesPage() {
  return (
    <BrowsePage title="Building types" current="/types">
      <BrowseTiles tiles={browseTypes()} />
    </BrowsePage>
  );
}
