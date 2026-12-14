import { sourceRegistryWithCounts } from "@/lib/catalog";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { dataSources } from "@/lib/data-sources";

type Freshness = { source: string; source_updated_at: string | null; refreshed_at: string };
// Written at build time from our load history; absent in local builds from the committed files.
function loadFreshness(): Map<string, Freshness> {
  const file = path.join(process.cwd(), ".catalog", "source-freshness.json");
  if (!existsSync(file)) return new Map();
  return new Map((JSON.parse(readFileSync(file, "utf8")) as Freshness[]).map((row) => [row.source, row]));
}
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata("/sources", "Sources", "Where SkyInfoLine’s building facts and photos come from, with links to every source and the terms for reusing it.");

const groups = [
  { id: "landmarks", title: "Landmark records", note: "From the NYC Landmarks Preservation Commission.", match: (o: string) => o.startsWith("NYC LPC") },
  { id: "government", title: "City, state and federal agencies", note: "Government planning, transportation, development and preservation records.", match: (o: string) =>
    /^(NYC|NYCEDC|Office of the Governor|New York State SHPO|National Park Service|NIST|Federal Railroad|US SEC|San Francisco Planning|Port Authority)/.test(o) },
  { id: "skyscraper", title: "Skyscraper Museum and CTBUH", note: "Tall-building indexes and profiles. We cite and link them and do not copy their text or images.", match: (o: string) => /Skyscraper|CTBUH/.test(o) },
  { id: "wikipedia", title: "Wikipedia", note: "Articles are shared under a Creative Commons licence. We cite individual facts and do not copy prose.", match: (o: string) => o.startsWith("Wikipedia") },
  { id: "archives", title: "Libraries, archives, museums and preservation groups", note: "", match: (o: string) =>
    /(Library of Congress|Historic American Buildings|Museum|Archive|Historic House Trust|Historic Districts Council|Historical Society|History Center|Docomomo|CUNY|Community College|Conservancy|Real Estate Record|CultureNow|Urban Archive)/.test(o) },
  { id: "firms", title: "Architects, engineers, developers and owners", note: "Project pages published by the firms and companies behind the buildings. Their images and renderings stay theirs.", match: (o: string) =>
    /(Architects|Architecture|Skidmore|WSP|Kohn Pedersen|Thornton|RXR|Yankees|Extell|Foster|FXCollaborative|Gilbane|Handel|Herzog|Heintges|JDS|JPMorgan|Marvel|Empire State Realty|Pei Cobb|Viñoly|schlaich|Schindler|Studio Gang|SLCE|TWA Hotel|Vornado|American Express|American Industries|Flatiron NoMad)/.test(o) },
];
const otherGroup = { id: "news", title: "News and other sources", note: "", match: () => true };

export default function SourcesPage() {
  const freshness = loadFreshness();
  const registry = sourceRegistryWithCounts();
  const all = [...groups, otherGroup];
  const sections = all.map((group) => ({ ...group, sources: [] as typeof registry }));
  for (const source of registry) {
    const section = sections.find((group) => group.match(source.owner))!;
    section.sources.push(source);
  }
  const collator = new Intl.Collator("en-US", { numeric: true });
  for (const section of sections) section.sources.sort((a, b) => b.buildings - a.buildings || collator.compare(a.title, b.title));
  const filled = sections.filter((section) => section.sources.length > 0);

  return (
    <article className="frame message-page policy-page sources-page">
      <h1>Sources</h1>
      <p>Every fact on a building page comes from a named source, and each one links to it. Photos carry their own credit. This page lists where it all comes from.</p>
      <p>SkyInfoLine is a non-commercial site, and we only use sources on their reuse terms. We give credit, and we link and paraphrase instead of copying. We do not copy text or images wholesale from the Skyscraper Museum, CTBUH or the AIA Guide to New York City. We cite them and link to them.</p>
      <nav className="source-index" aria-label="On this page">
        <ul>
          <li><a href="#sources-registry">Sources cited on building pages</a></li>
          <li><a href="#sources-datasets">City and public datasets we load</a></li>
          <li><a href="#sources-photos">Photo credits</a></li>
        </ul>
      </nav>

      <section aria-labelledby="sources-registry">
        <h2 id="sources-registry">Sources cited on building pages</h2>
        <p>{registry.length} sources in {filled.length} groups. Under each one you can see who owns it, the terms we follow, and how many buildings in the catalog cite it.</p>
        <nav className="source-index" aria-label="Source groups">
          <ul>
            {filled.map((group) => <li key={group.id}><a href={`#group-${group.id}`}>{group.title}{" "}<span>({group.sources.length})</span></a></li>)}
          </ul>
        </nav>
        {filled.map((group) => (
          <section className="source-group" key={group.id} aria-labelledby={`group-${group.id}`}>
            <h3 id={`group-${group.id}`}>{group.title}{" "}<span>({group.sources.length})</span></h3>
            {group.note && <p className="source-note">{group.note}</p>}
            <ul className="source-list">
              {group.sources.map((source) => (
                <li key={source.source_id}>
                  <a href={source.url}>{source.title}</a>
                  <span className="source-meta">{source.owner}{source.buildings > 0 && <> · Cited on {source.buildings.toLocaleString("en-US")} {source.buildings === 1 ? "building" : "buildings"}</>}</span>
                  {source.reuse && <span className="source-meta">Terms: {source.reuse}</span>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </section>

      <section aria-labelledby="sources-datasets">
        <h2 id="sources-datasets">City and public datasets we load</h2>
        <p>These large public datasets give the catalog its outlines, landmark status and basic facts. We refresh them monthly. Each dataset’s own publisher sets how often its data changes, shown below where the dataset page says. We keep no owner names, sales or mortgage records.</p>
        <ul className="source-list dataset-list">
          {dataSources.map((dataset) => {
            const fresh = freshness.get(dataset.key);
            return (
            <li key={dataset.name}>
              <a href={dataset.href}>{dataset.name}</a>
              <span className="source-meta">{dataset.owner}</span>
              <span>{dataset.use}</span>
              <span className="source-meta">Terms: {dataset.terms}{dataset.coverage && <> {dataset.coverage}</>}{dataset.publisherUpdates && <> Publisher updates: {dataset.publisherUpdates.toLowerCase()}.</>} Refreshed monthly by us.</span>
              {fresh && <span className="source-meta">Last refreshed {day(fresh.refreshed_at)}{fresh.source_updated_at && <>; the publisher’s data was last changed {day(fresh.source_updated_at)}</>}. <a href={dataset.href}>Check the source</a>.</span>}
            </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="sources-photos">
        <h2 id="sources-photos">Photo credits</h2>
        <p>Photos come from licensed sources only. Historic tax photos are credited to the NYC Municipal Archives. Photos from Wikimedia Commons are credited to their photographers. Each photo shows its own credit, date and licence beside it, with a link to the original.</p>
      </section>
    </article>
  );
}
