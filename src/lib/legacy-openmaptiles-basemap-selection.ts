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
import { inflatePolygon, pointInPolygon } from "./geo";

/** Catalog pins can sit on the edge of landmark hide_3d envelopes (e.g. One WTC). */
export const HIDE_3D_OUTLINE_NEAR_M = 18;
/** All sub-parts of a tile feature must fall inside an outline (small buffer). */
export const OUTLINE_CONTAINMENT_NEAR_M = 5;
/** Same tile feature id must not color footprints farther than this from the catalog pin. */
export const SHARED_TILE_ID_MAX_SPREAD_M = 120;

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

function polygonParts(geometry: Polygon | MultiPolygon): Polygon[] {
  if (geometry.type === "Polygon") return [geometry];
  return geometry.coordinates.map((rings) => ({ type: "Polygon", coordinates: rings }));
}

export function geometryFullyInsideOutline(
  part: Polygon | MultiPolygon,
  outline: Polygon | MultiPolygon,
  nearM = OUTLINE_CONTAINMENT_NEAR_M,
): boolean {
  const outlineForTest = nearM > 0 ? inflatePolygon(outline, nearM) : outline;
  return polygonParts(part).every((poly) => {
    const [lng, lat] = ringCentroid(poly.coordinates[0]);
    return pointInPolygon([lng, lat], outlineForTest);
  });
}

function queryAllBuildingFeatures(map: MapLibreMap): BuildingTileFeature[] {
  if (!map.getSource(OPENMAPTILES_SOURCE)) return [];
  try {
    return map.querySourceFeatures(OPENMAPTILES_SOURCE, {
      sourceLayer: BUILDING_SOURCE_LAYER,
    }) as BuildingTileFeature[];
  } catch {
    return [];
  }
}

export function isTileIdUnsafeToColorByState(
  map: MapLibreMap,
  id: TileFeatureId,
  anchorLng: number,
  anchorLat: number,
  outline: Polygon | MultiPolygon | null,
): boolean {
  const anchor = { lat: anchorLat, lon: anchorLng };
  let matched = false;
  for (const feature of queryAllBuildingFeatures(map)) {
    if (tileFeatureId(feature) !== id) continue;
    matched = true;
    const geometry = geometryFromFeature(feature);
    if (!geometry) continue;
    if (!outline) {
      if (geometry.type === "MultiPolygon" && geometry.coordinates.length > 1) return true;
    } else if (!geometryFullyInsideOutline(geometry, outline)) return true;
    for (const poly of polygonParts(geometry)) {
      const [lng, lat] = ringCentroid(poly.coordinates[0]);
      const meters = distanceMeters(anchor, { lat, lon: lng });
      if (meters > SHARED_TILE_ID_MAX_SPREAD_M) return true;
    }
  }
  return !matched;
}

export function pinMatchesOutlineGeometry(
  lngLat: Position,
  geometry: Polygon | MultiPolygon,
  nearM = HIDE_3D_OUTLINE_NEAR_M,
): boolean {
  if (pointInPolygon(lngLat, geometry)) return true;
  if (nearM <= 0) return false;
  return pointInPolygon(lngLat, inflatePolygon(geometry, nearM));
}

function findHide3dOutlineForPoint(
  map: MapLibreMap,
  lngLat: Position,
): BuildingTileFeature | null {
  const features = queryBuildingFeatures(map, lngLat[0], lngLat[1]);
  for (const feature of features) {
    if (!isHide3dOutline(feature)) continue;
    const geometry = geometryFromFeature(feature);
    if (geometry && pinMatchesOutlineGeometry(lngLat, geometry)) return feature;
  }

  let nearest: BuildingTileFeature | null = null;
  let nearestM = HIDE_3D_OUTLINE_NEAR_M;
  for (const feature of features) {
    if (!isHide3dOutline(feature)) continue;
    const geometry = geometryFromFeature(feature);
    if (!geometry) continue;
    const [cLng, cLat] = centroidOf(geometry);
    const meters = distanceMeters(
      { lat: lngLat[1], lon: lngLat[0] },
      { lat: cLat, lon: cLng },
    );
    if (meters < nearestM) {
      nearestM = meters;
      nearest = feature;
    }
  }
  return nearest;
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
    if (!geometryFullyInsideOutline(geometry, outline)) continue;
    if (isTileIdUnsafeToColorByState(map, id, lng, lat, outline)) continue;
    ids.add(id);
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

/**
 * OpenMapTiles often merges unrelated buildings that share render_height into one
 * MultiPolygon with one feature id — never color that id in place unless hide_3d.
 */
export function isMergedRowhouseFootprint(
  map: MapLibreMap,
  feature: BuildingTileFeature,
  lngLat: Position,
): boolean {
  if (findHide3dOutlineForPoint(map, lngLat)) return false;
  const geometry = geometryFromFeature(feature);
  if (!geometry || geometry.type !== "MultiPolygon") return false;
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
  if (findHide3dOutlineForPoint(map, lngLat)) return false;
  const rendered = findRenderedFeatureAt(map, lngLat);
  if (!rendered) return false;
  if (isMergedRowhouseFootprint(map, rendered, lngLat)) return true;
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
  const outlineFromTiles = findHide3dOutlineForPoint(map, lngLat);
  if (outlineFromTiles) {
    const outlineGeom = geometryFromFeature(outlineFromTiles);
    if (outlineGeom) {
      return {
        tileIds: collectVisiblePartIdsInsideOutline(map, outlineGeom, lng, lat),
        geoJsonPolygon: null,
      };
    }
  }

  if (catalogOutline && pinMatchesOutlineGeometry(lngLat, catalogOutline)) {
    const tileIds = collectVisiblePartIdsInsideOutline(map, catalogOutline, lng, lat);
    if (tileIds.length > 0) {
      return { tileIds, geoJsonPolygon: null };
    }
    return {
      tileIds: [],
      geoJsonPolygon: polygonPartContainingPoint(catalogOutline, lngLat),
    };
  }

  const rendered = findRenderedFeatureAt(map, lngLat);
  if (!rendered) {
    const fallback =
      catalogOutline && pinMatchesOutlineGeometry(lngLat, catalogOutline, 0)
        ? polygonPartContainingPoint(catalogOutline, lngLat)
        : null;
    return { tileIds: [], geoJsonPolygon: fallback };
  }

  if (isMergedRowhouseFootprint(map, rendered, lngLat)) {
    const geometry = geometryFromFeature(rendered);
    const part = geometry ? polygonPartContainingPoint(geometry, lngLat) : null;
    return { tileIds: [], geoJsonPolygon: part };
  }

  const geometry = geometryFromFeature(rendered);
  const id = tileFeatureId(rendered);
  if (id === null || !geometry) {
    return { tileIds: [], geoJsonPolygon: null };
  }

  const unsafeId = isTileIdUnsafeToColorByState(
    map,
    id,
    lng,
    lat,
    catalogOutline,
  );
  const mergedWithoutOutline =
    !catalogOutline &&
    geometry.type === "MultiPolygon" &&
    geometry.coordinates.length > 1;
  if (unsafeId || mergedWithoutOutline) {
    return { tileIds: [], geoJsonPolygon: polygonPartContainingPoint(geometry, lngLat) };
  }

  return { tileIds: [id], geoJsonPolygon: null };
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

  const outline = findHide3dOutlineForPoint(map, clickLngLat);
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

  if (!map.getSource(OPENMAPTILES_SOURCE) || map.isSourceLoaded(OPENMAPTILES_SOURCE)) {
    // Already queried this tile set. Retry on the next camera change, never every frame.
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