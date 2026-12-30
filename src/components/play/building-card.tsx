"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Lightbulb, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { ThenNow } from "@/components/play/then-now";
import type { AtlasPoint } from "@/lib/atlas";
import type { AtlasSelectionDetail } from "@/lib/atlas-selection-detail";
import { finishedYear } from "@/lib/play-time";
import { buildingPath, statusLabel } from "@/lib/presentation";

export type NextStop = {
  point: AtlasPoint;
  meters: number;
  /** Replaces "Next stop" and the walking distance where neither applies. */
  label?: string;
  note?: string;
};

type Props = {
  point: AtlasPoint;
  /** Null until it loads; the card shows what the map already knows meanwhile. */
  detail: AtlasSelectionDetail | null;
  failed: boolean;
  next: NextStop | null;
  back: string;
  onNext: (id: string) => void;
  onClose: () => void;
  onRetry: () => void;
  /** Lights up the places that can see it, where there is a map to do that on. */
  light?: { on: boolean; toggle: () => void };
};

function awayLabel(meters: number) {
  const feet = Math.max(50, Math.round((meters * 3.281) / 50) * 50);
  return feet <= 1000 ? `About ${feet.toLocaleString("en-US")} ft away` : `About ${Math.round(meters / 80)} min on foot`;
}

export function LightButton({ on, toggle }: { on: boolean; toggle: () => void }) {
  return (
    <button type="button" className="pl-btn pl-light-btn" aria-pressed={on} onClick={toggle}>
      <Lightbulb size={20} strokeWidth={2.6} aria-hidden="true" /> {on ? "Turn off the light" : "Where can I see it?"}
    </button>
  );
}

export function BuildingCard({ point, detail, failed, next, back, onNext, onClose, onRetry, light }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const card = useRef<HTMLElement>(null);

  useEffect(() => {
    card.current?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [point.id]);

  const year = finishedYear(point.year);
  const yearLabel = point.cityYearEstimate ? "City estimate" : point.statusGroup === "projects" ? "Planned for" : "Finished";
  const circa = point.year?.startsWith("c.") ?? false;
  const place = [detail?.address ?? point.address, point.borough].filter(Boolean).join(", ");
  const photos = detail?.photos ?? [];

  return (
    <section className="pl-card" aria-label="Building" ref={card}>
      <button type="button" className="pl-round pl-card-close" onClick={onClose} aria-label="Close building">
        <X size={24} strokeWidth={2.8} />
      </button>
      {photos.length > 0 ? <ThenNow key={point.id} photos={photos} /> : point.photoUrl ? (
        <div className="pl-photo"><Image src={point.photoUrl} alt={point.name} width={800} height={600} unoptimized /></div>
      ) : null}
      <div className="pl-card-title">
        <h1 ref={heading} tabIndex={-1}>{point.name}</h1>
        {detail?.blurb ? <p>{detail.blurb}</p> : place && place !== point.name ? <p>{place}</p> : null}
        {point.status !== "standing" && <p className="pl-flag">{statusLabel(point.status)}</p>}
      </div>
      <dl className="pl-facts">
        {year !== null && <div className="is-sand"><dt>{yearLabel}</dt><dd>{circa ? `c. ${year}` : year}</dd></div>}
        {point.roofFt > 0 && <div className="is-sky"><dt>Tall</dt><dd>{Math.round(point.roofFt).toLocaleString("en-US")} ft</dd></div>}
        {detail?.styleLabel && (
          <div className="is-pink"><dt>Style</dt><dd>{detail.styleSlug ? <Link href={`/styles/${detail.styleSlug}`}>{detail.styleLabel}</Link> : detail.styleLabel}</dd></div>
        )}
      </dl>
      {detail?.architectName && (
        <p className="pl-card-line">
          Designed by {detail.architectSlug ? <Link href={`/architects/${detail.architectSlug}`}>{detail.architectName}</Link> : detail.architectName}
        </p>
      )}
      {failed && (
        <p className="pl-card-line" role="alert">Some details didn&apos;t load. <button type="button" className="pl-textbtn" onClick={onRetry}>Try again</button></p>
      )}
      <div className="pl-card-actions">
        {next && (
          <button type="button" className="pl-next" onClick={() => onNext(next.point.id)}>
            {next.point.photoUrl && <Image src={next.point.photoUrl} alt="" width={44} height={44} unoptimized />}
            <span><strong>{next.label ?? "Next stop"}: {next.point.name}</strong><small>{next.note ?? awayLabel(next.meters)}</small></span>
            <ArrowRight size={24} strokeWidth={2.8} aria-hidden="true" />
          </button>
        )}
        <Link className="pl-btn" href={buildingPath(point.id, back)}>See everything about it</Link>
        {point.status === "standing" && (light ? <LightButton {...light} /> : <Link className="pl-btn" href={`/views?${new URLSearchParams({ b: point.id })}`}>Where to see it from</Link>)}
      </div>
      {photos.length > 0 && (
        <p className="pl-credit">
          {photos.length > 1 ? "Photos: " : "Photo: "}
          {photos.map((photo, index) => (
            <span key={photo.path}>{index > 0 && " / "}<a href={photo.source}>{photo.credit}</a></span>
          ))}
        </p>
      )}
    </section>
  );
}
