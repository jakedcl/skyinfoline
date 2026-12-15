import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, MapPin } from "lucide-react";
import { notFound } from "next/navigation";
import { BuildingPhotoGallery } from "@/components/building-photo-gallery";
import { BuildingPhotoFigure } from "@/components/building-photos";
import { StatusLabel } from "@/components/building-row";
import { EntryAtAGlance, buildingPageTitle } from "@/components/entry-at-a-glance";
import { OnwardRows } from "@/components/onward-rows";
import { MapPanel } from "@/components/map-panel";
import {
  citationsFor, getBuilding, getBuildingPhotos, getLocation, getOutlines, getStatusEvents, markersFor,
  publicBuildings, relatedBuildings, sourceLink, uniqueReferences,
} from "@/lib/catalog";
import { buildingPath, displayAddress, displayBuildingName, humanize, isHistorical, notYetRecorded, showDate } from "@/lib/presentation";
import { commonNameFor, officialFactsFor, publicRecordRows } from "@/lib/official-facts";
import { pageMetadata } from "@/lib/site-metadata";
import { buildingStructuredData } from "@/lib/structured-data";
import type { Building, Evidence } from "@/lib/types";

type PageProps = {
  params: Promise<{ id: string }>;
};

export const dynamicParams = false;

export function generateStaticParams() {
  return publicBuildings.map(({ id }) => ({ id }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const building = getBuilding(id);
  if (!building) return { title: "Building not found" };

  const summary = building.research.stage !== "source_indexed" && building.significance.reason
    ? building.significance.reason
    : "Explore available architectural details, dates, and sources in the SkyInfoLine catalog.";
  const description = `${displayBuildingName(building.canonical_name)}, ${building.borough}. ${summary}`;

  const [photo] = getBuildingPhotos(id);
  return pageMetadata(buildingPath(id), buildingPageTitle(building), description, photo && {
    url: photo.path, width: photo.width, height: photo.height, alt: photo.alt,
  });
}

function CitationLinks({ claims }: { claims: Evidence[] }) {
  const links = uniqueReferences(claims);
  if (!links.length) return null;
  const shared = (owner?: string) => links.filter((link) => link.owner === owner).length > 1;
  return (
    <span className="citation-links">
      {links.map((link) => (
        <a key={link.href} href={link.href} title={link.label}>
          {!link.owner || shared(link.owner) ? link.label : link.owner}
        </a>
      ))}
    </span>
  );
}

function EntryFacts({ building }: { building: Building }) {
  const dateLabels: Record<string, string> = {
    construction: "Construction", start: "Started", completion: "Completed", opening: "Opened",
    demolition: "Demolished", destruction: "Destroyed", proposal: "Proposed",
  };
  const heightLabels: Record<string, string> = {
    reported: "Reported height", architectural: "Architectural height", roof: "Mapped roof height",
    tip: "Tip height", occupied: "Highest occupied floor", lantern_top: "Height to lantern top",
  };
  const facts = [
    ...Object.entries(dateLabels).flatMap(([name, label]) => {
      const text = showDate(building.dates?.[name]);
      return text ? [{ label, text }] : [];
    }),
    ...[
      ["Building type", building.architecture?.building_type],
      ["Style", building.architecture?.styles?.join(", ")],
      ["Materials", building.architecture?.materials?.join(", ")],
      ["Structural systems", building.architecture?.structural_systems?.join(", ")],
      ["Original use", building.use?.original?.join(", ")],
      ["Current use", building.use?.current?.join(", ")],
    ].flatMap(([label, text]) => (text ? [{ label: label as string, text: text as string }] : [])),
    ...(building.people ?? []).flatMap((person) =>
      person.name ? [{
        label: person.role === "architect_or_builder_as_recorded" ? "Architect or builder (as recorded)" : humanize(person.role),
        text: person.name,
      }] : [],
    ),
    ...(building.measurements?.heights ?? []).flatMap((height) => {
      if (!heightLabels[height.type]) return [];
      const label = heightLabels[height.type] + (height.condition === "proposed" ? " (proposed)" : "");
      return [{ label, text: `${height.value.toLocaleString("en-US")} ${height.unit}` }];
    }),
    ...(building.measurements?.floor_counts ?? []).flatMap((count) => [
      {
        label: count.type === "agency_reported" ? "Agency-reported floors" : "Floor count",
        text: `${count.value}${count.condition === "proposed" ? " proposed" : ""}`,
      },
    ]),
  ];

  if (!facts.length) return null;
  return (
    <section className="entry-section" aria-labelledby="facts-title">
      <h2 id="facts-title">More building facts</h2>
      <dl className="fact-list">
        {facts.map(({ label, text }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function PublicRecords({ building }: { building: Building }) {
  const rows = publicRecordRows(officialFactsFor(building.id), { hasOwnFloors: Boolean(building.measurements?.floor_counts?.length) });
  if (!rows.length) return null;
  return (
    <section className="entry-section" aria-labelledby="records-title">
      <h2 id="records-title">From public records</h2>
      <p className="source-meta">City, National Park Service and Wikidata records. Tax lot facts describe the lot, which can hold more than one building.</p>
      <dl className="fact-list">
        {rows.map(({ label, text, href, note }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{href ? <a href={href}>{text}</a> : text}{note && <span className="source-meta"> · {note}</span>}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function EntryNotes({ building }: { building: Building }) {
  const topics = [
    { title: "History", field: "/cultural_history", lines: building.cultural_history },
    { title: "What to look for", field: "/visual_identifiers", lines: building.visual_identifiers },
    { title: "Design details", field: "/architecture/design_features", lines: building.architecture?.design_features },
    { title: "Engineering", field: "/architecture/engineering_features", lines: building.architecture?.engineering_features },
    { title: "Notable details", field: "/fun_facts", lines: building.fun_facts },
    { title: "Records and firsts", field: "/records_and_firsts", lines: building.records_and_firsts },
  ];
  return topics.map(({ title, field, lines }) => lines?.length ? (
    <section className="entry-section" key={field}>
      <h2>{title}</h2>
      {lines.map((text, index) => (
        <div className="entry-note" key={index}>
          <p>{text}</p>
          <CitationLinks claims={citationsFor(building, `${field}/${index}`)} />
        </div>
      ))}
    </section>
  ) : null);
}

function EntryTimeline({ building }: { building: Building }) {
  const timeline = (building.chronology ?? []).map((event, index) => ({
    date: event.date, text: event.description, key: `chronology-${index}`, claims: citationsFor(building, `/chronology/${index}`),
  }));
  const noteKey = (date: string | null | undefined, text: string) => `${date}|${text}`;
  const listed = new Set(timeline.map((item) => noteKey(item.date?.start, item.text)));
  const related = getStatusEvents(building.id).flatMap((event, index) => {
    const text = !event.basis || event.basis.startsWith("The cited ") ? humanize(event.event) : event.basis;
    if (listed.has(noteKey(event.date?.start, text)) ||
        timeline.some((item) => item.date?.start && item.date.start === event.date?.start)) return [];
    return [{ date: event.date, text, key: `status-${index}`, claims: event.evidence }];
  });
  const items = [...timeline, ...related].sort((a, b) => (a.date?.start ?? "9999").localeCompare(b.date?.start ?? "9999"));

  if (!items.length) return null;
  return (
    <section className="entry-section">
      <h2>Timeline</h2>
      <ol className="timeline">
        {items.map(({ date, text, claims, key }) => (
          <li key={key}>
            <span className="timeline-date">{showDate(date) ?? notYetRecorded}</span>
            <div><p>{text}</p><CitationLinks claims={claims} /></div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function EntrySources({ building, locationEvidence }: { building: Building; locationEvidence: Evidence[] }) {
  const statusClaims = getStatusEvents(building.id).flatMap(({ evidence }) => evidence);
  const links = uniqueReferences([...building.evidence, ...statusClaims, ...locationEvidence]);
  const alternatives = (building.alternatives ?? []).filter((item) => item.reason_for_preference);
  return (
    <section className="entry-section source-section" id="sources">
      <h2>Sources</h2>
      {alternatives.length > 0 && (
        <details className="source-notes">
          <summary>Conflicting source values</summary>
          {alternatives.map((item, index) => {
            const link = sourceLink(item.source_id);
            return (
              <div key={index}>
                <p>{item.reason_for_preference}</p>
                {link && <a href={link.href}>{link.label}</a>}
              </div>
            );
          })}
        </details>
      )}
      <ul className="source-list">
        {links.map((item) => (
          <li key={item.href}>
            <a href={item.href}>{item.label} <ExternalLink size={13} aria-hidden="true" /></a>
            {item.owner && <div>{item.owner}</div>}
            {item.locators.length > 0 && <details><summary>Source references</summary><p>{item.locators.join(" · ")}</p></details>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function heightChip(building: Building) {
  const height = building.measurements?.heights?.find((item) =>
    ["architectural", "reported", "roof"].includes(item.type),
  );
  if (!height) return null;
  return `${height.value.toLocaleString("en-US")} ${height.unit}`;
}

function landmarkChip(building: Building) {
  const facts = officialFactsFor(building.id);
  if (facts.some((fact) => fact.field === "lpc_designation")) return "Landmark";
  if (facts.some((fact) => fact.field === "nrhp_listing")) return "National Register";
  return null;
}

export default async function BuildingPage({ params }: PageProps) {
  const { id } = await params;
  const building = getBuilding(id);
  if (!building) notFound();

  const address = building.addresses?.[0]?.text;
  const status = building.status?.value ?? "unknown";
  const statusDate = showDate(building.status?.as_of);
  const { point, isArchived, evidence: locationEvidence } = getLocation(building);
  const historical = isHistorical(status);
  const relations = relatedBuildings(building);
  const [leadPhoto, ...galleryPhotos] = getBuildingPhotos(id);
  const summary = building.research.stage !== "source_indexed" && building.significance.reason;
  const title = buildingPageTitle(building);
  const height = heightChip(building);
  const landmark = landmarkChip(building);

  return (
    <article className="frame entry-page entry-page-warm">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: buildingStructuredData(building, point, leadPhoto) }} />

      <nav className="entry-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/explore?borough=${encodeURIComponent(building.borough)}`}>{building.borough}</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{title}</span>
      </nav>

      <header className="entry-header-warm">
        <h1>{title}</h1>
        {summary && <p className="entry-summary">{summary}</p>}
        {(() => {
          const known = (building.aliases ?? []).map((alias) => alias.name);
          const common = commonNameFor(building.id, [building.canonical_name, ...known]);
          const all = common ? [common, ...known] : known;
          return all.length ? <p className="entry-aliases">Also known as {all.join(" · ")}</p> : null;
        })()}
        <div className="entry-chip-row">
          <StatusLabel status={status} />
          {landmark && <span className="entry-chip entry-chip-landmark">{landmark}</span>}
          {height && <span className="entry-chip">{height}</span>}
          {statusDate && <span className="entry-chip entry-chip-muted">As of {statusDate}</span>}
          {address && (
            <span className="entry-chip entry-chip-muted entry-address">
              <MapPin size={15} aria-hidden="true" />{displayAddress(address)}
            </span>
          )}
        </div>
      </header>

      <div className={`entry-top${leadPhoto ? "" : " entry-top-map"}`}>
        <div className="entry-top-media">
          {leadPhoto ? (
            <BuildingPhotoFigure photo={leadPhoto} eager variant="lead" />
          ) : point ? (
            <section className="entry-map-hero" aria-label="Location map">
              <MapPanel detail markers={markersFor([building])} outlines={getOutlines(building.id)} />
              <p className="map-caption">
                {isArchived ? "Archived city footprint on a present-day basemap." :
                  historical ? "Historical site on a present-day basemap." :
                  "No photograph yet — map shows the building location."}
              </p>
            </section>
          ) : null}
        </div>
        <EntryAtAGlance building={building} />
      </div>

      {galleryPhotos.length > 0 && (
        <div className="entry-gallery-below">
          <BuildingPhotoGallery photos={galleryPhotos} />
        </div>
      )}

      <div className="entry-body-warm">
        {summary && (
          <section className="entry-section entry-deck-block">
            <h2>Why it matters</h2>
            <p>{summary}</p>
            <CitationLinks claims={citationsFor(building, "/significance")} />
          </section>
        )}
        <EntryFacts building={building} />
        <EntryNotes building={building} />
        <PublicRecords building={building} />
        <EntryTimeline building={building} />
        {(point || !!building.viewing?.length) && (
          <section className="entry-section location-section-warm">
            <h2>{historical ? "Historical location" : "Location"}</h2>
            {point && leadPhoto && (
              <>
                <MapPanel detail markers={markersFor([building])} outlines={getOutlines(building.id)} />
                <p className="map-caption">{isArchived ? "Archived city footprint shown against a present-day basemap." :
                  historical ? "Historical site shown against a present-day basemap." :
                  point.method === "point_on_oti_footprint" ? "Location matched to a city building footprint." : "Location is approximate."}</p>
              </>
            )}
            {building.viewing?.map((text, index) => (
              <div className="entry-note" key={index}>
                <p>{text}</p><CitationLinks claims={citationsFor(building, `/viewing/${index}`)} />
              </div>
            ))}
          </section>
        )}
        {relations.length > 0 && (
          <section className="entry-section">
            <h2>Related buildings and sites</h2>
            <ul className="related-list">
              {relations.map(({ relation, target, index, link }) => (
                <li key={index}>
                  <span className="label">{humanize(relation.type)}</span>
                  {link ? (
                    <Link href={buildingPath(target.id)}>{displayBuildingName(target.canonical_name)}</Link>
                  ) : (
                    <strong>{displayBuildingName(target.canonical_name)}</strong>
                  )}
                  {relation.description && <p>{relation.description}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
        <EntrySources building={building} locationEvidence={locationEvidence} />
        <OnwardRows building={building} />
      </div>
    </article>
  );
}