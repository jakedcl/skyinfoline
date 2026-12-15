"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";

const navItems = [
  { id: "map", label: "Map", href: "/explore?view=map", link: true },
  { id: "buildings", label: "Buildings", href: "/buildings", link: true },
  { id: "architects", label: "Architects", href: "/architects", link: true },
  { id: "styles", label: "Styles", href: "/styles", link: true },
  { id: "eras", label: "Eras", href: "/eras", link: true },
] as const;

function Wordmark() {
  return (
    <Link className="site-wordmark" href="/">
      <span className="site-wordmark-mark" aria-hidden="true" />
      <span>SkyInfoLine</span>
    </Link>
  );
}

function SiteHeaderNav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const onExplore = pathname === "/explore" || pathname.startsWith("/explore/");
  const onBuildingsIndex = pathname === "/buildings" || pathname.startsWith("/buildings/");
  const onArchitects = pathname === "/architects" || pathname.startsWith("/architects/");
  const onStyles = pathname === "/styles" || pathname.startsWith("/styles/");
  const onEras = pathname === "/eras" || pathname.startsWith("/eras/");
  const mapView = onExplore && searchParams.get("view") === "map";

  return (
    <nav className="site-header-nav" aria-label="Main navigation">
      {navItems.map((item) => {
        const current =
          item.id === "map" ? onExplore && mapView :
            item.id === "buildings" ? onBuildingsIndex :
              item.id === "architects" ? onArchitects :
                item.id === "styles" ? onStyles :
                  item.id === "eras" ? onEras : false;

        if (item.link && "href" in item) {
          return (
            <Link
              key={item.id}
              href={item.href}
              className={current ? "is-current" : undefined}
              aria-current={current ? "page" : undefined}
            >
              {item.label}
            </Link>
          );
        }

        return null;
      })}
    </nav>
  );
}

function SiteHeaderSearch() {
  const searchParams = useSearchParams();
  const defaultQ = searchParams.get("q") ?? "";

  return (
    <form className="site-header-search" action="/explore" method="get" role="search">
      <label className="sr-only" htmlFor="site-header-query">
        Search buildings
      </label>
      <Search className="site-header-search-icon" size={15} aria-hidden="true" />
      <input
        id="site-header-query"
        name="q"
        type="search"
        placeholder="Search"
        autoComplete="off"
        defaultValue={defaultQ}
      />
      <kbd className="site-header-search-kbd" aria-hidden="true">
        ⌘K
      </kbd>
    </form>
  );
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <div className="site-header-primary">
          <Wordmark />
          <SiteHeaderNav />
        </div>
        <SiteHeaderSearch />
      </div>
    </header>
  );
}