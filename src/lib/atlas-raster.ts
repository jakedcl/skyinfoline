import * as L from "leaflet";
import type { AtlasPoint } from "./atlas";
import type { AtlasCamera } from "./atlas-camera";
import { pointMatchesFilters, type AtlasFilters } from "./atlas-filters";

const colors = { standing: "#b94b2e", lost: "#8b622f", projects: "#3a6184", other: "#667085" };

// Leaflet's 256px raster tiles need one extra zoom level for MapLibre's 512px scale.
export function createRasterMap(
  element: HTMLElement,
  initial: AtlasCamera,
  points: AtlasPoint[],
  state: () => { filters: AtlasFilters; selected: string | null },
  select: (id: string) => void,
  onView: (camera: AtlasCamera, ids: string[]) => void,
) {
  const renderer = L.canvas({ tolerance: 4 });
  const map = L.map(element, {
    renderer, zoomControl: false, zoomSnap: 0.25, minZoom: 9, maxZoom: 19,
  }).setView([initial.lat, initial.lng], initial.zoom + 1);
  L.control.zoom({ position: "topright" }).addTo(map);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }).addTo(map);
  renderer.addTo(map);
  const pins = L.layerGroup().addTo(map);
  const refresh = () => {
    const { selected, filters } = state();
    pins.clearLayers();
    const bounds = map.getBounds();
    const ids: string[] = [];
    const zoom = map.getZoom();
    const radius = Math.min(9, Math.max(3, zoom - 10));
    let active: L.CircleMarker | undefined;
    for (const point of points) {
      if (!bounds.contains([point.lat, point.lng])) continue;
      const matches = pointMatchesFilters(point, filters);
      if (matches) ids.push(point.id);
      const picked = point.id === selected;
      if (!matches && !picked) continue;
      const pin = L.circleMarker([point.lat, point.lng], {
        radius: picked ? radius + 4 : radius, weight: picked ? 3 : 1.5,
        color: picked ? "#153e37" : "#fff", fillOpacity: 0.92,
        fillColor: picked ? "#ff943d" : colors[point.statusGroup],
      }).addTo(pins);
      pin.on("click", () => select(point.id));
      pin.bindTooltip(() => {
        const label = document.createElement("span");
        label.textContent = point.name;
        return label;
      });
      if (picked) active = pin;
    }
    active?.bringToFront();
    const { lat, lng } = map.getCenter();
    onView({ lat, lng, zoom: zoom - 1, pitch: 0, bearing: 0 }, ids);
  };
  map.on("moveend", refresh);
  const observer = new ResizeObserver(() => map.invalidateSize());
  observer.observe(element);
  refresh();
  return {
    refresh,
    jump(camera: AtlasCamera) {
      map.setView([camera.lat, camera.lng], camera.zoom + 1, { animate: false });
    },
    focus(point: AtlasPoint) {
      map.setView([point.lat, point.lng], Math.max(17, map.getZoom()), { animate: false });
    },
    fit(matches: AtlasPoint[]) {
      map.fitBounds(matches.map(p => [p.lat, p.lng] as L.LatLngTuple), {
        padding: [40, 75], maxZoom: 17, animate: false,
      });
    },
    remove() {
      observer.disconnect();
      map.off("moveend", refresh);
      pins.clearLayers();
      map.remove();
    },
  };
}

export type RasterMap = ReturnType<typeof createRasterMap>;
