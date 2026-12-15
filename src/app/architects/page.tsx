import Link from "next/link";
import { buildingsByArchitect, enrichSummaries, buildingSummary, popularArchitects } from "@/lib/catalog";
import { BuildingCardGrid } from "@/components/building-card";
import { explorePath } from "@/lib/presentation";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "/architects",
  "Browse by architect",
  "Explore New York City buildings by architect or builder as recorded in the catalog.",
);

export default function ArchitectsPage() {
  return (
    <div className="frame browse-index">
      <h1>Browse by architect</h1>
      <p className="browse-lede">Names come from catalog research and city records — never inferred from photos alone.</p>
      <ul className="architect-index">
        {popularArchitects.slice(0, 48).map(({ name, count }) => (
          <li key={name}>
            <Link href={explorePath({ architect: name })}>
              <strong>{name}</strong>
              <span>{count.toLocaleString("en-US")} buildings</span>
            </Link>
          </li>
        ))}
      </ul>
      <section className="browse-index-featured" aria-labelledby="architect-featured">
        <div className="section-head">
          <h2 id="architect-featured">Highlighted practices</h2>
        </div>
        <div className="architect-featured-grid">
          {popularArchitects.slice(0, 3).map(({ name }) => {
            const sample = enrichSummaries(
              buildingsByArchitect(name, 3).map((record) => buildingSummary(record)),
            );
            return sample.length ? (
              <article key={name}>
                <h3><Link href={explorePath({ architect: name })}>{name}</Link></h3>
                <BuildingCardGrid buildings={sample} />
              </article>
            ) : null;
          })}
        </div>
      </section>
    </div>
  );
}