import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import type { BrowseTile } from "@/lib/browse";
import type { ReferenceBuildingCard } from "@/lib/atlas-reference";
import { eraColor, finishedYear } from "@/lib/play-time";
import { buildingPath } from "@/lib/presentation";

const SECTIONS = [
  { href: "/styles", label: "Styles" },
  { href: "/architects", label: "Architects" },
  { href: "/eras", label: "Eras" },
  { href: "/types", label: "Building types" },
  { href: "/buildings", label: "All buildings" },
] as const;

export type BrowseSection = (typeof SECTIONS)[number]["href"];

const buildings = (count: number) => `${count.toLocaleString("en-US")} ${count === 1 ? "building" : "buildings"}`;

export function BrowseTabs({ current }: { current: BrowseSection }) {
  return (
    <nav className="br-tabs" aria-label="Browse by">
      {SECTIONS.map((section) => (
        <Link key={section.href} href={section.href} aria-current={section.href === current ? "page" : undefined}>{section.label}</Link>
      ))}
    </nav>
  );
}

export function BrowsePage({ title, lead, current, children }: {
  title: string; lead?: string; current: BrowseSection; children: ReactNode;
}) {
  return (
    <div className="br-page">
      <div className="br-frame">
        <h1>{title}</h1>
        {lead && <p className="br-lead">{lead}</p>}
        <BrowseTabs current={current} />
        {children}
      </div>
    </div>
  );
}

export function BrowseTiles({ tiles }: { tiles: BrowseTile[] }) {
  return (
    <ul className="br-grid">
      {tiles.map((tile, index) => (
        <li key={tile.href}>
          <Link className="br-tile" href={tile.href}>
            <span className="br-tile-photo">
              {tile.photo && <Image src={tile.photo.path} alt="" width={480} height={360} unoptimized loading={index < 10 ? "eager" : "lazy"} />}
            </span>
            <span className="br-tile-copy">
              <strong>{tile.name}</strong>
              {tile.hint && <span>{tile.hint}</span>}
              <em>{buildings(tile.count)}</em>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function BuildingTile({ building, back }: { building: ReferenceBuildingCard; back: string }) {
  return (
    <Link className="br-tile" href={buildingPath(building.id, back)} prefetch={false}>
      <span className="br-tile-photo">
        {building.photoUrl && <Image src={building.photoUrl} alt="" width={480} height={360} unoptimized />}
        {finishedYear(building.year) !== null && (
          <span className="br-year"><i style={{ background: eraColor(finishedYear(building.year)!) }} aria-hidden="true" />{building.year?.startsWith("c.") ? "c. " : ""}{finishedYear(building.year)}</span>
        )}
      </span>
      <span className="br-tile-copy"><strong>{building.name}</strong><span>{building.borough}</span></span>
    </Link>
  );
}

/** One style, architect or era: a big hello, a way onto the map, then its buildings from oldest to newest. */
export function CollectionPage({ section, sectionLabel, name, hint, range, cards, hero, mapHref, back, children }: {
  section: string;
  sectionLabel: string;
  name: string;
  hint?: string | null;
  range: string | null;
  cards: ReferenceBuildingCard[];
  hero: { path: string; alt: string } | null;
  mapHref: string;
  back: string;
  children?: ReactNode;
}) {
  const withPhoto = cards.filter((card) => card.photoUrl);
  const without = cards.filter((card) => !card.photoUrl);
  return (
    <div className="br-page">
      <header className="br-hero">
        <div className="br-frame">
          <div className="br-hero-copy">
            <Link className="br-back" href={section}>All {sectionLabel}</Link>
            <h1>{name}</h1>
            {hint && <p className="br-lead">{hint}</p>}
            <p className="br-lead">{buildings(cards.length)}{range ? `, ${range.replace("–", " to ")}` : ""}</p>
            <Link className="pl-btn is-red" href={mapHref}>Light {cards.length === 1 ? "it" : "them"} up on the map</Link>
          </div>
          {hero && (
            <figure>
              <Image src={hero.path} alt={hero.alt} width={800} height={600} unoptimized loading="eager" />
              <figcaption>{hero.alt}</figcaption>
            </figure>
          )}
        </div>
      </header>
      <div className="br-frame">
        {withPhoto.length > 0 && (
          <section aria-labelledby="with-photos">
            <h2 id="with-photos">Oldest to newest</h2>
            <ul className="br-grid">
              {withPhoto.map((card) => <li key={card.id}><BuildingTile building={card} back={back} /></li>)}
            </ul>
          </section>
        )}
        {without.length > 0 && (
          <details className="br-more" open={withPhoto.length === 0}>
            <summary>{without.length.toLocaleString("en-US")} more without a photo yet</summary>
            <ul className="br-names">
              {without.map((card) => (
                <li key={card.id}>
                  <Link href={buildingPath(card.id, back)} prefetch={false}>{card.name}{card.year && <small>{card.year}</small>}</Link>
                </li>
              ))}
            </ul>
          </details>
        )}
        {children}
      </div>
    </div>
  );
}

export function SideLinks({ label, links }: { label: string; links: { href: string; name: string }[] }) {
  if (!links.length) return null;
  return (
    <nav className="br-side" aria-label={label}>
      <h2>{label}</h2>
      <ul className="br-names">
        {links.map((link) => <li key={link.href}><Link href={link.href}>{link.name}</Link></li>)}
      </ul>
    </nav>
  );
}
