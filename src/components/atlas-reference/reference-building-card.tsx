import Image from "next/image";
import Link from "next/link";
import { buildingPath } from "@/lib/presentation";
import type { ReferenceBuildingCard } from "@/lib/atlas-reference";

export function ReferenceBuildingPhotoCard({
  building,
  back,
}: {
  building: ReferenceBuildingCard;
  back?: string;
}) {
  const href = buildingPath(building.id, back);

  return (
    <Link className="ref-photo-card" href={href}>
      <div className="ref-photo-card-frame">
        {building.photoUrl ? (
          <Image
            src={building.photoUrl}
            alt=""
            width={400}
            height={300}
            sizes="(max-width: 760px) 50vw, 240px"
            unoptimized
          />
        ) : (
          <span className="ref-photo-placeholder">No photo yet</span>
        )}
      </div>
      <div className="ref-photo-card-copy">
        <strong>{building.name}</strong>
        <span>
          {building.year ?? "Date not recorded"}
          {building.borough ? ` · ${building.borough}` : ""}
        </span>
      </div>
    </Link>
  );
}