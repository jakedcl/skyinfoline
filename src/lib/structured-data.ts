import { buildingPath, displayAddress, isHistorical } from "./presentation";
import { siteOrigin } from "./site-metadata";
import type { Building, BuildingPhoto } from "./types";

type Point = { lon: number; lat: number } | null | undefined;

// schema.org description of one building page, limited to facts the page already shows.
export function buildingStructuredData(building: Building, point: Point, photo?: BuildingPhoto) {
  const standing = !isHistorical(building.status?.value ?? "unknown");
  const address = building.addresses?.[0]?.text;
  const data = {
    "@context": "https://schema.org",
    "@type": "LandmarksOrHistoricalBuildings",
    name: building.canonical_name,
    alternateName: building.aliases?.map((alias) => alias.name),
    url: new URL(buildingPath(building.id), siteOrigin).href,
    image: photo ? new URL(photo.path, siteOrigin).href : undefined,
    address: standing && address ? {
      "@type": "PostalAddress", streetAddress: displayAddress(address),
      addressLocality: building.borough, addressRegion: "NY", addressCountry: "US",
    } : undefined,
    geo: standing && point ? { "@type": "GeoCoordinates", latitude: point.lat, longitude: point.lon } : undefined,
  };
  // Escaped so that no text value can close the script element.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
