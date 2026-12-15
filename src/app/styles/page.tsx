import Link from "next/link";
import { photoBuildingsForStyle, popularStyles } from "@/lib/catalog";
import { BuildingCardGrid } from "@/components/building-card";
import { explorePath } from "@/lib/presentation";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata("/styles", "Browse by style", "Explore New York City buildings grouped by architectural style.");

export default function StylesPage() {
  return (
    <div className="frame browse-index">
      <h1>Browse by style</h1>
      <p className="browse-lede">Art Deco, Romanesque Revival, Brutalism, and dozens of other recorded styles.</p>
      <div className="browse-index-sections">
        {popularStyles.slice(0, 20).map(({ name, count }) => {
          const sample = photoBuildingsForStyle(name, 4);
          return (
            <section key={name} aria-labelledby={`style-${name}`}>
              <div className="section-head">
                <h2 id={`style-${name}`}>
                  <Link href={explorePath({ style: name })}>{name}</Link>
                  <span className="browse-count"> · {count.toLocaleString("en-US")}</span>
                </h2>
                <Link className="text-link" href={explorePath({ style: name })}>See all</Link>
              </div>
              {sample.length > 0 ? <BuildingCardGrid buildings={sample} /> : (
                <p className="browse-empty">No lead photos yet for this style.</p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}