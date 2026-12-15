"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { SearchPalette } from "@/components/search-palette";

type AtlasSearchContextValue = {
  open: boolean;
  openSearch: () => void;
  closeSearch: () => void;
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

  const context = useMemo(() => ({ open, openSearch, closeSearch }), [closeSearch, open, openSearch]);

  return (
    <AtlasSearchContext.Provider value={context}>
      {children}
      <SearchPalette open={open} onClose={closeSearch} />
    </AtlasSearchContext.Provider>
  );
}