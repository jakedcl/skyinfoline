"use client";

import { Pause, Play } from "lucide-react";
import { eraColor, eraShares, TIME_END, TIME_START } from "@/lib/play-time";

const SHARES = eraShares();

type Props = {
  year: number;
  playing: boolean;
  countLabel: string;
  onYear: (year: number) => void;
  onPlay: () => void;
};

export function TimeBar({ year, playing, countLabel, onYear, onPlay }: Props) {
  const today = year >= TIME_END;
  const progress = (year - TIME_START) / (TIME_END - TIME_START);
  return (
    <section className="pl-time" aria-label="Time travel">
      <div className="pl-time-head">
        <p className="pl-year">{today ? "Today" : year}</p>
        <p className="pl-count">{countLabel}</p>
      </div>
      <button type="button" className="pl-play" onClick={onPlay} aria-label={playing ? "Pause" : "Play the city growing"}>
        {playing ? <Pause size={28} fill="currentColor" aria-hidden="true" /> : <Play size={28} fill="currentColor" aria-hidden="true" />}
      </button>
      <div className="pl-slider" style={{ ["--at" as string]: progress, ["--knob" as string]: eraColor(year) }}>
        <div className="pl-track" aria-hidden="true">
          {SHARES.map((era) => <span key={era.label} style={{ width: `${era.share}%`, background: era.color }} />)}
          <i />
        </div>
        <span className="pl-knob" aria-hidden="true" />
        <input
          type="range"
          min={TIME_START}
          max={TIME_END}
          value={year}
          onChange={(event) => onYear(Number(event.target.value))}
          aria-label="Year"
          aria-valuetext={today ? "Today" : String(year)}
        />
      </div>
      <div className="pl-ends" aria-hidden="true"><span>{TIME_START}</span><span>Today</span></div>
      <ul className="pl-legend" aria-label="Building colors by age">
        {SHARES.map((era) => <li key={era.label}><span style={{ background: era.color }} aria-hidden="true" />{era.label}</li>)}
        <li><span style={{ background: "white", border: "1px solid currentColor" }} aria-hidden="true" />Year unknown</li>
      </ul>
    </section>
  );
}
