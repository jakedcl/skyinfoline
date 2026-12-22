"use client";

import Image from "next/image";
import { MoveHorizontal } from "lucide-react";
import { useState } from "react";
import type { SelectionPhoto } from "@/lib/atlas-selection-detail";

function Photo({ photo }: { photo: SelectionPhoto }) {
  return <Image src={photo.path} alt={photo.alt} width={800} height={600} unoptimized loading="eager" draggable={false} />;
}

/** One photo, or an old and a new one with a handle to wipe between them. */
export function ThenNow({ photos }: { photos: SelectionPhoto[] }) {
  const [split, setSplit] = useState(50);
  const [then, now] = photos;
  if (!then) return null;
  if (!now) return <div className="pl-photo"><Photo photo={then} /></div>;

  return (
    <div className="pl-photo pl-then-now" style={{ ["--split" as string]: `${split}%` }}>
      <Photo photo={now} />
      <div className="pl-then"><Photo photo={then} /></div>
      <span className="pl-photo-label is-then" aria-hidden="true">{then.label}</span>
      <span className="pl-photo-label is-now" aria-hidden="true">{now.label}</span>
      <span className="pl-wipe-line" aria-hidden="true" />
      <span className="pl-wipe-handle" aria-hidden="true"><MoveHorizontal size={22} strokeWidth={2.6} /></span>
      <input
        type="range"
        min={0}
        max={100}
        value={split}
        onChange={(event) => setSplit(Number(event.target.value))}
        aria-label={`Slide between ${then.label} and ${now.label}`}
        aria-valuetext={`${split}% ${then.label}, ${100 - split}% ${now.label}`}
      />
    </div>
  );
}
