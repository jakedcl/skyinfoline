import Link from "next/link";
import { referenceCatalogCounts, styleIndex } from "@/lib/atlas-reference";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "/styles",
  "Architectural styles",
  "Buildings grouped by architectural style in the published catalog.",
);

export default function StylesIndexPage() {
  const styles = styleIndex();
  const counts = referenceCatalogCounts();

  return (
    <div className="frame ref-page">
      <h1>Styles</h1>
      <p className="ref-lead">
        {styles.length.toLocaleString("en-US")} style groupings across{" "}
        {counts.buildings.toLocaleString("en-US")} published buildings. A building may appear under more than one style.
      </p>
      <ul className="ref-index-list">
        {styles.map((item) => (
          <li key={item.key}>
            <Link href={`/styles/${item.slug}`}>
              <span>{item.name}</span>
              <span className="ref-index-count">{item.count.toLocaleString("en-US")}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}