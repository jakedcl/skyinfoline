"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { AtlasSearchPublicPayload } from "@/lib/atlas";
import { EMPTY_ATLAS_FILTERS } from "@/lib/atlas-filters";
import { atlasHomePath } from "@/lib/atlas-selection-url";
import { searchAtlasIndex, type AtlasSearchHit } from "@/lib/atlas-search";
import { buildingPath, explorePath } from "@/lib/presentation";

type Props = {
  open: boolean;
  onClose: () => void;
};

let indexCache: AtlasSearchPublicPayload | null = null;
let indexPromise: Promise<AtlasSearchPublicPayload> | null = null;

function loadSearchIndex() {
  if (indexCache) return Promise.resolve(indexCache);
  if (!indexPromise) {
    indexPromise = fetch("/data/search.json")
      .then((response) => {
        if (!response.ok) throw new Error("search index");
        return response.json() as Promise<AtlasSearchPublicPayload>;
      })
      .then((json) => {
        indexCache = json;
        return json;
      });
  }
  return indexPromise;
}

function hitKey(hit: AtlasSearchHit) {
  if (hit.group === "buildings") return `b:${hit.id}`;
  return `${hit.group[0]}:${hit.key}`;
}

export function SearchPalette({ open, onClose }: Props) {
  const titleId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState<AtlasSearchPublicPayload | null>(indexCache);
  const [failed, setFailed] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [narrow, setNarrow] = useState(false);

  const results = useMemo(() => index
    ? searchAtlasIndex(index, query)
    : { buildings: { total: 0, items: [] }, architects: { total: 0, items: [] }, styles: { total: 0, items: [] } }, [index, query]);
  const trimmedQuery = query.trim();
  const flat: AtlasSearchHit[] = [
    ...results.architects.items,
    ...results.buildings.items,
    ...results.styles.items,
  ];

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset palette when opened
    setQuery("");
    setHighlight(0);
    setNarrow(window.matchMedia("(max-width: 48rem)").matches);
    setFailed(false);
    void loadSearchIndex().then(setIndex).catch(() => { indexPromise = null; setFailed(true); });
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
  // eslint-disable-next-line react-hooks/set-state-in-effect -- reset highlight when result set changes
    setHighlight(0);
  }, [query, flat.length]);

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [highlight, query, index]);

  const navigateTo = useCallback((hit: AtlasSearchHit) => {
    onClose();
    if (hit.group === "buildings") {
      window.location.assign(buildingPath(hit.id, window.location.pathname + window.location.search));
      return;
    }
    if (hit.group === "architects") {
      if (hit.key.startsWith("raw:") && hit.buildingIds[0]) {
        window.location.assign(atlasHomePath({ sel: hit.buildingIds[0] }));
        return;
      }
      window.location.assign(atlasHomePath({
        filters: { ...EMPTY_ATLAS_FILTERS, arch: hit.key },
      }));
      return;
    }
    window.location.assign(atlasHomePath({
      filters: { ...EMPTY_ATLAS_FILTERS, style: hit.key },
    }));
  }, [onClose]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlight((value) => Math.max(0, Math.min(flat.length - 1, value + 1)));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight((value) => Math.max(0, value - 1));
      return;
    }
    if (event.key === "Enter" && flat[highlight]) {
      event.preventDefault();
      navigateTo(flat[highlight]);
    }
  };

  if (!open) return null;

  const shellClass = ["atlas-search-shell", narrow ? "is-phone" : ""].filter(Boolean).join(" ");
  const buildingsSeeAll = trimmedQuery
    ? explorePath({ q: trimmedQuery, match: "words" })
    : "/explore";

  return (
    <div className={shellClass} role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div
        className="atlas-search-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId} className="sr-only">Search the catalog</h2>
        <label className="atlas-search-input-row">
          <Search size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            placeholder="Search buildings, architects, styles"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {narrow ? (
            <button type="button" className="atlas-search-cancel" onClick={onClose}>Cancel</button>
          ) : (
            <kbd className="atlas-search-kbd" aria-hidden="true">Esc</kbd>
          )}
        </label>

        <div ref={listRef} className="atlas-search-results" role="listbox" aria-label="Search results">
          {!trimmedQuery && (
            <p className="atlas-search-hint">Type to search by word beginnings — for example, <strong>post</strong> matches Post Office and Postmodern, not Apostle.</p>
          )}
          {!index && <p className="atlas-search-hint" role="status">{failed ? "Search unavailable. Reopen to retry." : "Loading catalog…" }</p>}
          {index && trimmedQuery && flat.length === 0 && (
            <p className="atlas-search-empty" role="status">No matches.</p>
          )}

          {results.architects.total > 0 && (
            <section aria-label="Architects">
              <h3>Architects · {results.architects.total}</h3>
              <ul>
                {results.architects.items.map((hit) => {
                  const active = flat[highlight] && hitKey(flat[highlight]) === hitKey(hit);
                  return (
                    <li key={hit.key}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={active ? "is-active" : undefined}
                        onClick={() => navigateTo(hit)}
                      >
                        <span>{hit.name}</span>
                        <span className="atlas-search-meta">{hit.buildingCount}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {results.buildings.total > 0 && (
            <section aria-label="Buildings">
              <h3>Buildings · {results.buildings.total}</h3>
              <ul>
                {results.buildings.items.map((hit) => {
                  const active = flat[highlight] && hitKey(flat[highlight]) === hitKey(hit);
                  return (
                    <li key={hit.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={active ? "is-active" : undefined}
                        onClick={() => navigateTo(hit)}
                      >
                        {hit.name}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {results.buildings.total > results.buildings.items.length && (
                <Link className="atlas-search-see-all" href={buildingsSeeAll} onClick={onClose}>
                  See all {results.buildings.total} buildings
                </Link>
              )}
            </section>
          )}

          {results.styles.total > 0 && (
            <section aria-label="Styles">
              <h3>Styles · {results.styles.total}</h3>
              <ul>
                {results.styles.items.map((hit) => {
                  const active = flat[highlight] && hitKey(flat[highlight]) === hitKey(hit);
                  return (
                    <li key={hit.key}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={active ? "is-active" : undefined}
                        onClick={() => navigateTo(hit)}
                      >
                        <span>{hit.name}</span>
                        <span className="atlas-search-meta">{hit.buildingCount}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>

        {!narrow && (
          <footer className="atlas-search-footer">
            <Link href="/explore" onClick={onClose}>Browse all buildings</Link>
          </footer>
        )}
      </div>
    </div>
  );
}