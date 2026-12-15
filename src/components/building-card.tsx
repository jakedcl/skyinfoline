import Image from "next/image";
import Link from "next/link";
import { Building2 } from "lucide-react";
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

function CardMedia({ photo, name }: { photo?: string | null; name: string }) {
  if (photo) {
    return (
      <Image
        src={photo}
        alt=""
        width={480}
        height={360}
        sizes="(max-width: 760px) 50vw, 240px"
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

export function BuildingCard({ building, back }: { building: BuildingCardData; back?: string }) {
  const title = displayBuildingName(building.name);
  const detail = [building.borough, building.address, building.year].filter(Boolean).join(" · ");
  return (
    <Link className="building-card" href={buildingPath(building.id, back)} prefetch={false}>
      <div className="building-card-media">
        <CardMedia photo={building.photoPath} name={building.name} />
      </div>
      <div className="building-card-body">
        <h3>{title}</h3>
        <p>{building.alias ? `${building.alias} · ${detail}` : detail}</p>
        <StatusLabel status={building.status} />
      </div>
    </Link>
  );
}

export function BuildingCardGrid({ buildings, back }: { buildings: BuildingCardData[]; back?: string }) {
  return (
    <div className="building-card-grid">
      {buildings.map((building) => <BuildingCard key={building.id} building={building} back={back} />)}
    </div>
  );
}