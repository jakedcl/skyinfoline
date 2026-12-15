import Image from "next/image";
import Link from "next/link";
import type { PeerCard } from "@/lib/building-reference";
import { architectIndexPath, eraIndexPath, styleIndexPath } from "@/lib/building-reference";
import { buildingPath } from "@/lib/presentation";

type Props = {
  title: string;
  id: string;
  indexHref: string | null;
  indexLabel: string | null;
  intro?: string;
  cards: PeerCard[];
};

export function PeerCardsSection({ title, id, indexHref, indexLabel, intro, cards }: Props) {
  if (!cards.length) return null;
  return (
    <section className="ref-section" id={id}>
      <h2>{title}</h2>
      {intro && <p className="ref-paragraph">{intro}</p>}
      {indexHref && indexLabel && (
        <p className="ref-paragraph">
          <Link href={indexHref}>{indexLabel}</Link>
        </p>
      )}
      <ul className="ref-peer-cards">
        {cards.map((card) => (
          <li key={card.id}>
            <Link href={buildingPath(card.id)} className="ref-peer-card">
              <span className="ref-peer-thumb">
                {card.photoPath ? (
                  <Image
                    src={card.photoPath}
                    alt={card.photoAlt}
                    width={120}
                    height={90}
                    sizes="5rem"
                    unoptimized
                  />
                ) : (
                  <span className="ref-peer-thumb-empty">No photo</span>
                )}
              </span>
              <span className="ref-peer-text">
                <strong>{card.name}</strong>
                {card.year != null && <span>{card.year}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function peerIndexHref(
  kind: "architect" | "style" | "era",
  key: string,
) {
  if (kind === "architect") return architectIndexPath(key);
  if (kind === "style") return styleIndexPath(key);
  return eraIndexPath(key);
}