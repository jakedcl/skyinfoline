import type {
  Map as MapLibreMap,
  MapGeoJSONFeature,
  MapMouseEvent,
  MapSourceDataEvent,
} from "maplibre-gl";
import type { Geometry, MultiPolygon, Polygon, Position } from "geojson";
import type { AtlasPoint } from "./atlas";
import { polygonPartContainingPoint } from "./atlas-map-footprints";
import { CONTEXT_BUILDINGS_LAYER_ID } from "./map-basemap-3d";
import { pointInPolygon } from "./geo";

export const OPENMAPTILES_SOURCE = "openmaptiles";
export const BUILDING_SOURCE_LAYER = "building";

const BBOX_PAD = 0.002;

function distanceMeters(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLat = lat2 - lat1;
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type TileFeatureId = number | string;

type BuildingTileFeature = {
  id?: string | number;
  geometry?: Geometry;
  properties?: Record<string, unknown>;
};

export function tileFeatureId(feature: BuildingTileFeature): TileFeatureId | null {
  const { id } = feature;
  if (typeof id === "number" && Number.isFinite(id)) return id;
  if (typeof id === "string" && id.length > 0) return id;
  return null;
}

function bboxAround(lng: number, lat: number) {
  return {
    west: lng - BBOX_PAD,
    east: lng + BBOX_PAD,
    south: lat - BBOX_PAD,
    north: lat + BBOX_PAD,
  };
}

function geometryFromFeature(
  feature: BuildingTileFeature,
): Polygon | MultiPolygon | null {
  const geometry = feature.geometry;
  if (geometry?.type === "Polygon" || geometry?.type === "MultiPolygon") return geometry;
  return null;
}

function ringCentroid(ring: Position[]): Position {
  let sumLon = 0;
  let sumLat = 0;
  let n = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    sumLon += ring[i][0];
    sumLat += ring[i][1];
    n++;
  }
  return n ? [sumLon / n, sumLat / n] : ring[0];
}

function centroidOf(geometry: Polygon | MultiPolygon): Position {
  if (geometry.type === "Polygon") return ringCentroid(geometry.coordinates[0]);
  return ringCentroid(geometry.coordinates[0][0]);
}

function featureInBBox(feature: BuildingTileFeature, bounds: ReturnType<typeof bboxAround>) {
  const geometry = geometryFromFeature(feature);
  if (!geometry) return false;
  const [lng, lat] = centroidOf(geometry);
  return lng >= bounds.west && lng <= bounds.east && lat >= bounds.south && lat <= bounds.north;
}

function queryBuildingFeatures(map: MapLibreMap, lng: number, lat: number) {
  if (!map.getSource(OPENMAPTILES_SOURCE)) return [];
  const bounds = bboxAround(lng, lat);
  try {
    return (map.querySourceFeatures(OPENMAPTILES_SOURCE, { sourceLayer: BUILDING_SOURCE_LAYER }) as BuildingTileFeature[])
      .filter((feature) => featureInBBox(feature, bounds));
  } catch {
    return [];
  }
}

function isHide3dOutline(feature: BuildingTileFeature) {
  return feature.properties?.hide_3d === true;
}

function geometryInsideOutline(
  part: Polygon | MultiPolygon,
  outline: Polygon | MultiPolygon,
): boolean {
  const [lng, lat] = centroidOf(part);
  return pointInPolygon([lng, lat], outline);
}

function findHide3dOutlineContaining(
  map: MapLibreMap,
  lngLat: Position,
): BuildingTileFeature | null {
  for (const feature of queryBuildingFeatures(map, lngLat[0], lngLat[1])) {
    if (!isHide3dOutline(feature)) continue;
    const geometry = geometryFromFeature(feature);
    if (geometry && pointInPolygon(lngLat, geometry)) return feature;
  }
  return null;
}

export function collectVisiblePartIdsInsideOutline(
  map: MapLibreMap,
  outline: Polygon | MultiPolygon,
  lng: number,
  lat: number,
): TileFeatureId[] {
  const ids = new Set<TileFeatureId>();
  for (const feature of queryBuildingFeatures(map, lng, lat)) {
    if (isHide3dOutline(feature)) continue;
    const geometry = geometryFromFeature(feature);
    const id = tileFeatureId(feature);
    if (!geometry || id === null) continue;
    if (geometryInsideOutline(geometry, outline)) ids.add(id);
  }
  return [...ids];
}

function findRenderedFeatureAt(
  map: MapLibreMap,
  lngLat: Position,
): BuildingTileFeature | null {
  if (!map.getLayer(CONTEXT_BUILDINGS_LAYER_ID)) return null;
  const point = map.project(lngLat as [number, number]);
  const features = map.queryRenderedFeatures(
    [[point.x - 10, point.y - 10], [point.x + 10, point.y + 10]],
    { layers: [CONTEXT_BUILDINGS_LAYER_ID] },
  );
  for (const feature of features) {
    const cast = feature as BuildingTileFeature;
    const geometry = geometryFromFeature(cast);
    if (geometry && pointInPolygon(lngLat, geometry)) return cast;
  }
  return (features[0] as BuildingTileFeature | undefined) ?? null;
}

/** OSM merged rowhouses share one tile feature id across many lots — use GeoJSON fallback. */
export function isMergedRowhouseFootprint(feature: BuildingTileFeature, lngLat: Position): boolean {
  const geometry = geometryFromFeature(feature);
  if (!geometry || geometry.type !== "MultiPolygon") return false;
  if (geometry.coordinates.length <= 1) return false;
  const part = polygonPartContainingPoint(geometry, lngLat);
  if (!part) return true;
  return geometry.coordinates.length > 1;
}

export type BasemapSelectionPlan = {
  /** Color real basemap parts via feature-state (3D). */
  tileIds: TileFeatureId[];
  /** Single-building GeoJSON footprint when basemap ids would spill to neighbors. */
  geoJsonPolygon: Polygon | null;
};

export function sharedBasemapFootprint(
  map: MapLibreMap,
  lngLat: Position,
  points: AtlasPoint[],
): boolean {
  const rendered = findRenderedFeatureAt(map, lngLat);
  if (!rendered) return false;
  if (isMergedRowhouseFootprint(rendered, lngLat)) return true;
  const geometry = geometryFromFeature(rendered);
  if (!geometry) return false;
  return catalogPointsInsideGeometry(geometry, points, 100, lngLat).length > 1;
}

export function planBasemapSelection(
  map: MapLibreMap,
  lngLat: Position,
  catalogOutline: Polygon | MultiPolygon | null,
): BasemapSelectionPlan {
  const [lng, lat] = lngLat;
  const outlineFromTiles = findHide3dOutlineContaining(map, lngLat);
  if (outlineFromTiles) {
    const outlineGeom = geometryFromFeature(outlineFromTiles);
    if (outlineGeom) {
      return {
        tileIds: collectVisiblePartIdsInsideOutline(map, outlineGeom, lng, lat),
        geoJsonPolygon: null,
      };
    }
  }

  if (catalogOutline && pointInPolygon(lngLat, catalogOutline)) {
    return {
      tileIds: collectVisiblePartIdsInsideOutline(map, catalogOutline, lng, lat),
      geoJsonPolygon: null,
    };
  }

  const rendered = findRenderedFeatureAt(map, lngLat);
  if (!rendered) {
    const fallback = catalogOutline && pointInPolygon(lngLat, catalogOutline)
      ? polygonPartContainingPoint(catalogOutline, lngLat)
      : null;
    return { tileIds: [], geoJsonPolygon: fallback };
  }

  if (isMergedRowhouseFootprint(rendered, lngLat)) {
    const geometry = geometryFromFeature(rendered);
    const part = geometry ? polygonPartContainingPoint(geometry, lngLat) : null;
    return { tileIds: [], geoJsonPolygon: part };
  }

  if (isMergedRowhouseFootprint(rendered, lngLat)) {
    const geometry = geometryFromFeature(rendered);
    const part = geometry ? polygonPartContainingPoint(geometry, lngLat) : null;
    return { tileIds: [], geoJsonPolygon: part };
  }

  const id = tileFeatureId(rendered);
  return {
    tileIds: id === null ? [] : [id],
    geoJsonPolygon: null,
  };
}

export function setBasemapBuildingState(
  map: MapLibreMap,
  ids: TileFeatureId[],
  key: "selected" | "hovered",
  value: boolean,
) {
  for (const id of ids) {
    try {
      map.setFeatureState(
        { source: OPENMAPTILES_SOURCE, sourceLayer: BUILDING_SOURCE_LAYER, id },
        { [key]: value },
      );
    } catch {
      // Tile may not be loaded yet.
    }
  }
}

export function clearBasemapBuildingState(
  map: MapLibreMap,
  ids: TileFeatureId[],
  key: "selected" | "hovered",
) {
  setBasemapBuildingState(map, ids, key, false);
}

export function catalogPointsInsideGeometry(
  geometry: Polygon | MultiPolygon,
  points: AtlasPoint[],
  maxDistanceM: number,
  origin: Position,
): AtlasPoint[] {
  const inside: AtlasPoint[] = [];
  for (const point of points) {
    const position: Position = [point.lng, point.lat];
    if (!pointInPolygon(position, geometry)) continue;
    inside.push(point);
  }
  if (inside.length) return inside;
  let best: AtlasPoint | null = null;
  let bestM = maxDistanceM;
  for (const point of points) {
    const meters = distanceMeters(
      { lat: origin[1], lon: origin[0] },
      { lat: point.lat, lon: point.lng },
    );
    if (meters < bestM) {
      bestM = meters;
      best = point;
    }
  }
  return best ? [best] : [];
}

/** Resolve a catalog building id from a clicked context-buildings feature. */
export function resolveCatalogIdFromBuildingClick(
  map: MapLibreMap,
  buildingFeature: BuildingTileFeature,
  clickLngLat: Position,
  points: AtlasPoint[],
): string | null {
  const geometry = geometryFromFeature(buildingFeature);
  if (!geometry) return null;

  const inside = catalogPointsInsideGeometry(geometry, points, 45, clickLngLat);
  if (inside.length === 1) return inside[0].id;

  if (inside.length > 1) {
    let best = inside[0];
    let bestM = distanceMeters(
      { lat: clickLngLat[1], lon: clickLngLat[0] },
      { lat: best.lat, lon: best.lng },
    );
    for (const point of inside.slice(1)) {
      const meters = distanceMeters(
        { lat: clickLngLat[1], lon: clickLngLat[0] },
        { lat: point.lat, lon: point.lng },
      );
      if (meters < bestM) {
        bestM = meters;
        best = point;
      }
    }
    return best.id;
  }

  const outline = findHide3dOutlineContaining(map, clickLngLat);
  const outlineGeom = outline ? geometryFromFeature(outline) : null;
  if (outlineGeom) {
    const fromOutline = catalogPointsInsideGeometry(outlineGeom, points, 60, clickLngLat);
    if (fromOutline.length) {
      let best = fromOutline[0];
      let bestM = distanceMeters(
        { lat: clickLngLat[1], lon: clickLngLat[0] },
        { lat: best.lat, lon: best.lng },
      );
      for (const point of fromOutline.slice(1)) {
        const meters = distanceMeters(
          { lat: clickLngLat[1], lon: clickLngLat[0] },
          { lat: point.lat, lon: point.lng },
        );
        if (meters < bestM) {
          bestM = meters;
          best = point;
        }
      }
      return best.id;
    }
  }

  return null;
}

const PIN_CLICK_LAYERS = ["pin-dot", "pin-halo", "pin-ring"] as const;

export function mapClickHitsCatalogPin(
  map: MapLibreMap,
  point: MapMouseEvent["point"],
) {
  const layers = PIN_CLICK_LAYERS.filter((id) => map.getLayer(id));
  if (!layers.length) return false;
  return map.queryRenderedFeatures(point, { layers: [...layers] }).length > 0;
}

export function attachContextBuildingMapHandlers(
  map: MapLibreMap,
  options: {
    getPoints: () => AtlasPoint[];
    onSelectCatalog: (id: string) => void;
    onHoverCatalog: (id: string | null) => void;
    isNarrow: () => boolean;
  },
): () => void {
  const onClick = (event: MapMouseEvent & { features?: MapGeoJSONFeature[] }) => {
    if (mapClickHitsCatalogPin(map, event.point)) return;
    if (!map.getLayer(CONTEXT_BUILDINGS_LAYER_ID)) return;
    const hits = map.queryRenderedFeatures(event.point, {
      layers: [CONTEXT_BUILDINGS_LAYER_ID],
    });
    const feature = hits[0] as BuildingTileFeature | undefined;
    if (!feature) return;
    const catalogId = resolveCatalogIdFromBuildingClick(
      map,
      feature,
      [event.lngLat.lng, event.lngLat.lat],
      options.getPoints(),
    );
    if (catalogId) options.onSelectCatalog(catalogId);
  };

  const onMove = (event: MapMouseEvent & { features?: MapGeoJSONFeature[] }) => {
    if (options.isNarrow()) return;
    if (mapClickHitsCatalogPin(map, event.point)) {
      map.getCanvas().style.cursor = "pointer";
      return;
    }
    const hits = map.queryRenderedFeatures(event.point, {
      layers: [CONTEXT_BUILDINGS_LAYER_ID],
    });
    const feature = hits[0] as BuildingTileFeature | undefined;
    if (!feature) {
      map.getCanvas().style.cursor = "";
      options.onHoverCatalog(null);
      return;
    }
    const catalogId = resolveCatalogIdFromBuildingClick(
      map,
      feature,
      [event.lngLat.lng, event.lngLat.lat],
      options.getPoints(),
    );
    map.getCanvas().style.cursor = catalogId ? "pointer" : "";
    options.onHoverCatalog(catalogId);
  };

  const onLeave = () => {
    map.getCanvas().style.cursor = "";
    options.onHoverCatalog(null);
  };

  map.on("click", onClick);
  map.on("mousemove", CONTEXT_BUILDINGS_LAYER_ID, onMove);
  map.on("mouseleave", CONTEXT_BUILDINGS_LAYER_ID, onLeave);

  return () => {
    map.off("click", onClick);
    map.off("mousemove", CONTEXT_BUILDINGS_LAYER_ID, onMove);
    map.off("mouseleave", CONTEXT_BUILDINGS_LAYER_ID, onLeave);
  };
}

export function runWhenOpenMapTilesReady(
  map: MapLibreMap,
  generation: number,
  getGeneration: () => number,
  run: () => void,
) {
  const attempt = () => {
    if (generation !== getGeneration()) return;
    if (!map.getSource(OPENMAPTILES_SOURCE)) return;
    if (!map.isSourceLoaded(OPENMAPTILES_SOURCE)) return;
    if (generation !== getGeneration()) return;
    run();
  };

  if (map.isSourceLoaded(OPENMAPTILES_SOURCE)) {
    requestAnimationFrame(attempt);
    return () => {};
  }

  const onSourceData = (event: MapSourceDataEvent) => {
    if (event.sourceId !== OPENMAPTILES_SOURCE || !event.isSourceLoaded) return;
    attempt();
  };
  const onMoveEnd = () => attempt();

  map.on("sourcedata", onSourceData);
  map.once("moveend", onMoveEnd);

  return () => {
    map.off("sourcedata", onSourceData);
    map.off("moveend", onMoveEnd);
  };
}