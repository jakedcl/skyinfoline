import Link from "next/link";
import { BuildingPhotoGallery } from "@/components/building-photo-gallery";
import {
  buildBuildingReference, claimsForPaths, mapHomeHref, sourceNumsFor,
} from "@/lib/building-reference";
import { buildingPath } from "@/lib/presentation";
import { BuildingInfobox } from "./building-infobox";
import { CheckFactBox } from "./check-fact";
import { NumberedSourceList, SourceRefs } from "./source-refs";

type Props = { model: NonNullable<ReturnType<typeof buildBuildingReference>> };

export function BuildingReferenceArticle({ model }: Props) {
  const {
    building, sections, missing, sparse, notes, timeline, numbered, nearby, publicRows,
    primaryStyle, nextNearest, galleryPhotos, mapped, point,
  } = model;

  const mapHref = mapHomeHref(building.id, point);
  const profiled = building.research.stage !== "source_indexed" && building.significance.reason;

  const numsForPaths = (paths: string[]) =>
    sourceNumsFor(numbered, claimsForPaths(building, paths));

  return (
    <div className="ref-layout">
      <nav className="ref-rail" aria-label="Contents">
        <h2>Contents</h2>
        <ol>
          {sections.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`}>{section.label}</a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="ref-main">
        <header className="ref-header">
          <h1>{building.canonical_name}</h1>
          {building.aliases?.length ? (
            <p className="ref-aliases">Also known as {building.aliases.map((alias) => alias.name).join(" · ")}</p>
          ) : null}
        </header>

        {profiled && (
          <section className="ref-section ref-summary" id="summary">
            <h2>Summary</h2>
            <p className="ref-paragraph">{building.significance.reason}</p>
            <SourceRefs nums={numsForPaths(["/significance"])} />
          </section>
        )}

        {sparse && missing.length > 0 && (
          <section className="ref-section ref-gaps" id="gaps">
            <h2>Not yet recorded</h2>
            <p>This catalog entry is still sparse. These fields are not recorded yet:</p>
            <ul>
              {missing.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </section>
        )}

        <section className="ref-section" id="article">
          <h2>Article</h2>
          <p className="ref-paragraph">
            Facts in the infobox are tied to numbered sources. Use the check boxes when a value needs verification.
          </p>
        </section>

        {notes.length > 0 && (
          <section className="ref-section" id="notes">
            <h2>Notes</h2>
            {notes.map((topic) => (
              <div key={topic.id}>
                <h3 className="ref-subhead">{topic.title}</h3>
                {topic.lines.map((line, index) => (
                  <p className="ref-paragraph" key={index}>
                    {line.text}
                    <SourceRefs nums={numsForPaths(line.paths)} />
                  </p>
                ))}
              </div>
            ))}
          </section>
        )}

        {publicRows.length > 0 && (
          <section className="ref-section" id="records">
            <h2>Public records</h2>
            <p className="ref-paragraph">City, National Park Service and Wikidata records. Tax lot facts describe the lot, which can hold more than one building.</p>
            <table className="ref-fact-table">
              <tbody>
                {publicRows.map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td>
                      {row.href ? <a href={row.href}>{row.text}</a> : row.text}
                      {row.note && <span className="source-meta"> · {row.note}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {timeline.length > 0 && (
          <section className="ref-section" id="timeline">
            <h2>Timeline</h2>
            <ol className="ref-timeline">
              {timeline.map((item, index) => (
                <li key={index}>
                  <span>{item.date ?? "Date unverified"}</span>
                  <div>
                    <p className="ref-paragraph">{item.text}</p>
                    <SourceRefs nums={numsForPaths(item.paths)} />
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {galleryPhotos.length > 0 && (
          <section className="ref-section" aria-label="More photographs">
            <h2>More photographs</h2>
            <BuildingPhotoGallery photos={galleryPhotos} />
          </section>
        )}

        <section className="ref-section" id="nearby">
          <h2>Nearby</h2>
          {!mapped ? (
            <p className="ref-paragraph">Not mapped — nearest buildings are listed once this site has map coordinates.</p>
          ) : nearby.length ? (
            <ol className="ref-nearby-list">
              {nearby.map((row) => (
                <li key={row.id}>
                  <Link href={buildingPath(row.id)}>{row.name}</Link>
                  <span className="ref-nearby-meta">
                    {Math.round(row.meters).toLocaleString("en-US")} m · {row.walkMinutes} min walk
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="ref-paragraph">No other mapped buildings within the nearest-eight radius.</p>
          )}
        </section>

        <section className="ref-section" id="sources">
          <h2>Sources</h2>
          {(building.alternatives ?? []).flatMap((item, index) => (
            item.reason_for_preference
              ? [<CheckFactBox key={index} fact={{ note: item.reason_for_preference }} />]
              : []
          ))}
          <NumberedSourceList sources={numbered} />
        </section>

        <nav className="ref-next-nav" aria-label="Continue reading">
          {nextNearest && (
            <Link className="ref-next-card" href={buildingPath(nextNearest.id)}>
              <span>Next nearest</span>
              <strong>{nextNearest.name}</strong>
            </Link>
          )}
          {primaryStyle?.next && (
            <Link className="ref-next-card" href={buildingPath(primaryStyle.next.id)}>
              <span>Next in the {primaryStyle.styleName} sequence</span>
              <strong>{primaryStyle.next.name}</strong>
            </Link>
          )}
          {mapHref ? (
            <Link className="ref-back-map" href={mapHref}>Back to the map</Link>
          ) : (
            <span className="ref-back-map" style={{ color: "var(--muted)" }}>Not mapped — map link unavailable</span>
          )}
        </nav>
      </div>

      <BuildingInfobox model={model} />
    </div>
  );
}