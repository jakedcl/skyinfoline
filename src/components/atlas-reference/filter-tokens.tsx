import Link from "next/link";
import type { BuildingsIndexFilters } from "@/lib/buildings-index-url";
import { buildingsIndexPath } from "@/lib/buildings-index-url";
import { architectIndex, styleIndex } from "@/lib/atlas-reference";
import { designationNames } from "@/lib/catalog";
import { eraNames, statusGroupNames } from "@/lib/presentation";

type Token = { key: keyof BuildingsIndexFilters; label: string };

export function BuildingsFilterTokens({
  filters,
  sort,
  order,
}: {
  filters: BuildingsIndexFilters;
  sort: string;
  order: string;
}) {
  const tokens: Token[] = [];
  if (filters.q) tokens.push({ key: "q", label: `Search: ${filters.q}` });
  if (filters.type) tokens.push({ key: "type", label: filters.type });
  if (filters.district) tokens.push({ key: "district", label: filters.district });
  if (filters.borough) tokens.push({ key: "borough", label: filters.borough });
  if (filters.status) tokens.push({ key: "status", label: statusGroupNames[filters.status as keyof typeof statusGroupNames] });
  if (filters.era) tokens.push({ key: "era", label: eraNames[filters.era] ?? filters.era });
  if (filters.designation) tokens.push({ key: "designation", label: designationNames[filters.designation] });
  if (filters.photo === "yes") tokens.push({ key: "photo", label: "Has photo" });
  if (filters.photo === "no") tokens.push({ key: "photo", label: "No photo" });
  if (filters.style) {
    const style = styleIndex().find((item) => item.slug === filters.style);
    tokens.push({ key: "style", label: style?.name ?? filters.style });
  }
  if (filters.architect) {
    const architect = architectIndex().find((item) => item.slug === filters.architect);
    tokens.push({ key: "architect", label: architect?.name ?? filters.architect });
  }

  if (!tokens.length) return null;

  return (
    <ul className="ref-filter-tokens" aria-label="Active filters">
      {tokens.map((token) => {
        const next = { ...filters, [token.key]: "" };
        return (
          <li key={token.key}>
            <Link href={buildingsIndexPath({ ...next, sort, order })} aria-label={`Remove filter ${token.label}`}>
              {token.label} <span aria-hidden="true">×</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
