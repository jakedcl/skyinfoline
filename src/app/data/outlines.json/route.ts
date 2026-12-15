import { NextResponse } from "next/server";
import { atlasCatalogOutlines } from "@/lib/atlas-outlines";

export const dynamic = "force-static";

export function GET() {
  return NextResponse.json(atlasCatalogOutlines(), {
    headers: { "Cache-Control": "public, max-age=31536000, immutable" },
  });
}