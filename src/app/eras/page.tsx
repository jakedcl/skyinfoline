import { BrowsePage, BrowseTiles } from "@/components/play/browse";
import { browseEras } from "@/lib/browse";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "/eras",
  "Eras",
  "Travel through New York City's history, from Dutch farmhouses to supertall towers.",
);

export default function ErasIndexPage() {
  const tiles = browseEras();
  const sorted = tiles.reduce((sum, tile) => sum + tile.count, 0);
  return (
    <BrowsePage
      title="Pick a time"
      lead={`${sorted.toLocaleString("en-US")} buildings are sorted into eras so far. For the whole city, use the time slider on the map.`}
      current="/eras"
    >
      <BrowseTiles tiles={tiles} />
    </BrowsePage>
  );
}
