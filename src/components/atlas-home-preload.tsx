"use client";

import { warmAtlasHome } from "@/lib/atlas-home-warmup";

if (typeof window !== "undefined") warmAtlasHome();

export function AtlasHomePreload() {
  return null;
}