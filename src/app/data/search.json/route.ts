import { NextResponse } from "next/server";
import { publicAtlasSearch } from "@/lib/atlas-public";

export const dynamic = "force-static";

export function GET() {
  return NextResponse.json(publicAtlasSearch(), {
    headers: {
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}