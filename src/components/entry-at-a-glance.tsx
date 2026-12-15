import type { Building } from "@/lib/types";
import { citationsFor } from "@/lib/catalog";
import { displayBuildingName, notYetRecorded, showDate } from "@/lib/presentation";
import { commonNameFor, officialFactsFor } from "@/lib/official-facts";

type GlanceField = { label: string; value: string | null; paths: string[] };

function row(label: string, value: string | null | undefined, ...paths: string[]): GlanceField | null {
  if (!value) return { label, value: null, paths };
  return { label, value, paths };
}

export function gatherGlanceFields(building: Building): GlanceField[] {
  const completion = showDate(building.dates?.completion ?? building.dates?.construction ?? building.dates?.opening);
  const height = building.measurements?.heights?.find((item) =>
    ["architectural", "reported", "roof"].includes(item.type),
  );
  const heightText = height ? `${height.value.toLocaleString("en-US")} ${height.unit}` : null;
  const floors = building.measurements?.floor_counts?.[0];
  const floorText = floors ? String(floors.value) : null;
  const style = building.architecture?.styles?.join(", ")
    ?? officialFactsFor(building.id).find((fact) => fact.field === "style" && typeof fact.value === "string")?.value as string | undefined;
  const architectPerson = (building.people ?? []).find((person) => person.role.includes("architect"));
  const architectRecorded = officialFactsFor(building.id).find((fact) =>
    fact.field === "architect_as_recorded" && typeof fact.value === "string",
  )?.value as string | undefined;
  const architect = architectPerson?.name ?? architectRecorded ?? null;
  const materials = building.architecture?.materials?.join(", ") ?? null;

  const facts = officialFactsFor(building.id);
  const landmark = facts.some((fact) => fact.field === "lpc_designation") ? "Landmark" : null;

  return [
    row("Built", completion, "/dates/completion", "/dates/construction", "/dates/opening")!,
    row("Height", heightText, "/measurements/heights/0")!,
    row("Floors", floorText, "/measurements/floor_counts/0")!,
    row("Style", style ?? null, "/architecture/styles")!,
    row("Architect", architect, "/people/0")!,
    row("Materials", materials, "/architecture/materials")!,
    row("Landmark", landmark, "/official")!,
  ];
}

export function EntryAtAGlance({ building }: { building: Building }) {
  const fields = gatherGlanceFields(building);
  return (
    <section className="at-a-glance at-a-glance-top" aria-labelledby="glance-title">
      <h2 id="glance-title">At a glance</h2>
      <dl>
        {fields.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd data-field={label.toLowerCase()}>{value ?? notYetRecorded}</dd>
          </div>
        ))}
      </dl>
      <p className="at-a-glance-note">
        Sources for these facts are listed under <a href="#sources">Sources</a> at the end of this page.
      </p>
    </section>
  );
}

export function buildingPageTitle(building: Building) {
  const common = commonNameFor(building.id, [building.canonical_name]);
  return displayBuildingName(common ?? building.canonical_name);
}

export function glanceCitationPaths(building: Building) {
  return gatherGlanceFields(building).flatMap((field) => field.paths);
}

export function citationsForGlance(building: Building) {
  return glanceCitationPaths(building).flatMap((path) => citationsFor(building, path));
}