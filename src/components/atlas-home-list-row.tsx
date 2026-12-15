import Image from "next/image";
import Link from "next/link";
import { StatusLabel } from "@/components/building-row";
import { buildingPath } from "@/lib/presentation";
import type { AtlasListBuilding } from "@/lib/atlas-home-data";

export function AtlasHomeListRow({ building, back }: { building: AtlasListBuilding; back?: string }) {
  const detail = [building.borough, building.address].filter(Boolean).join(" · ");
  return (
    <Link className="atlas-list-row" href={buildingPath(building.id, back)} prefetch={false}>
      <div className="atlas-list-thumb" aria-hidden="true">
        {building.photoUrl ? (
          <Image
            src={building.photoUrl}
            alt=""
            width={120}
            height={90}
            unoptimized
            sizes="72px"
          />
        ) : (
          <span className="atlas-list-thumb-empty" />
        )}
      </div>
      <div className="atlas-list-copy">
        <p className="atlas-list-name">{building.name}</p>
        {detail && <p className="atlas-list-detail">{detail}</p>}
        <StatusLabel status={building.status} />
      </div>
    </Link>
  );
}