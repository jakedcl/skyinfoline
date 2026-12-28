import Link from "next/link";
import { pageMetadata } from "@/lib/site-metadata";
import { ViewingSpots } from "./viewing-spots";
import "./views.css";

export const metadata = pageMetadata(
  "/views",
  "Best viewing spots",
  "Find public places to see four New York landmarks and the direction to look.",
);

export default function ViewsPage() {
  return (
    <div className="frame views">
      <Link href="/">← Back to the city map</Link>
      <h1>Best viewing spots</h1>
      <ViewingSpots />
      <details>
        <summary>How the estimates work</summary>
        <p>
          We compare a shortlist of public spots at eye level. For each one, we check how much of a vertical
          line through the building, or the middle of the bridge deck, clears nearby buildings. More visible
          height ranks first, then a clearer top quarter, then a shorter distance.
        </p>
        <p>
          These are estimates from building footprints and roof heights on flat ground. They miss trees,
          terrain, setbacks, spires and temporary obstructions. Positions are approximate. Check access before
          visiting.
        </p>
        <p>
          Spot locations and bridge outline ©{" "}
          <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.
        </p>
      </details>
    </div>
  );
}
