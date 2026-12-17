"use client";

import { warmAtlasHome } from "@/lib/atlas-home-warmup";

warmAtlasHome();

export function AtlasHomePreload() {
  return null;
}