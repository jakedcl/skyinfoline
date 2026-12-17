import type {
  ExpressionSpecification,
  Map as MapLibreMap,
  MapGeoJSONFeature,
  MapMouseEvent,
} from "maplibre-gl";
import type { MapMarker } from "@/lib/types";

/** Selected ring and 3D district highlight — keep in sync. */
export const PIN_SELECTED_COLOR = "#2f5b52";

const statusColor: ExpressionSpecification = [
  "match",
  ["get", "status"],
  ["demolished", "destroyed", "lost_unspecified"],
  "#8b622f",
  ["under_construction", "planned_approved", "planned_proposed", "planned_announced", "unbuilt"],
  "#3a6184",
  ["unknown", "ruins"],
  "#667085",
  "#b94b2e",
];

const tierRank: ExpressionSpecification = ["match", ["get", "tier"], "iconic", 3, "significant", 2, 1];

const sortKey: ExpressionSpecification = ["+", ["*", tierRank, 1000], ["min", ["get", "h"], 999]];

const stops: [number, number][] = [
  [8, 1.1],
  [11, 1.7],
  [13, 2.6],
  [15, 4.6],
  [17, 8],
  [19, 11],
];

const tierAndStateScale: ExpressionSpecification = [
  "*",
  ["match", ["get", "tier"], "iconic", 1.5, "significant", 1.2, 1],
  [
    "case",
    ["boolean", ["feature-state", "hover"], false],
    1.3,
    ["boolean", ["feature-state", "selected"], false],
    1.3,
    1,
  ],
];

function radius(k = 1, add = 0): ExpressionSpecification {
  const pairs: (number | ExpressionSpecification)[] = [];
  for (const [z, r] of stops) {
    pairs.push(z, ["+", ["*", tierAndStateScale, r * k], add]);
  }
  return ["interpolate", ["exponential", 1.5], ["zoom"], ...pairs];
}

function zoomRamp(pairs: [number, number][]): ExpressionSpecification {
  return ["interpolate", ["linear"], ["zoom"], ...pairs.flat()];
}

/** MapLibre requires zoom interpolation at the top level — dimming lives inside each stop. */
function dimmableZoomOpacity(stops: [number, number][]): ExpressionSpecification {
  const pairs: (number | ExpressionSpecification)[] = [];
  for (const [zoom, opacity] of stops) {
    pairs.push(
      zoom,
      [
        "case",
        ["boolean", ["feature-state", "dimmed"], false],
        0.2,
        opacity,
      ],
    );
  }
  return ["interpolate", ["linear"], ["zoom"], ...pairs];
}

export const CATALOG_PIN_LAYER_IDS = [
  "pin-halo",
  "pin-dot",
  "pin-ring",
  "lab-iconic",
  "lab-sig",
  "lab-local",
] as const;

export function addCatalogPinLayers(map: MapLibreMap, sourceId = "catalog") {
  const layoutSort = { "circle-sort-key": sortKey };

  map.addLayer({
    id: "pin-halo",
    source: sourceId,
    type: "circle",
    layout: layoutSort,
    paint: {
      "circle-color": "#ffffff",
      "circle-radius": radius(1.7),
      "circle-blur": 0.7,
      "circle-opacity": zoomRamp([
        [9, 0],
        [12, 0.45],
        [15, 0.6],
      ]),
      "circle-pitch-alignment": "map",
    },
  });

  map.addLayer({
    id: "pin-dot",
    source: sourceId,
    type: "circle",
    layout: layoutSort,
    paint: {
      "circle-color": statusColor,
      "circle-radius": radius(1),
      "circle-stroke-color": "#fffaf2",
      "circle-stroke-width": zoomRamp([
        [8, 0],
        [11, 0.5],
        [14, 1],
        [17, 1.8],
        [19, 2.5],
      ]),
      "circle-opacity": dimmableZoomOpacity([
        [8, 0.6],
        [12, 0.85],
        [15, 1],
      ]),
      "circle-stroke-opacity": zoomRamp([
        [9, 0],
        [12, 0.9],
      ]),
    },
  });

  map.addLayer({
    id: "pin-ring",
    source: sourceId,
    type: "circle",
    paint: {
      "circle-color": "rgba(0,0,0,0)",
      "circle-radius": radius(1, 5),
      "circle-stroke-color": PIN_SELECTED_COLOR,
      "circle-stroke-width": 3,
      "circle-stroke-opacity": ["case", ["boolean", ["feature-state", "selected"], false], 1, 0],
    },
  });

  const addLabel = (
    id: string,
    filter: ExpressionSpecification,
    minzoom: number,
    size: [number, number],
  ) => {
    map.addLayer({
      id,
      source: sourceId,
      type: "symbol",
      minzoom,
      filter,
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Regular"],
        "text-size": ["interpolate", ["linear"], ["zoom"], minzoom, size[0], 18, size[1]],
        "text-variable-anchor": ["top", "bottom", "right", "left"],
        "text-radial-offset": ["interpolate", ["linear"], ["zoom"], minzoom, 0.9, 18, 1.4],
        "text-max-width": 7,
        "text-optional": true,
        "symbol-sort-key": ["-", 0, sortKey],
      },
      paint: {
        "text-color": "#23312e",
        "text-halo-color": "rgba(252,250,242,.96)",
        "text-halo-width": 1.6,
        "text-opacity": ["interpolate", ["linear"], ["zoom"], minzoom, 0, minzoom + 0.6, 1],
      },
    });
  };

  addLabel("lab-iconic", ["==", ["get", "tier"], "iconic"], 11.5, [11, 14]);
  addLabel("lab-sig", ["==", ["get", "tier"], "significant"], 14.2, [10.5, 13]);
  addLabel("lab-local", ["==", ["get", "tier"], "locally_significant"], 16, [10.5, 13]);
}

type PinHandlerOptions = {
  onSelect?: (marker: MapMarker | null) => void;
  initialSelectedId?: string | null;
};

export function attachCatalogPinHandlers(
  map: MapLibreMap,
  sourceId = "catalog",
  { onSelect, initialSelectedId }: PinHandlerOptions = {},
): () => void {
  let hoveredId: string | number | undefined;
  let selectedId: string | number | undefined = initialSelectedId ?? undefined;

  const setState = (id: string | number | undefined, key: "hover" | "selected", value: boolean) => {
    if (id === undefined) return;
    map.setFeatureState({ source: sourceId, id }, { [key]: value });
  };

  if (selectedId !== undefined) setState(selectedId, "selected", true);

  const onMove = (event: MapMouseEvent & { features?: MapGeoJSONFeature[] }) => {
    const feature = event.features?.[0];
    const id = feature?.id as string | number | undefined;
    if (id === hoveredId) return;
    if (hoveredId !== undefined) setState(hoveredId, "hover", false);
    hoveredId = id;
    if (hoveredId !== undefined) setState(hoveredId, "hover", true);
    map.getCanvas().style.cursor = id !== undefined ? "pointer" : "";
  };

  const onLeave = () => {
    if (hoveredId !== undefined) setState(hoveredId, "hover", false);
    hoveredId = undefined;
    map.getCanvas().style.cursor = "";
  };

  const onClick = (event: MapMouseEvent & { features?: MapGeoJSONFeature[] }) => {
    const properties = event.features?.[0]?.properties as unknown as MapMarker | undefined;
    const id = event.features?.[0]?.id as string | number | undefined;
    if (!properties?.id || id === undefined) return;
    if (selectedId !== undefined) setState(selectedId, "selected", false);
    selectedId = id;
    setState(selectedId, "selected", true);
    onSelect?.(properties);
  };

  map.on("mousemove", "pin-dot", onMove);
  map.on("mouseleave", "pin-dot", onLeave);
  map.on("click", "pin-dot", onClick);

  return () => {
    map.off("mousemove", "pin-dot", onMove);
    map.off("mouseleave", "pin-dot", onLeave);
    map.off("click", "pin-dot", onClick);
    if (hoveredId !== undefined) setState(hoveredId, "hover", false);
    if (selectedId !== undefined) setState(selectedId, "selected", false);
  };
}

/** Sync MapLibre selected ring when UI selection is cleared or changed externally. */
export function syncCatalogPinSelection(
  map: MapLibreMap,
  sourceId: string,
  previousId: string | null | undefined,
  nextId: string | null | undefined,
) {
  if (previousId) map.setFeatureState({ source: sourceId, id: previousId }, { selected: false });
  if (nextId) map.setFeatureState({ source: sourceId, id: nextId }, { selected: true });
}

/** Keep pins legible when the map is pitched in 3D. */
export function syncCatalogPinPitchAlignment(map: MapLibreMap, viewportAligned: boolean) {
  const alignment = viewportAligned ? "viewport" : "map";
  for (const layerId of ["pin-halo", "pin-dot", "pin-ring"] as const) {
    if (map.getLayer(layerId)) map.setPaintProperty(layerId, "circle-pitch-alignment", alignment);
  }
}