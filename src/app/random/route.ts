import { NextResponse } from "next/server";
import { randomBuildingId } from "@/lib/catalog";
import { buildingPath } from "@/lib/presentation";

// "Surprise me": send the visitor to a random well-known building.
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return NextResponse.redirect(new URL(buildingPath(randomBuildingId()), request.url), 307);
}
