"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import landmarks from "@/lib/viewing-spots.json";

const SpotMap = dynamic(() => import("./spot-map"), {
  ssr: false,
  loading: () => <p role="status">Loading map…</p>,
});
const compass = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

export function ViewingSpots() {
  const [index, setIndex] = useState(0);
  const [rank, setRank] = useState(0);
  const target = landmarks[index];
  const spot = target.spots[rank];
  return (
    <section className="view-grid">
      <select
        aria-label="Landmark"
        value={index}
        onChange={(e) => {
          setIndex(Number(e.target.value));
          setRank(0);
        }}
      >
        {landmarks.map(({ name }, i) => (
          <option key={name} value={i}>
            {name}
          </option>
        ))}
      </select>
      <div className="view-map">
        <SpotMap target={target} rank={rank} onPick={setRank} />
      </div>
      <div>
        <div className="view-direction" aria-live="polite">
          <strong>{spot.label}</strong>
          <span>
            Look {compass[Math.round(spot.bearing / 45) % 8]} · {spot.bearing}° toward {target.name}
          </span>
          <a href={`https://www.google.com/maps/search/?api=1&query=${spot.lat},${spot.lng}`}>
            Open spot in Google Maps ↗
          </a>
        </div>
        <h2>Estimated views</h2>
        <ol>
          {target.spots.map((row, i) => (
            <li key={row.label}>
              <button type="button" aria-pressed={rank === i} onClick={() => setRank(i)}>
                <b>{i + 1}</b>
                <span>
                  {row.label}
                  <small>
                    ~{row.visible}% of {target.subject} visible · {row.metres.toLocaleString("en-US")} m away
                  </small>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
