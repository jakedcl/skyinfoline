import { pageMetadata } from "@/lib/site-metadata";
import { ViewFinder } from "./view-finder";
import "./views.css";

export const metadata = pageMetadata(
  "/views",
  "Best viewing spots",
  "Pick any New York City building and see every street and park that has a view of it, worked out from the city’s building shapes.",
);

export default function ViewsPage() {
  return (
    <>
      <ViewFinder />
      <div className="frame views-notes">
        <details>
          <summary>How this works</summary>
          <p>
            We lay a grid over the city and mark the height of every building on it. Then we trace lines from points all over
            the building you picked down to every public street, path and park around it, and check which lines a taller roof cuts off. A
            place that sees the whole building scores 100%. The building hiding its own far side doesn’t count against a place.
            The grid colors the map. We measure each best spot again using the buildings’ real outlines, and again a few
            steps to each side.
          </p>
          <p>
            The kind of view you pick sets how far back is best. “Whole building” favors places where the top is about
            27° up, and “Up close” favors 45° and more. Both angles come from the architect{" "}
            <a href="https://papiro.unizar.es/ojs/index.php/zarch/article/view/2263">Hermann Maertens’s study of how people see buildings</a>.
            “From afar” favors 12° and less. The brightest color is the best view of that building, so colors can’t be
            compared between two buildings.
          </p>
          <p>
            These are estimates. They use flat ground and simple building shapes, and they leave out trees, hills, scaffolding, and
            raised walkways such as the High Line. We leave out New Jersey, because our shapes stop at the city line.
            A park or path on the map may be closed when you get there.
          </p>
          <p>
            Streets, parks and bridge outlines © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, through{" "}
            <a href="https://openfreemap.org">OpenFreeMap</a>. City outline from the{" "}
            <a href="https://www.nyc.gov/content/planning/pages/resources/datasets/borough-boundaries">Department of City Planning</a>.
          </p>
        </details>
      </div>
    </>
  );
}
