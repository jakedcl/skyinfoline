import { NextResponse } from "next/server";
import { atlasPoints } from "@/lib/atlas";

export const dynamic = "force-static";

export function GET() {
  return NextResponse.json(atlasPoints(), {
    headers: {
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}