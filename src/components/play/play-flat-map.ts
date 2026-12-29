import type { RefObject } from "react";
import type { AtlasPoint } from "@/lib/atlas";
import { serializeAtlasCamera, type AtlasCamera } from "@/lib/atlas-camera";
import type { AtlasFilters } from "@/lib/atlas-filters";
import type { RasterMap } from "@/lib/atlas-raster";

type FlatMapOptions = {
  element: HTMLElement;
  camera: AtlasCamera;
  pointsLoaded: Promise<AtlasPoint[]>;
  cancelled: () => boolean;
  live: RefObject<{ filters: AtlasFilters; selectedId: string | null }>;
  pick: (id: string) => void;
  setInView: (points: AtlasPoint[]) => void;
  cameraRef: RefObject<string | undefined>;
  syncUrl: () => void;
  onReady: (raster: RasterMap) => void;
};

export async function startPlayFlatMap({
  element, camera, pointsLoaded, cancelled, live, pick, setInView, cameraRef, syncUrl, onReady,
}: FlatMapOptions) {
  const [{ createRasterMap }, loaded] = await Promise.all([import("@/lib/atlas-raster"), pointsLoaded]);
  if (cancelled()) return;
  element.replaceChildren();
  const raster = createRasterMap(
    element, camera, loaded,
    () => ({ filters: live.current.filters, selected: live.current.selectedId }),
    (id) => pick(id),
    (nextCamera, ids) => {
      const visible = new Set(ids);
      setInView(loaded.filter((point) => visible.has(point.id)));
      cameraRef.current = serializeAtlasCamera(nextCamera);
      syncUrl();
    },
  );
  onReady(raster);
}
