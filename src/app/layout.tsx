import type { Metadata } from "next";
import { AtlasSearchProvider } from "@/components/atlas-search-provider";
import { SiteFooter } from "@/components/site-footer";
import { MainTabs, SiteHeader } from "@/components/site-header";
import { lilita, nunito } from "@/lib/fonts";
import { homeDescription, homeTitle, siteName } from "@/lib/site-metadata";
import "leaflet/dist/leaflet.css";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";
import "./playful.css";

export const metadata: Metadata = {
  title: { default: homeTitle, template: `%s | ${siteName}` },
  description: homeDescription,
};
export const viewport = { themeColor: "#7fd3ff" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${nunito.variable} ${lilita.variable}`}>
      <body>
        <AtlasSearchProvider>
          <a className="skip-link" href="#main-content">
            Skip to content
          </a>
          <SiteHeader />
          <main id="main-content" tabIndex={-1}>
            {children}
          </main>
          <SiteFooter />
          <MainTabs className="phone-tabs" />
        </AtlasSearchProvider>
      </body>
    </html>
  );
}