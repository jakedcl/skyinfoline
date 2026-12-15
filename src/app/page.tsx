import Image from "next/image";
import Link from "next/link";
import { ChevronRight, Map } from "lucide-react";
import { BuildingCardGrid } from "@/components/building-card";
import {
  boroughCounts,
  photoBuildingsForEra,
  photoBuildingsForStyle,
  photoFeaturedBuildings,
  popularStyles,
} from "@/lib/catalog";
import { boroughs, eraNames, explorePath } from "@/lib/presentation";
import { homeDescription, homeTitle, pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata("/", homeTitle, homeDescription);

const heroEras = ["setback_and_art_deco", "pre_zoning_boom", "postwar_modern"] as const;
const homeStyles = popularStyles.slice(0, 4);

export default function Home() {
  const featured = photoFeaturedBuildings(12);

  return (
    <div className="frame home">
      <section className="hero" aria-labelledby="home-title">
        <div className="hero-copy">
          <p className="eyebrow">The New York City building catalog</p>
          <h1 id="home-title">New York,<br /><em>building by building.</em></h1>
          <p className="hero-intro">
            Photo-led browsing through eras, styles, and architects — or search from the header anytime.
          </p>
          <Link className="button-accent hero-cta" href="/explore">Browse the catalog</Link>
        </div>
        <figure className="hero-photo">
          <div className="hero-photo-window">
            <Image
              src="/nyc-skyline-from-brooklyn.jpg"
              alt="Early twentieth-century Lower Manhattan skyline seen across the East River from the Brooklyn waterfront"
              fill
              preload
              sizes="(max-width: 760px) 90vw, 46vw"
            />
          </div>
          <figcaption>
            <span>New York skyline from Brooklyn, 1900–1920 · <a href="https://www.loc.gov/item/2016796126/">Library of Congress</a></span>
            <Link href="/skyline">Identify the buildings</Link>
          </figcaption>
        </figure>
      </section>

      <section className="browse-section" aria-labelledby="era-browse-title">
        <div className="section-head">
          <h2 id="era-browse-title">Browse by era</h2>
          <Link className="text-link" href="/eras">All eras</Link>
        </div>
        <div className="era-browse-grid">
          {heroEras.map((era) => {
            const cards = photoBuildingsForEra(era, 6);
            return (
              <article key={era} className="era-browse-card">
                <header>
                  <h3><Link href={explorePath({ era })}>{eraNames[era]}</Link></h3>
                </header>
                {cards.length > 0 && <BuildingCardGrid buildings={cards} />}
              </article>
            );
          })}
        </div>
      </section>

      <section className="browse-section" aria-labelledby="style-browse-title">
        <div className="section-head">
          <h2 id="style-browse-title">Browse by style</h2>
          <Link className="text-link" href="/styles">All styles</Link>
        </div>
        <div className="style-browse-grid">
          {homeStyles.map(({ name, count }) => {
            const cards = photoBuildingsForStyle(name, 2);
            return (
              <article key={name} className="style-browse-card">
                <header>
                  <h3><Link href={explorePath({ style: name })}>{name}</Link></h3>
                  <p>{count.toLocaleString("en-US")} buildings</p>
                </header>
                {cards.length > 0 && <BuildingCardGrid buildings={cards} />}
              </article>
            );
          })}
        </div>
      </section>

      <section className="featured-section" aria-labelledby="featured-title">
        <div className="section-head">
          <h2 id="featured-title">From the catalog</h2>
          <Link className="text-link" href="/explore">See all</Link>
        </div>
        <BuildingCardGrid buildings={featured} />
      </section>

      <section className="borough-section borough-section-secondary" aria-labelledby="borough-title">
        <div className="section-head">
          <h2 id="borough-title">By borough</h2>
          <Link className="text-link" href="/explore?pane=map"><Map size={17} aria-hidden="true" /> Open the map</Link>
        </div>
        <ul className="borough-chips">
          {boroughs.map((borough) => (
            <li key={borough}>
              <Link href={explorePath({ borough })}>
                <span className="borough-name">{borough}</span>
                <span className="borough-count">{boroughCounts.get(borough)?.toLocaleString("en-US") ?? "0"}</span>
                <ChevronRight size={17} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}