import type { SourceSpecification, StyleSpecification } from "maplibre-gl";
import { Protocol } from "pmtiles";

export const NYC_BUILDINGS_PMTILES_URL =
  process.env.NEXT_PUBLIC_BUILDINGS_PMTILES_URL ??
  "https://pub-920cfb4b1ff140e38ca8a9c064f7d1f5.r2.dev/tiles/nyc-buildings-3d.pmtiles";

export const NYC_BUILDINGS_SOURCE = "nyc-buildings";
export const NYC_BUILDINGS_SOURCE_LAYER = "buildings";

export const NYC_BUILDINGS_PMTILES_SCHEME_URL = `pmtiles://${NYC_BUILDINGS_PMTILES_URL}`;

let pmtilesProtocolRegistered = false;

export function ensurePmtilesProtocol(maplibregl: {
  addProtocol: typeof import("maplibre-gl").addProtocol;
}) {
  if (pmtilesProtocolRegistered) return;
  const protocol = new Protocol();
  maplibregl.addProtocol("pmtiles", protocol.tile);
  pmtilesProtocolRegistered = true;
}

export async function probeNycBuildingsPmtilesAvailable(): Promise<boolean> {
  try {
    const response = await fetch(NYC_BUILDINGS_PMTILES_URL, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export function nycBuildingsVectorSourceSpec(): SourceSpecification & {
  promoteId: Record<string, string>;
} {
  return {
    type: "vector",
    url: NYC_BUILDINGS_PMTILES_SCHEME_URL,
    minzoom: 13,
    maxzoom: 15,
    promoteId: { [NYC_BUILDINGS_SOURCE_LAYER]: "bid" },
    attribution: "3D buildings: SkyInfoLine",
  };
}

export function usesNycBuildingTilesOnMap(
  style: StyleSpecification | null | undefined,
): boolean {
  if (!style?.sources) return false;
  return NYC_BUILDINGS_SOURCE in style.sources;
}