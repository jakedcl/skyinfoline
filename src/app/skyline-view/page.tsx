import { SkylineExplorer } from "@/components/skyline-explorer";
import { pageMetadata } from "@/lib/site-metadata";
import "./skyline-view.css";

export const metadata = pageMetadata(
  "/skyline-view",
  "Skyline View",
  "Choose a ground viewpoint in New York City and identify the buildings in the skyline.",
);

export default async function SkylineViewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <SkylineExplorer initialQuery={await searchParams} />;
}
