import { commandSearch } from "@/lib/catalog";
import { NextResponse } from "next/server";

export function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim().slice(0, 160) ?? "";
  if (q.length < 2) return NextResponse.json({ buildings: [], architects: [] });
  return NextResponse.json(commandSearch(q));
}