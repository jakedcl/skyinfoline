import { NextResponse } from "next/server";
import { atlasSearch } from "@/lib/atlas";

export const dynamic = "force-static";

export function GET() {
  return NextResponse.json(atlasSearch(), {
    headers: {
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}