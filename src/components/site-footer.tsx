import Link from "next/link";
import { DclDevMark } from "@/components/dcl-dev-mark";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <p>An independent, sourced guide to New York City&apos;s buildings.</p>
        <div className="site-footer-aside">
          <nav aria-label="Site information">
            <Link href="/explore">Explore by type</Link>
            <Link href="/skyline">Historic skyline</Link>
            <Link href="/lower-manhattan-3d">Lower Manhattan in 3D</Link>
            <Link href="/sources">Sources</Link>
            <Link href="/mcp">MCP for AI tools</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/accessibility">Accessibility</Link>
          </nav>
          <DclDevMark />
        </div>
      </div>
    </footer>
  );
}