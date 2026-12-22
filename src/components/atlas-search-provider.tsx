"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SearchPalette } from "@/components/search-palette";
import type { AtlasFilters } from "@/lib/atlas-filters";

/** Set by the map while it is on screen, so search results open there. */
export type MapTarget = {
  building: (id: string) => void;
  filter: (filters: AtlasFilters, name: string) => void;
};

type AtlasSearchContextValue = {
  open: boolean;
  openSearch: () => void;
  closeSearch: () => void;
  setMapTarget: (target: MapTarget | null) => void;
};

const AtlasSearchContext = createContext<AtlasSearchContextValue | null>(null);

export function useAtlasSearch() {
  const value = useContext(AtlasSearchContext);
  if (!value) throw new Error("useAtlasSearch must be used within AtlasSearchProvider");
  return value;
}

export function AtlasSearchProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  const openSearch = useCallback(() => setOpen(true), []);
  const closeSearch = useCallback(() => setOpen(false), []);
  const mapTarget = useRef<MapTarget | null>(null);
  const setMapTarget = useCallback((target: MapTarget | null) => { mapTarget.current = target; }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const context = useMemo(() => ({ open, openSearch, closeSearch, setMapTarget }), [closeSearch, open, openSearch, setMapTarget]);

  return (
    <AtlasSearchContext.Provider value={context}>
      {children}
      <SearchPalette open={open} onClose={closeSearch} mapTarget={mapTarget} />
    </AtlasSearchContext.Provider>
  );
}