import Image from "next/image";
import Link from "next/link";
import { StatusLabel } from "@/components/building-row";
import { buildingPath } from "@/lib/presentation";
import type { AtlasListBuilding } from "@/lib/atlas-home-data";

type Props = {
  building: AtlasListBuilding;
  back?: string;
  selected?: boolean;
  onSelect?: (id: string) => void;
  /** Defer R2 thumbnail requests until the map has painted. */
  showThumbnail?: boolean;
};

export function AtlasHomeListRow({ building, back, selected, onSelect, showThumbnail = true }: Props) {
  const detail = [building.borough, building.address].filter(Boolean).join(" · ");

  if (onSelect) {
    return (
      <h3 className="atlas-list-row-heading">
        <button
          type="button"
          className={`atlas-list-row${selected ? " is-selected" : ""}`}
          aria-pressed={selected}
          onClick={() => onSelect(building.id)}
        >
          <div className="atlas-list-thumb" aria-hidden="true">
            {showThumbnail && building.photoUrl ? (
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
          <ListRowCopy building={building} detail={detail} />
        </button>
        <Link className="atlas-list-open-page" href={buildingPath(building.id, back)} prefetch={false}>
          Open page
        </Link>
      </h3>
    );
  }

  return (
    <Link className="atlas-list-row" href={buildingPath(building.id, back)} prefetch={false}>
      <div className="atlas-list-thumb" aria-hidden="true">
        {showThumbnail && building.photoUrl ? (
          <Image src={building.photoUrl} alt="" width={120} height={90} unoptimized sizes="72px" />
        ) : (
          <span className="atlas-list-thumb-empty" />
        )}
      </div>
      <ListRowCopy building={building} detail={detail} />
    </Link>
  );
}

function ListRowCopy({ building, detail }: { building: AtlasListBuilding; detail: string }) {
  return (
    <div className="atlas-list-copy">
      <p className="atlas-list-name">{building.name}</p>
      {detail && <p className="atlas-list-detail">{detail}</p>}
      <StatusLabel status={building.status} />
    </div>
  );
}