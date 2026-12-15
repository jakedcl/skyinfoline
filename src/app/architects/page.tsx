import Link from "next/link";
import { architectIndex, referenceCatalogCounts } from "@/lib/atlas-reference";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "/architects",
  "Architects",
  "Buildings grouped by architect across the published catalog.",
);

export default function ArchitectsIndexPage() {
  const architects = architectIndex();
  const counts = referenceCatalogCounts();

  return (
    <div className="frame ref-page">
      <h1>Architects</h1>
      <p className="ref-lead">
        {architects.length.toLocaleString("en-US")} architects with catalogued work across{" "}
        {counts.buildings.toLocaleString("en-US")} published buildings. Grouping uses reviewed name aliases only.
      </p>
      <ul className="ref-index-list">
        {architects.map((item) => (
          <li key={item.key}>
            <Link href={`/architects/${item.slug}`}>
              <span>{item.name}</span>
              <span className="ref-index-count">{item.count.toLocaleString("en-US")}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}