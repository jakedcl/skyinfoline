import Image from "next/image";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { buildingHasPhoto } from "@/lib/catalog";
import { buildingPath, displayBuildingName } from "@/lib/presentation";
import { StatusLabel } from "./building-row";

export type BuildingCardData = {
  id: string;
  name: string;
  borough: string;
  address: string | null;
  status: string;
  year: string | null;
  alias: string | null;
  photoPath?: string | null;
};

function CardMedia({
  photo,
  name,
  eager,
}: {
  photo?: string | null;
  name: string;
  eager?: boolean;
}) {
  if (photo) {
    return (
      <Image
        src={photo}
        alt=""
        fill
        sizes={eager ? "240px" : "(max-width: 760px) 50vw, 240px"}
        className="building-card-img"
        loading={eager ? "eager" : "lazy"}
        unoptimized
      />
    );
  }
  return (
    <span className="building-card-placeholder" aria-hidden="true">
      <Building2 size={28} />
      <span className="sr-only">{displayBuildingName(name)}</span>
    </span>
  );
}

export function BuildingCard({
  building,
  back,
  eager,
}: {
  building: BuildingCardData;
  back?: string;
  eager?: boolean;
}) {
  const title = displayBuildingName(building.name);
  const detail = [building.borough, building.address, building.year].filter(Boolean).join(" · ");
  const showPhoto = Boolean(building.photoPath && buildingHasPhoto(building.id));
  return (
    <Link className="building-card" href={buildingPath(building.id, back)} prefetch={false}>
      <div className="building-card-media">
        <CardMedia photo={showPhoto ? building.photoPath : null} name={building.name} eager={eager} />
      </div>
      <div className="building-card-body">
        <h3>{title}</h3>
        <p>{building.alias ? `${building.alias} · ${detail}` : detail}</p>
        <StatusLabel status={building.status} />
      </div>
    </Link>
  );
}

export function BuildingCardGrid({
  buildings,
  back,
  eager,
}: {
  buildings: BuildingCardData[];
  back?: string;
  eager?: boolean;
}) {
  return (
    <div className="building-card-grid">
      {buildings.map((building) => (
        <BuildingCard key={building.id} building={building} back={back} eager={eager} />
      ))}
    </div>
  );
}