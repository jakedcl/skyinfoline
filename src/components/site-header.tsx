"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGrid, Map as MapIcon, Search } from "lucide-react";
import { useAtlasSearch } from "@/components/atlas-search-provider";

export function Wordmark() {
  return <Link className="site-wordmark" href="/">SkyInfoLine</Link>;
}

const BROWSE_ROUTES = ["/styles", "/architects", "/eras", "/types", "/buildings", "/explore"];

/**
 * Map and Browse. Shown in the header, in the map's panel, and along the bottom on phones.
 * The home map is already the map, so it passes its own button to go in the Map tab's place.
 */
export function MainTabs({ className, first }: { className: string; first?: React.ReactNode }) {
  const pathname = usePathname();
  const browsing = BROWSE_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
  return (
    <nav className={`main-tabs ${className}`} aria-label="Main">
      {first ?? <Link href="/" aria-current={pathname === "/" ? "page" : undefined}><MapIcon size={22} strokeWidth={2.4} aria-hidden="true" />Map</Link>}
      <Link href="/styles" className={browsing ? "is-current" : undefined} aria-current={pathname === "/styles" ? "page" : undefined}>
        <LayoutGrid size={22} strokeWidth={2.4} aria-hidden="true" />Browse
      </Link>
    </nav>
  );
}

export function SiteHeader() {
  const { openSearch } = useAtlasSearch();
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Wordmark />
        <MainTabs className="header-tabs" />
        <button type="button" className="pl-search" onClick={openSearch}>
          <Search size={20} strokeWidth={2.8} aria-hidden="true" /><span>Find a building</span>
        </button>
      </div>
    </header>
  );
}
