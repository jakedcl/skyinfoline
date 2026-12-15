"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Search } from "lucide-react";
import { buildingPath, displayBuildingName, explorePath } from "@/lib/presentation";
import type { BuildingSummary } from "@/lib/types";

type ArchitectHit = { name: string; count: number };

export function GlobalSearch({ catalogCount }: { catalogCount: number }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ buildings: BuildingSummary[]; architects: ArchitectHit[] }>({
    buildings: [],
    architects: [],
  });
  const [loading, setLoading] = useState(false);
  const activeQuery = query.trim();
  const buildings = activeQuery.length >= 2 ? results.buildings : [];
  const architects = activeQuery.length >= 2 ? results.architects : [];

  const open = useCallback(() => {
    dialogRef.current?.showModal();
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, []);

  const close = useCallback(() => {
    dialogRef.current?.close();
    setQuery("");
    setResults({ buildings: [], architects: [] });
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (activeQuery.length < 2) return;
    let cancelled = false;
    const handle = window.setTimeout(async () => {
      setLoading(true);
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(activeQuery)}`);
        const data = await response.json() as { buildings: BuildingSummary[]; architects: ArchitectHit[] };
        if (!cancelled) {
          setResults({ buildings: data.buildings ?? [], architects: data.architects ?? [] });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [activeQuery]);

  const formattedCount = catalogCount.toLocaleString("en-US");

  return (
    <>
      <button className="header-search" type="button" onClick={open} aria-haspopup="dialog">
        <Search size={17} aria-hidden="true" />
        <span>Search {formattedCount} buildings</span>
        <kbd aria-hidden="true">⌘K</kbd>
      </button>
      <dialog ref={dialogRef} className="search-dialog" aria-labelledby={`${listId}-title`} onClose={close}>
        <form method="dialog" className="search-dialog-form" onSubmit={(event) => event.preventDefault()}>
          <label className="sr-only" htmlFor={`${listId}-input`}>Search buildings and architects</label>
          <Search className="search-icon" size={20} aria-hidden="true" />
          <input
            id={`${listId}-input`}
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Search ${formattedCount} buildings`}
            autoComplete="off"
          />
          <button className="search-dialog-close" type="button" onClick={close} aria-label="Close search">×</button>
        </form>
        <div className="search-dialog-results" aria-live="polite">
          {loading && <p className="search-dialog-hint">Searching…</p>}
          {!loading && activeQuery.length < 2 && (
            <p className="search-dialog-hint">Type at least two characters, or browse from <Link href="/explore" onClick={close}>Explore</Link>.</p>
          )}
          {!loading && buildings.length > 0 && (
            <section aria-labelledby={`${listId}-buildings`}>
              <h2 id={`${listId}-buildings`}>Buildings</h2>
              <ul>
                {buildings.map((building) => (
                  <li key={building.id}>
                    <Link href={buildingPath(building.id)} onClick={close}>
                      <strong>{displayBuildingName(building.name)}</strong>
                      <span>{[building.borough, building.address].filter(Boolean).join(" · ")}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!loading && architects.length > 0 && (
            <section aria-labelledby={`${listId}-architects`}>
              <h2 id={`${listId}-architects`}>Architects</h2>
              <ul>
                {architects.map((architect) => (
                  <li key={architect.name}>
                    <Link
                      href={explorePath({ architect: architect.name })}
                      onClick={close}
                    >
                      <strong>{architect.name}</strong>
                      <span>{architect.count} buildings</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!loading && activeQuery.length >= 2 && !buildings.length && !architects.length && (
            <p className="search-dialog-hint">No matches. Try a shorter name or an address.</p>
          )}
        </div>
      </dialog>
    </>
  );
}