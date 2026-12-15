export type AtlasPanelTab = "nearby" | "architect" | "style" | "era" | "sources";

const TABS: AtlasPanelTab[] = ["nearby", "architect", "style", "era", "sources"];

export function parseAtlasPanelTab(value: string | undefined): AtlasPanelTab {
  if (value && TABS.includes(value as AtlasPanelTab)) return value as AtlasPanelTab;
  return "nearby";
}

export type AtlasHomeParams = {
  sel: string | null;
  tab: AtlasPanelTab;
  at: string | undefined;
};

export function readAtlasHomeParams(search: string): AtlasHomeParams {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const sel = params.get("sel");
  return {
    sel: sel && sel.length > 0 ? sel : null,
    tab: parseAtlasPanelTab(params.get("tab") ?? undefined),
    at: params.get("at") ?? undefined,
  };
}

export function buildAtlasHomeSearch(input: {
  sel?: string | null;
  tab?: AtlasPanelTab;
  at?: string;
}): string {
  const params = new URLSearchParams();
  if (input.at) params.set("at", input.at);
  if (input.sel) {
    params.set("sel", input.sel);
    if (input.tab && input.tab !== "nearby") params.set("tab", input.tab);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function atlasHomePath(input: {
  sel?: string | null;
  tab?: AtlasPanelTab;
  at?: string;
}) {
  return `/${buildAtlasHomeSearch(input)}`;
}