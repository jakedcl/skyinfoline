"use client";

import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { LightButton } from "@/components/play/building-card";
import type { MapPlace } from "@/lib/map-places";

type Props = {
  place: MapPlace;
  onClose: () => void;
  light?: { on: boolean; toggle: () => void };
};

/** Map card for a bridge or housing complex that has no catalog page. */
export function PlaceCard({ place, onClose, light }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const card = useRef<HTMLElement>(null);

  useEffect(() => {
    card.current?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [place.id]);

  return (
    <section className="pl-card" aria-label={place.kind === "bridge" ? "Bridge" : "Housing complex"} ref={card}>
      <button type="button" className="pl-round pl-card-close" onClick={onClose} aria-label="Close">
        <X size={24} strokeWidth={2.8} />
      </button>
      <div className="pl-card-title">
        <h1 ref={heading} tabIndex={-1}>{place.name}</h1>
      </div>
      <dl className="pl-facts">
        {place.year !== null && (
          <div className="is-sand"><dt>{place.kind === "bridge" ? "Opened" : "Year"}</dt><dd>{place.year}</dd></div>
        )}
      </dl>
      {light && <div className="pl-card-actions"><LightButton {...light} /></div>}
    </section>
  );
}
