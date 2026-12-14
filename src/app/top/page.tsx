import Image from "next/image";
import Link from "next/link";
import { Shuffle } from "lucide-react";
import { topBuildings } from "@/lib/catalog";
import { boroughs, buildingPath } from "@/lib/presentation";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata("/top", "The 100 buildings to know", "New York's most famous buildings, ranked: landmarks, towers and places the whole world writes about.");

export default function TopPage() {
  const top = topBuildings(100);
  const byBorough = boroughs.filter((borough) => borough !== "Manhattan").map((borough) => ({ borough, list: topBuildings(5, (record) => record.borough === borough) }));
  return (
    <article className="frame prose-page top-page">
      <p className="eyebrow">Ranked</p>
      <h1>The 100 buildings to know</h1>
      <p>Ranked by how widely the world writes about each building (the number of Wikipedia languages with an article on it), plus landmark status, height and our own research.</p>
      <p><Link className="text-link" href="/random"><Shuffle size={17} aria-hidden="true" /> Surprise me with a random building</Link></p>
      <ol className="top-list">
        {top.map((building, index) => (
          <li key={building.id}>
            <Link href={buildingPath(building.id, "/top")} prefetch={false}>
              <span className="top-rank">{index + 1}</span>
              <span className="top-thumb">
                {building.photo ? <Image src={building.photo.path} alt={building.photo.alt} width={120} height={90} unoptimized /> : <span aria-hidden="true" />}
              </span>
              <span className="top-text">
                <strong>{building.name}</strong>
                <span>{[building.borough, building.year].filter(Boolean).join(" · ")}{building.languages > 0 && <> · Wikipedia in {building.languages} {building.languages === 1 ? "language" : "languages"}</>}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <h2>Top five beyond Manhattan</h2>
      {byBorough.map(({ borough, list }) => list.length > 0 && (
        <section key={borough}>
          <h3>{borough}</h3>
          <ol className="top-list compact">
            {list.map((building) => (
              <li key={building.id}><Link href={buildingPath(building.id, "/top")} prefetch={false}><span className="top-text"><strong>{building.name}</strong><span>{building.year}</span></span></Link></li>
            ))}
          </ol>
        </section>
      ))}
    </article>
  );
}
