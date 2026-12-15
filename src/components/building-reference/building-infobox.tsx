import Image from "next/image";
import { showDate } from "@/lib/presentation";
import type { BuildingReference } from "@/lib/building-reference";
import {
  architectIndexPath, eraIndexPath, mapHomeHref, styleIndexPath,
} from "@/lib/building-reference";
import { getOutlines, markersFor } from "@/lib/catalog";
import { BuildingMiniMap } from "./building-mini-map";
import { CheckFactBox } from "./check-fact";
import { SourceRefs } from "./source-refs";

type Props = { model: BuildingReference };

export function BuildingInfobox({ model }: Props) {
  const { building, leadPhoto, mapped, point, infobox, architectKey, architectPeers, primaryStyle, era, eraPeers } = model;
  const mapHref = mapHomeHref(building.id, point);
  const markers = markersFor([building]);
  const outlines = getOutlines(building.id);

  return (
    <aside className="ref-infobox" aria-label="Building facts">
      <div className="ref-infobox-photo">
        {leadPhoto ? (
          <Image
            src={leadPhoto.path}
            alt={leadPhoto.alt}
            width={leadPhoto.width}
            height={leadPhoto.height}
            sizes="(max-width: 980px) 100vw, 18.5rem"
            unoptimized
          />
        ) : (
          <div className="ref-photo-placeholder">No licensed photo yet</div>
        )}
      </div>
      {leadPhoto && (
        <p className="ref-infobox-credit">
          {[leadPhoto.creator, leadPhoto.credit].filter(Boolean).join(" · ")}
          {leadPhoto.credit && " · "}
          <a href={leadPhoto.url}>Image source</a>
          {showDate(leadPhoto.depicted_date) && ` · ${showDate(leadPhoto.depicted_date)}`}
        </p>
      )}

      <table className="ref-fact-table">
        <tbody>
          {infobox.map((field) => (
            <tr key={field.id}>
              <th scope="row">{field.label}</th>
              <td className={field.muted ? "muted" : undefined}>
                {field.value}
                <SourceRefs nums={field.sourceNums} />
                {field.checkFact && <CheckFactBox fact={field.checkFact} />}
              </td>
            </tr>
          ))}
          {architectKey && model.architectName && (
            <tr className="ref-peer-row">
              <th scope="row">Same architect</th>
              <td>
                <a href={architectIndexPath(architectKey)}>
                  {model.architectName}
                </a>
                {" "}({architectPeers.toLocaleString("en-US")} buildings)
              </td>
            </tr>
          )}
          {primaryStyle && (
            <tr className="ref-peer-row">
              <th scope="row">Same style</th>
              <td>
                <a href={styleIndexPath(primaryStyle.styleKey)}>
                  {primaryStyle.styleName}
                </a>
              </td>
            </tr>
          )}
          {era && model.eraLabel && (
            <tr className="ref-peer-row">
              <th scope="row">Same era</th>
              <td>
                <a href={eraIndexPath(era)}>
                  {model.eraLabel}
                </a>
                {" "}({eraPeers.toLocaleString("en-US")} buildings)
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {mapped && mapHref && (
        <BuildingMiniMap
          markers={markers}
          outlines={outlines}
          buildingId={building.id}
          mapHref={mapHref}
        />
      )}
    </aside>
  );
}