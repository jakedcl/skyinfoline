import { NextResponse } from "next/server";
import { publicAtlasPoints } from "@/lib/atlas-public";

export const dynamic = "force-static";

export function GET() {
  return NextResponse.json(publicAtlasPoints(), {
    headers: {
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}