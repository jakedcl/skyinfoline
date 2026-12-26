import type { AtlasPoint } from "./atlas";
import type { AtlasListBuilding } from "./atlas-home-data";

export function atlasListBuildingFromPoint(point: AtlasPoint): AtlasListBuilding {
  return {
    id: point.id,
    name: point.name,
    borough: point.borough ?? "",
    address: point.address,
    status: point.status,
    year: point.year,
    type: point.type,
    alias: point.alias,
    photoUrl: point.photoUrl,
  };
}
