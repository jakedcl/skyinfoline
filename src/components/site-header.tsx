import Link from "next/link";
import { Map } from "lucide-react";
import { catalogBuildingCount } from "@/lib/catalog";
import { GlobalSearch } from "./global-search";

function Wordmark() {
  return (
    <Link className="wordmark" href="/">
      <span className="wordmark-icon" aria-hidden="true"><i /><i /><i /></span>
      <span>SkyInfoLine</span>
    </Link>
  );
}

const mainNav = [
  { href: "/explore", label: "Explore" },
  { href: "/explore?pane=map", label: "Map" },
  { href: "/styles", label: "Styles" },
  { href: "/architects", label: "Architects" },
  { href: "/eras", label: "Eras" },
];

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="frame header-inner">
        <Wordmark />
        <GlobalSearch catalogCount={catalogBuildingCount} />
        <nav aria-label="Main navigation">
          {mainNav.map((item) => (
            <Link key={item.href} href={item.href}>
              {item.label === "Map" && <Map size={17} aria-hidden="true" />}
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}