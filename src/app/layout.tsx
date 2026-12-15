import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { homeDescription, homeTitle, siteName } from "@/lib/site-metadata";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "@fontsource-variable/dm-sans";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: homeTitle, template: `%s | ${siteName}` },
  description: homeDescription,
};
export const viewport = { themeColor: "#f8f6f0" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">Skip to content</a>
        <SiteHeader />
        <main id="main-content" tabIndex={-1}>{children}</main>
        <footer className="site-footer">
          <div className="frame footer-inner">
            <Link className="wordmark" href="/">
              <span className="wordmark-icon" aria-hidden="true"><i /><i /><i /></span>
              <span>SkyInfoLine</span>
            </Link>
            <p>An independent architectural catalog of New York City.</p>
            <nav aria-label="Site information">
              <Link href="/sources">Sources</Link>
              <Link href="/privacy">Privacy</Link>
              <Link href="/accessibility">Accessibility</Link>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}