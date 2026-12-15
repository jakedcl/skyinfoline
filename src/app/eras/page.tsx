import Link from "next/link";
import { photoBuildingsForEra } from "@/lib/catalog";
import { BuildingCardGrid } from "@/components/building-card";
import { eraNames, explorePath } from "@/lib/presentation";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata("/eras", "Browse by era", "Explore New York City buildings grouped by historical era.");

export default function ErasPage() {
  const eras = Object.entries(eraNames);
  return (
    <div className="frame browse-index">
      <h1>Browse by era</h1>
      <p className="browse-lede">Twelve eras from Dutch New Amsterdam through projects still on the boards.</p>
      <div className="browse-index-sections">
        {eras.map(([id, label]) => {
          const sample = photoBuildingsForEra(id, 4);
          return (
            <section key={id} aria-labelledby={`era-${id}`}>
              <div className="section-head">
                <h2 id={`era-${id}`}><Link href={explorePath({ era: id })}>{label}</Link></h2>
                <Link className="text-link" href={explorePath({ era: id })}>Explore era</Link>
              </div>
              {sample.length > 0 ? <BuildingCardGrid buildings={sample} /> : (
                <p className="browse-empty">No photographed buildings indexed for this era yet.</p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}