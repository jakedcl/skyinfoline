import type { MetadataRoute } from "next";
import { architectIndex, eraIndex, styleIndex } from "@/lib/atlas-reference";
import { publicBuildings } from "@/lib/catalog";
import { buildingPath } from "@/lib/presentation";
import { siteOrigin } from "@/lib/site-metadata";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = [
    "/",
    "/explore",
    "/buildings",
    "/architects",
    "/styles",
    "/eras",
    "/types",
    "/lower-manhattan-3d",
    "/skyline",
    "/skyline-view",
    "/sources",
    "/mcp",
    "/privacy",
    "/accessibility",
  ];
  const architectPages = architectIndex().map((item) => `/architects/${item.slug}`);
  const stylePages = styleIndex().map((item) => `/styles/${item.slug}`);
  const eraPages = eraIndex().map((item) => `/eras/${item.key}`);
  const buildingPages = publicBuildings.map(({ id }) => buildingPath(id));

  return [...pages, ...architectPages, ...stylePages, ...eraPages, ...buildingPages].map((pathname) => ({
    url: new URL(pathname, siteOrigin).href,
  }));
}
