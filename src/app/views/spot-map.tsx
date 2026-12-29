import { useEffect, useRef, useState } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import type landmarks from "@/lib/viewing-spots.json";

type Props = { target: (typeof landmarks)[number]; rank: number; onPick: (rank: number) => void };

export default function SpotMap({ target, rank, onPick }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const instance = L.map(container.current!, { scrollWheelZoom: false, zoomSnap: 0.25 });
    map.current = instance;
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    })
      .on("tileerror", () => setFailed(true))
      .on("tileload", () => setFailed(false))
      .addTo(instance);
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(container.current!);
    return () => {
      observer.disconnect();
      instance.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = map.current!;
    const layers = L.layerGroup().addTo(instance);
    const end = L.latLng(target.lat, target.lng);
    const points = target.spots.map((s) => L.latLng(s.lat, s.lng));
    L.polyline([points[rank], end], { color: "#12224a", weight: 5, dashArray: "9 8" }).addTo(layers);
    L.marker(end, {
      title: target.name,
      keyboard: false,
      interactive: false,
      icon: L.divIcon({ className: "view-pin goal", html: "★", iconSize: [36, 36] }),
    }).addTo(layers);
    instance.fitBounds(L.latLngBounds([...points, end]), { padding: [52, 52], animate: false });
    const pins = L.layerGroup().addTo(layers);
    // Keep nearby sites individually tappable while preserving the true ray endpoints.
    function placePins() {
      pins.clearLayers();
      const used = [instance.latLngToLayerPoint(end)];
      points.forEach((point, i) => {
        const origin = instance.latLngToLayerPoint(point);
        let pixel = origin;
        for (let step = 0; step < 24 && used.some((p) => p.distanceTo(pixel) < 38); step++) {
          const angle = (step * Math.PI) / 6;
          const radius = step < 12 ? 42 : 80;
          pixel = origin.add(L.point(Math.cos(angle) * radius, Math.sin(angle) * radius));
        }
        used.push(pixel);
        const position = instance.layerPointToLatLng(pixel);
        if (pixel !== origin) {
          L.polyline([point, position], { color: "#12224a", weight: 2 }).addTo(pins);
          L.circleMarker(point, { radius: 3, color: "#12224a", fillOpacity: 1 }).addTo(pins);
        }
        L.marker(position, {
          title: target.spots[i].label,
          zIndexOffset: rank === i ? 1000 : 0,
          icon: L.divIcon({
            className: "view-pin" + (rank === i ? " active" : ""),
            html: String(i + 1),
            iconSize: [34, 34],
          }),
        })
          .on("click", () => onPick(i))
          .addTo(pins);
      });
    }
    placePins();
    instance.on("zoomend", placePins);
    return () => {
      instance.off("zoomend", placePins);
      layers.remove();
    };
  }, [target, rank, onPick]);

  return (
    <>
      <div ref={container} aria-label="Numbered viewpoints and a star at the landmark" />
      {failed && <p role="alert">Some map tiles didn’t load. Use the list below.</p>}
    </>
  );
}
