"use client";

import Image from "next/image";
import Link from "next/link";
import { StatusLabel } from "@/components/building-row";
import type { AtlasSelectionDetail, SelectionListRow } from "@/lib/atlas-selection-detail";
import type { AtlasPanelTab } from "@/lib/atlas-selection-url";
import { buildingPath } from "@/lib/presentation";

const TAB_LABELS: Record<AtlasPanelTab, string> = {
  nearby: "Nearby",
  architect: "Same architect",
  style: "Same style",
  era: "Same era",
  sources: "Sources",
};

function PeerRow({
  row,
  back,
  onPick,
}: {
  row: SelectionListRow;
  back: string;
  onPick: (id: string) => void;
}) {
  return (
    <div className="atlas-panel-row">
      <button type="button" className="atlas-panel-pick" onClick={() => onPick(row.id)}>
        <div className="atlas-list-thumb" aria-hidden="true">
          {row.photoUrl ? (
            <Image src={row.photoUrl} alt="" width={120} height={90} unoptimized sizes="72px" />
          ) : (
            <span className="atlas-list-thumb-empty" />
          )}
        </div>
        <PanelRowCopy row={row} />
      </button>
      <Link
        className="atlas-panel-row-link"
        href={buildingPath(row.id, back)}
        prefetch={false}
      >
        Open page
      </Link>
    </div>
  );
}

function PanelRowCopy({ row }: { row: SelectionListRow }) {
  const distance =
    row.meters !== undefined
      ? `${row.meters.toLocaleString("en-US")} m · ~${row.walkMinutes} min walk`
      : null;
  return (
    <div className="atlas-list-copy">
      <p className="atlas-list-name">{row.name}</p>
      {(row.detail || distance) && (
        <p className="atlas-list-detail">
          {[distance, row.detail].filter(Boolean).join(" · ")}
        </p>
      )}
    </div>
  );
}

type Props = {
  detail: AtlasSelectionDetail;
  tab: AtlasPanelTab;
  back: string;
  detailLoading?: boolean;
  onRetry?: () => void;
  onTab: (tab: AtlasPanelTab) => void;
  onClose: () => void;
  onShare: () => void;
  shareMessage: string;
  onPickBuilding: (id: string) => void;
};

export function AtlasSelectionPanel({
  detail,
  tab,
  back,
  detailLoading = false,
  onRetry,
  onTab,
  onClose,
  onShare,
  shareMessage,
  onPickBuilding,
}: Props) {
  const facts = [
    detail.year,
    detail.roofFt ? `Roof ${Math.round(detail.roofFt).toLocaleString("en-US")} ft` : null,
    detail.architectName,
    detail.styleLabel,
    detail.eraLabel,
  ].filter(Boolean);

  const rowsForTab = (): SelectionListRow[] => {
    switch (tab) {
      case "architect":
        return detail.architect;
      case "style":
        return detail.style;
      case "era":
        return detail.era;
      case "sources":
        return [];
      default:
        return detail.nearby;
    }
  };

  const empty = detail.emptyTabs.includes(tab);

  return (
    <div className="atlas-selection-panel">
      <header className="atlas-selection-head">
        <PanelHead detail={detail} facts={facts} back={back} />
        <div className="atlas-selection-actions">
          <button type="button" className="atlas-panel-btn" onClick={onShare}>
            Share
          </button>
          <button type="button" className="atlas-panel-btn" onClick={onClose} aria-label="Close panel">
            Close
          </button>
          <span role="status" className="atlas-list-detail">{shareMessage}</span>
        </div>
      </header>
      <div className="atlas-selection-tabs" role="tablist" aria-label="Building relationships">
        {(Object.keys(TAB_LABELS) as AtlasPanelTab[]).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? "is-active" : undefined}
            onClick={() => onTab(key)}
          >
            {TAB_LABELS[key]}
          </button>
        ))}
      </div>
      <div key={detail.id + tab} className="atlas-selection-body" role="tabpanel">
        {onRetry ? (
          <p className="atlas-panel-empty" role="alert">Details unavailable. <button className="text-link" onClick={onRetry}>Retry</button></p>
        ) : detailLoading ? (
          <p className="atlas-panel-empty" role="status">Loading details…</p>
        ) : tab === "sources" ? (
          empty ? (
            <p className="atlas-panel-empty">No sourced references are attached to this entry yet.</p>
          ) : (
            <ul className="atlas-source-list">
              {detail.sources.map((source) => (
                <li key={source.href}>
                  <a href={source.href} target="_blank" rel="noreferrer">
                    {source.label}
                  </a>
                  {source.owner && <span className="atlas-source-owner">{source.owner}</span>}
                  {source.locators.length > 0 && (
                    <span className="atlas-source-locator">{source.locators.join("; ")}</span>
                  )}
                </li>
              ))}
            </ul>
          )
        ) : empty ? (
          <p className="atlas-panel-empty">Nothing else in the catalog matches this tab yet.</p>
        ) : (
          <div className="atlas-panel-rows">
            {rowsForTab().map((row) => (
              <PeerRow key={row.id} row={row} back={back} onPick={onPickBuilding} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function PanelHead({
  detail,
  facts,
  back,
}: {
  detail: AtlasSelectionDetail;
  facts: (string | null)[];
  back: string;
}) {
  return (
    <div className="atlas-selection-hero">
      <div className="atlas-list-thumb atlas-selection-photo" aria-hidden="true">
        {detail.photoUrl ? (
          <Image src={detail.photoUrl} alt="" width={160} height={120} unoptimized sizes="96px" />
        ) : (
          <span className="atlas-list-thumb-empty" />
        )}
      </div>
      <div>
        <h2 className="atlas-selection-title">{detail.name}</h2>
        <p className="atlas-list-detail">
          {[detail.borough, detail.address].filter(Boolean).join(" · ")}
        </p>
        <StatusLabel status={detail.status} />
        {facts.length > 0 && <p className="atlas-selection-facts">{facts.join(" · ")}</p>}
        <Link className="text-link atlas-selection-page" href={buildingPath(detail.id, back)} prefetch={false}>
          Open building page
        </Link>
      </div>
    </div>
  );
}