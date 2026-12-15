import Link from "next/link";
import { BuildingCard, type BuildingCardData } from "./building-card";
import {
  buildingHasPhoto,
  buildingSummary,
  buildingsByArchitect,
  buildingsWithStyle,
  enrichSummaries,
  nearbyBuildings,
  primaryArchitectFor,
  primaryStyleFor,
} from "@/lib/catalog";
import { buildingPath, displayBuildingName, explorePath } from "@/lib/presentation";
import type { Building } from "@/lib/types";

function formatDistance(meters: number) {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function OnwardSection({
  title,
  moreHref,
  moreLabel,
  buildings,
  distances,
}: {
  title: string;
  moreHref?: string;
  moreLabel?: string;
  buildings: BuildingCardData[];
  distances?: Map<string, number>;
}) {
  if (!buildings.length) return null;
  const withPhotos = buildings.filter((building) => building.photoPath && buildingHasPhoto(building.id));
  const withoutPhotos = buildings.filter((building) => !building.photoPath || !buildingHasPhoto(building.id));
  const sectionId = title.toLowerCase().replace(/[^a-z0-9]+/g, "-");

  return (
    <section className="onward-row" aria-labelledby={sectionId}>
      <div className="section-head">
        <h2 id={sectionId}>{title}</h2>
        {moreHref && moreLabel && <Link className="text-link" href={moreHref}>{moreLabel}</Link>}
      </div>
      {withPhotos.length > 0 && (
        <div className="building-card-grid onward-card-grid">
          {withPhotos.map((building) => (
            <div key={building.id} className="onward-card-wrap">
              <BuildingCard building={building} eager />
              {distances?.has(building.id) && (
                <span className="onward-distance-badge">{formatDistance(distances.get(building.id)!)}</span>
              )}
            </div>
          ))}
        </div>
      )}
      {withoutPhotos.length > 0 && (
        <ul className="onward-text-list">
          {withoutPhotos.map((building) => (
            <li key={building.id}>
              <Link href={buildingPath(building.id)}>
                {displayBuildingName(building.name)}
                {distances?.has(building.id) && (
                  <span className="onward-distance">{formatDistance(distances.get(building.id)!)}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function OnwardRows({ building }: { building: Building }) {
  const near = nearbyBuildings(building, 8);
  const nearCards = enrichSummaries(near.map(({ record }) => buildingSummary(record)));
  const nearDistances = new Map(near.map(({ record, meters }) => [record.id, meters]));

  const style = primaryStyleFor(building);
  const styleCards = style
    ? enrichSummaries(
        buildingsWithStyle(style, 8)
          .filter((item) => item.id !== building.id)
          .map((record) => buildingSummary(record)),
      )
    : [];

  const architect = primaryArchitectFor(building);
  const architectCards = architect
    ? enrichSummaries(
        buildingsByArchitect(architect, 8)
          .filter((item) => item.id !== building.id)
          .map((record) => buildingSummary(record)),
      )
    : [];

  return (
    <div className="onward-rows">
      <OnwardSection
        title="Around the corner"
        buildings={nearCards}
        distances={nearDistances}
        moreHref={building.spatial?.point ? explorePath({ borough: building.borough }) : undefined}
        moreLabel="More nearby"
      />
      {style ? (
        <OnwardSection
          title={`Also ${style}`}
          buildings={styleCards}
          moreHref={explorePath({ style })}
          moreLabel={`All ${style}`}
        />
      ) : null}
      {architect ? (
        <OnwardSection
          title={`More by ${architect}`}
          buildings={architectCards}
          moreHref={explorePath({ architect })}
          moreLabel={`All by ${architect}`}
        />
      ) : null}
    </div>
  );
}