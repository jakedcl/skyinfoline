import { NextResponse } from "next/server";
import { buildAtlasSelectionDetail } from "@/lib/atlas-selection-detail";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const detail = buildAtlasSelectionDetail(id);
  if (!detail) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(detail, {
    headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=3600" },
  });
}