import Link from "next/link";
import { buildingPath } from "@/lib/presentation";
import type { StyleYearAxisItem } from "@/lib/atlas-reference";

export function StyleYearAxis({
  items,
  minYear,
  maxYear,
  back,
}: {
  items: StyleYearAxisItem[];
  minYear: number;
  maxYear: number;
  back?: string;
}) {
  const span = Math.max(1, maxYear - minYear);

  return (
    <figure className="ref-year-axis" aria-label="Buildings on a completion year axis">
      <h2 className="ref-section-title">Year axis</h2>
      <div className="ref-year-axis-track" style={{ ["--ref-year-min" as string]: String(minYear) }}>
        <YearAxisScale minYear={minYear} maxYear={maxYear} />
        <ol className="ref-year-axis-dots">
          {items.map((item) => {
            const year = item.yearSort ?? minYear;
            const left = ((year - minYear) / span) * 100;
            return (
              <li
                key={item.id}
                className={item.marked ? "is-marked" : undefined}
                style={{ left: `${left}%` }}
              >
                <Link
                  href={buildingPath(item.id, back)}
                  aria-label={`${item.name}${item.year ? `, ${item.year}` : ""}${item.marked ? " (Woolworth Building)" : ""}`}
                >
                  <span className="ref-year-dot" />
                  <span className="ref-year-label">{item.year ?? "?"}</span>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
      <figcaption className="ref-axis-caption">
        {items.length.toLocaleString("en-US")} buildings · {minYear}–{maxYear}.
        {items.some((item) => item.marked) && " Woolworth Building marked."}
      </figcaption>
    </figure>
  );
}

function YearAxisScale({ minYear, maxYear }: { minYear: number; maxYear: number }) {
  const ticks: number[] = [];
  const step = spanStep(maxYear - minYear);
  const start = Math.ceil(minYear / step) * step;
  for (let year = start; year <= maxYear; year += step) ticks.push(year);
  if (!ticks.includes(minYear)) ticks.unshift(minYear);
  if (!ticks.includes(maxYear)) ticks.push(maxYear);
  const span = Math.max(1, maxYear - minYear);
  return (
    <div className="ref-year-axis-scale" aria-hidden="true">
      {ticks.map((year) => (
        <span key={year} style={{ left: `${((year - minYear) / span) * 100}%` }}>
          {year}
        </span>
      ))}
    </div>
  );
}

function spanStep(span: number) {
  if (span <= 30) return 5;
  if (span <= 80) return 10;
  if (span <= 160) return 20;
  return 50;
}