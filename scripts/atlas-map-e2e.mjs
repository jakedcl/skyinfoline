/**
 * Atlas map checks against `next start` on :3000.
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const base = process.env.ATLAS_E2E_BASE ?? "http://localhost:3000";
const outDir = "/opt/cursor/artifacts";

async function waitForMap(page) {
  await page.waitForSelector(".atlas-home-map-canvas canvas", { timeout: 120_000 });
  await page.waitForFunction(
    () => window.__atlasMap?.getStyle?.()?.layers?.some((layer) => layer.id === "pin-dot"),
    { timeout: 120_000 },
  );
}

async function mapDiag(page) {
  return page.evaluate(() => {
    const map = window.__atlasMap;
    if (!map) return { error: "no map" };
    const style = map.getStyle();
    const highlightSource = map.getSource("atlas-highlight");
    let highlightFeatures = 0;
    if (highlightSource && "_data" in highlightSource && highlightSource._data) {
      highlightFeatures = highlightSource._data.features?.length ?? 0;
    }
    const selection = window.__atlasMapSelection ?? {};
    const selectedCount =
      selection.selectedBuildingIds?.length ?? selection.selectedTileIds?.length ?? 0;
    return {
      hasPinDot: style.layers.some((layer) => layer.id === "pin-dot"),
      styleErrors: window.__atlasStyleErrors ?? [],
      highlightFeatures,
      selectedBuildingIds: selectedCount,
      nycBuildings: Boolean(selection.nycBuildings),
      zoom: map.getZoom(),
      pitch: map.getPitch(),
    };
  });
}

const views = [
  {
    id: "owtc",
    url: "/?sel=nyc-7a657ee7-eb30-551d-9783-3aebc3714b27&at=40.7126,-74.0132,16.2,55,0",
    shot: "owtc-3d-highlight.png",
    expectHighlightFeatures: 0,
    minSelectedBuildingIds: 0,
  },
  {
    id: "empire",
    url: "/?sel=nyc-dec828ec-dc99-5f57-9dac-7e702766d997&at=40.7484,-73.9857,16.2,55,0",
    shot: "empire-3d-highlight.png",
    expectHighlightFeatures: 0,
  },
  {
    id: "thomas33",
    url: "/?sel=nyc-1d98816a-ed39-591c-b47f-5e2b81aa55cd&at=40.7165,-74.0059,16.2,55,0",
    shot: "thomas33-3d-highlight.png",
    expectHighlightFeatures: 0,
  },
  {
    id: "rowhouse",
    url: "/?sel=nyc-429c0641-dd53-40e5-ae52-26a8198ae7d3&at=40.7376,-73.9910,17.2,55,0",
    shot: "rowhouse-13e17.png",
    expectHighlightFeatures: null,
    expectTitle: "13 East 17th Street",
  },
];

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({
  args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const failures = [];

await page.goto(base + "/", { waitUntil: "domcontentloaded", timeout: 120_000 });
await waitForMap(page);
await page.waitForTimeout(2000);
const boot = await mapDiag(page);
if (!boot.hasPinDot) failures.push("pin-dot missing after initial load");
for (const err of boot.styleErrors ?? []) {
  if (/pin-dot|circle-opacity/i.test(err)) failures.push(`style error: ${err}`);
}

for (const view of views) {
  await page.goto(base + view.url, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await waitForMap(page);
  await page.waitForTimeout(4500);
  const diag = await mapDiag(page);
  await page.screenshot({ path: path.join(outDir, view.shot), fullPage: false });
  if (
    view.expectHighlightFeatures !== null &&
    diag.highlightFeatures !== view.expectHighlightFeatures
  ) {
    failures.push(
      `${view.id}: expected ${view.expectHighlightFeatures} atlas-highlight features, got ${diag.highlightFeatures}`,
    );
  }
  if (view.minSelectedBuildingIds != null && diag.selectedBuildingIds < view.minSelectedBuildingIds) {
    failures.push(
      `${view.id}: expected at least ${view.minSelectedBuildingIds} highlighted building ids, got ${diag.selectedBuildingIds}`,
    );
  }
  if (view.expectTitle) {
    const title = await page.locator(".atlas-selection-title").textContent().catch(() => "");
    if (!title?.includes(view.expectTitle)) {
      failures.push(`${view.id}: expected panel title containing ${view.expectTitle}, got "${title}"`);
    }
  }
  for (const err of diag.styleErrors ?? []) {
    if (/pin-dot|circle-opacity/i.test(err)) failures.push(`${view.id} style error: ${err}`);
  }
}

await browser.close();
console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : "All atlas e2e checks passed.");
console.log(`Screenshots in ${outDir}`);
process.exit(failures.length ? 1 : 0);