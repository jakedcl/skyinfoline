import { useState } from "react";
import { ROSE_SLICES, type Best } from "@/lib/sightlines";
import { compassName } from "@/lib/skyline-view";
import { brightness, lightCss } from "@/components/play/light";

const WIDTH = 360 / ROSE_SLICES, HOLE = 13, REACH = 82;
const point = (degrees: number, radius: number) => `${(Math.sin(degrees * Math.PI / 180) * radius).toFixed(2)} ${(-Math.cos(degrees * Math.PI / 180) * radius).toFixed(2)}`;

function wedge(index: number, radius: number) {
  const from = index * WIDTH - WIDTH / 2 + 0.7, to = from + WIDTH - 1.4;
  return `M${point(from, HOLE)} L${point(from, radius)} A${radius} ${radius} 0 0 1 ${point(to, radius)} L${point(to, HOLE)} Z`;
}

type Props = {
  slices: Best["slices"];
  /** Directions out from the building, in degrees, to its best spot and to where the visitor stands. */
  toward: number;
  standing: number | null;
  onPick: (index: number) => void;
};

/** The best view out in each direction from the building. A longer, brighter slice is a better side to see it from. */
export function LightRose({ slices, toward, standing, onPick }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const best = Math.round(toward / WIDTH) % ROSE_SLICES, top = Math.max(0.01, ...slices.map((slice) => slice?.score ?? 0));
  const shown = hover ?? best;
  const percent = Math.round(Math.min(1, (slices[shown]?.score ?? 0) / top) * 100);
  return (
    <div className="vf-rose">
      <svg viewBox="-100 -100 200 200" role="img" aria-label={`Best side: ${compassName(best * WIDTH)} of the building`} onPointerLeave={() => setHover(null)}>
        {[1 / 3, 2 / 3, 1].map((ring) => <circle key={ring} r={HOLE + (REACH - HOLE) * ring} className="vf-ring" />)}
        {slices.map((place, index) => {
          const score = place?.score ?? 0, share = score / top;
          return (
            <g key={index} onPointerEnter={() => setHover(index)} onClick={() => place && onPick(place.index)} className={place ? "is-open" : undefined}>
              <path d={wedge(index, REACH)} fill="transparent" />
              <path d={wedge(index, HOLE + 2 + (REACH - HOLE - 2) * share)} fill={lightCss(brightness(score, top))} stroke={hover === index ? "#fff" : "none"} strokeWidth={1.5} />
            </g>
          );
        })}
        {standing !== null && <path className="vf-here" d="M0 -98 L5 -87 L-5 -87 Z" transform={`rotate(${standing})`} />}
        {["N", "E", "S", "W"].map((name, index) => <text key={name} x={[0, 93, 0, -93][index]} y={[-91, 0, 92, 0][index]} dy="0.35em">{name}</text>)}
        <circle r={5} fill="#ffd23f" />
      </svg>
      <div>
        <h2>Which side?</h2>
        <p>{hover === null ? "Best side to see it from:" : "From this side:"} <strong>{compassName(shown * WIDTH)}</strong></p>
        <small>{hover === null ? "Pick a slice to stand on that side." : slices[shown] ? `${percent}% as good as the best spot` : "No clear view"}</small>
      </div>
    </div>
  );
}
