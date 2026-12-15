"use client";

import Link from "next/link";
import { Suspense, useLayoutEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useAtlasSearch } from "@/components/atlas-search-provider";

const navItems = [
  { id: "map", label: "Map", href: "/", link: true },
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
  const onMapHome = pathname === "/";
  const onBuildingsIndex = pathname === "/buildings" || pathname.startsWith("/buildings/");
  const onArchitects = pathname === "/architects" || pathname.startsWith("/architects/");
  const onStyles = pathname === "/styles" || pathname.startsWith("/styles/");
  const onEras = pathname === "/eras" || pathname.startsWith("/eras/");

  return (
    <nav className="site-header-nav" aria-label="Main navigation">
      {navItems.map((item) => {
        const current =
          item.id === "map" ? onMapHome :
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

function SiteHeaderSearchButton() {
  const { openSearch } = useAtlasSearch();
  return (
    <button type="button" className="site-header-search" onClick={openSearch}>
      <Search className="site-header-search-icon" size={15} aria-hidden="true" />
      <span className="site-header-search-label">Search</span>
      <kbd className="site-header-search-kbd" aria-hidden="true">
        ⌘K
      </kbd>
    </button>
  );
}

function SiteHeaderSearchForm({ defaultQ = "" }: { defaultQ?: string }) {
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

function SiteHeaderSearch() {
  const pathname = usePathname();
  if (pathname === "/") return <SiteHeaderSearchButton />;
  return (
    <Suspense fallback={<SiteHeaderSearchForm />}>
      <SiteHeaderSearchFromParams />
    </Suspense>
  );
}

function SiteHeaderSearchFromParams() {
  const searchParams = useSearchParams();
  const defaultQ = searchParams.get("q") ?? "";
  return <SiteHeaderSearchForm defaultQ={defaultQ} />;
}

function syncSiteHeaderOffset(header: HTMLElement) {
  document.documentElement.style.setProperty("--site-header-offset", `${header.offsetHeight}px`);
}

export function SiteHeader() {
  const headerRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    syncSiteHeaderOffset(header);
    const observer = new ResizeObserver(() => syncSiteHeaderOffset(header));
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  return (
    <header className="site-header" ref={headerRef}>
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