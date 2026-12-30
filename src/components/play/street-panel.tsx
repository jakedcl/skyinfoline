"use client";

import { Maximize2, Minimize2, X } from "lucide-react";
import { SkylineExplorer, type StreetView } from "@/components/skyline-explorer";
import "@/app/skyline-view/skyline-view.css";

type Props = Omit<StreetView, "head"> & {
  notice: string | null;
  busy: boolean;
  big: boolean;
  onBig: (big: boolean) => void;
  /** Left out while the light bar offers the same thing. */
  onAbout?: () => void;
  onClose: () => void;
};
const NO_QUERY = {};

/** What the little person on the home map sees: Skyline View in a panel. */
export default function StreetPanel({ notice, busy, big, onBig, onAbout, onClose, ...view }: Props) {
  return (
    <SkylineExplorer
      initialQuery={NO_QUERY}
      street={{
        ...view,
        head: (sight) => (
          <header className="pl-street-head">
            <div>
              <h2>{view.stand.name}</h2>
              <p role="status" className={notice ? "is-notice" : undefined}>{notice ?? (busy ? "Walking…" : sight)}</p>
            </div>
            {view.selectedId && onAbout && <button type="button" className="pl-textbtn pl-about" onClick={onAbout}>About it</button>}
            <button type="button" className="pl-round" onClick={() => onBig(!big)} aria-label={big ? "Make smaller" : "Fill the screen"}>{big ? <Minimize2 size={20} strokeWidth={2.8} /> : <Maximize2 size={20} strokeWidth={2.8} />}</button>
            <button type="button" className="pl-round" onClick={onClose} aria-label="Back to the map"><X size={22} strokeWidth={2.8} /></button>
          </header>
        ),
      }}
    />
  );
}
