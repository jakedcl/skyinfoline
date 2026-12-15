import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { inter, sourceSerif } from "@/lib/fonts";
import { homeDescription, homeTitle, siteName } from "@/lib/site-metadata";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: homeTitle, template: `%s | ${siteName}` },
  description: homeDescription,
};
export const viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${sourceSerif.variable} ${inter.className}`}>
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>
        <Suspense fallback={<header className="site-header site-header-fallback" aria-hidden="true" />}>
          <SiteHeader />
        </Suspense>
        <main id="main-content" tabIndex={-1}>
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}