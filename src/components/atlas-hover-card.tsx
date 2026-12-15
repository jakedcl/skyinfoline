import Image from "next/image";
import { StatusLabel } from "@/components/building-row";
import type { AtlasListBuilding } from "@/lib/atlas-home-data";

export function AtlasHoverCard({
  building,
  pointer,
}: {
  building: AtlasListBuilding;
  pointer: { x: number; y: number };
}) {
  const detail = [building.year, building.borough].filter(Boolean).join(" · ");
  const left = Math.min(Math.max(pointer.x + 14, 8), typeof window !== "undefined" ? window.innerWidth - 240 : pointer.x);
  const top = Math.min(Math.max(pointer.y - 12, 8), typeof window !== "undefined" ? window.innerHeight - 120 : pointer.y);

  return (
    <div
      className="atlas-hover-card"
      style={{ left, top }}
      role="tooltip"
    >
      <div className="atlas-hover-card-thumb" aria-hidden="true">
        {building.photoUrl ? (
          <Image src={building.photoUrl} alt="" width={80} height={60} unoptimized sizes="80px" />
        ) : (
          <span className="atlas-list-thumb-empty" />
        )}
      </div>
      <div>
        <p className="atlas-hover-card-name">{building.name}</p>
        {detail && <p className="atlas-hover-card-detail">{detail}</p>}
        <StatusLabel status={building.status} />
      </div>
    </div>
  );
}