import type { AtlasPoint } from "@/lib/atlas";
import { drawnHeight } from "@/lib/toy-city";
import type { Map as MapLibreMap } from "maplibre-gl";

const PHONE = "(max-width: 48rem)";

export const isPhone = () => window.matchMedia(PHONE).matches;

/** Map area left uncovered by the panels, so buildings are centered where they can be seen. */
export function viewPadding(card: boolean) {
  const street = document.querySelector(".pl-street:not(.is-big)")?.getBoundingClientRect();
  const lit = document.querySelector(".pl-light")?.getBoundingClientRect();
  if (!isPhone()) return { left: 420, right: 24, top: lit ? lit.bottom + 50 : 24, bottom: street ? window.innerHeight - street.top : window.innerWidth < 1184 ? 170 : 130 };
  if (street || lit) return { left: 0, right: 0, top: lit ? lit.bottom : 80, bottom: street ? window.innerHeight - street.top : 90 };
  return { left: 0, right: 0, top: 80, bottom: card ? Math.round(window.innerHeight * 0.56) : 250 };
}

export function meters(a: AtlasPoint, b: AtlasPoint) {
  const x = (a.lng - b.lng) * 84_300;
  const y = (a.lat - b.lat) * 111_000;
  return Math.hypot(x, y);
}

/** Camera for one building. Tall towers need more room above them. */
export function buildingView(point: AtlasPoint) {
  const zoom = point.roofFt > 700 ? 15.3 : point.roofFt > 350 ? 15.8 : 16.4;
  return {
    center: [point.lng, point.lat] as [number, number],
    zoom: isPhone() && point.roofFt > 350 ? zoom - 0.8 : zoom,
    pitch: 58,
    padding: viewPadding(true),
  };
}

/** Screen position of a building's roof, as tall as it is drawn. MapLibre only projects ground points, so the height is added by hand. */
export function roofPosition(map: MapLibreMap, point: AtlasPoint, meters = point.roofFt * 0.3048) {
  const ground = map.project([point.lng, point.lat]);
  const bearing = (map.getBearing() * Math.PI) / 180;
  const sideways = map.project([
    point.lng + (100 * Math.cos(bearing)) / 84_300,
    point.lat - (100 * Math.sin(bearing)) / 111_000,
  ]);
  const pixelsPerMeter = Math.hypot(sideways.x - ground.x, sideways.y - ground.y) / 100;
  const rise = drawnHeight(meters, map.getZoom()) * pixelsPerMeter * Math.sin((map.getPitch() * Math.PI) / 180);
  return { x: ground.x, y: ground.y - rise };
}

export function fitPoints(map: MapLibreMap | null, points: AtlasPoint[], duration: number) {
  if (!map || !points.length) return;
  // A few far-off matches would shrink everything else to specks, so frame the middle 80%.
  const range = (values: number[]) => {
    const sorted = values.sort((a, b) => a - b);
    const trim = sorted.length >= 10 ? Math.floor(sorted.length / 10) : 0;
    return [sorted[trim], sorted[sorted.length - 1 - trim]];
  };
  const [west, east] = range(points.map((point) => point.lng));
  const [south, north] = range(points.map((point) => point.lat));
  map.fitBounds(
    [[west, south], [east, north]],
    { padding: 40, maxZoom: 16, pitch: 40, bearing: 0, duration, essential: false },
  );
}
