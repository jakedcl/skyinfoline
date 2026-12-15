import Link from "next/link";
import { eraIndex, referenceCatalogCounts } from "@/lib/atlas-reference";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "/eras",
  "Eras",
  "Buildings grouped by catalog era across New York City history.",
);

export default function ErasIndexPage() {
  const eras = eraIndex();
  const counts = referenceCatalogCounts();

  return (
    <div className="frame ref-page">
      <h1>Eras</h1>
      <p className="ref-lead">
        {eras.length.toLocaleString("en-US")} catalog eras covering{" "}
        {counts.buildings.toLocaleString("en-US")} published buildings.
      </p>
      <ul className="ref-index-list">
        {eras.map((item) => (
          <li key={item.key}>
            <Link href={`/eras/${item.key}`}>
              <span>{item.name}</span>
              <span className="ref-index-count">{item.count.toLocaleString("en-US")}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}