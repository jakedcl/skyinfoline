// The three legacy maps share a blank-first, abortable basemap lifecycle.
// Their cameras, layers, controls and selection behavior belong to the callers.
import type { Map as MapLibreMap, MapOptions, StyleSpecification } from "maplibre-gl";
import { baseStyle, blankStyle } from "./map-style";

type MapLibre = typeof import("maplibre-gl");
type Lifecycle = {
  readonly cancelled: boolean;
  readonly failed: boolean;
  readonly online: boolean;
  fallBack: () => void;
};

type BootstrapOptions = {
  options: () => Omit<MapOptions, "style">;
  setup: (map: MapLibreMap, maplibre: MapLibre, lifecycle: Lifecycle) => void;
  transformStyle: (style: StyleSpecification) => StyleSpecification;
  onFallback: () => void;
  onError: () => void;
  onDispose?: () => void;
  resetOnFallback?: boolean;
};

export function bootstrapLegacyMap(config: BootstrapOptions): () => void {
  let cancelled = false;
  let failed = false;
  let online = false;
  let map: MapLibreMap | undefined;
  let timeout: number | undefined;
  const request = new AbortController();
  const lifecycle: Lifecycle = {
    get cancelled() { return cancelled; },
    get failed() { return failed; },
    get online() { return online; },
    fallBack() {
      if (cancelled || failed) return;
      failed = true;
      config.onFallback();
      if (online && config.resetOnFallback) map?.setStyle(blankStyle, { diff: false });
    },
  };

  void import("maplibre-gl").then((maplibre) => {
    if (cancelled) return;
    maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());
    const target = new maplibre.Map({ ...config.options(), style: blankStyle });
    map = target;
    config.setup(target, maplibre, lifecycle);
    timeout = window.setTimeout(() => {
      request.abort();
      lifecycle.fallBack();
    }, 3500);

    void fetch(baseStyle, { signal: request.signal }).then((response) => {
      if (!response.ok) throw new Error("Basemap unavailable");
      return response.json() as Promise<StyleSpecification>;
    }).then((style) => {
      if (cancelled || failed) return;
      online = true;
      target.setStyle(config.transformStyle(style), { diff: false });
    }).catch(lifecycle.fallBack).finally(() => window.clearTimeout(timeout));
  }).catch(() => {
    if (!cancelled) config.onError();
  });

  return () => {
    cancelled = true;
    request.abort();
    window.clearTimeout(timeout);
    config.onDispose?.();
    map?.remove();
  };
}
