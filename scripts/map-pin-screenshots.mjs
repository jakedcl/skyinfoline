/**
 * Captures explore-map pin screenshots for PR review. Run with dev server up.
 * Usage: node scripts/map-pin-screenshots.mjs
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const base = "http://localhost:3000";
const back = "/explore?view=map";
const storageKey = `skyinfoline-map:${back}`;
const outDir = path.join(process.cwd(), "artifacts", "map-pins");

const shots = [
  { file: "z10-midtown.png", center: [-73.975, 40.752], zoom: 10 },
  { file: "z12-midtown.png", center: [-73.978, 40.752], zoom: 12 },
  { file: "z14-midtown.png", center: [-73.982, 40.752], zoom: 14 },
  { file: "z15-5-midtown.png", center: [-73.984, 40.7485], zoom: 15.5 },
  { file: "z17-fidi.png", center: [-74.009, 40.7075], zoom: 17 },
  { file: "z14-midtown-mobile.png", center: [-73.982, 40.752], zoom: 14, viewport: { width: 390, height: 844 } },
  { file: "z14-midtown-selected.png", center: [-73.9857, 40.7484], zoom: 15.2, buildingPage: "/buildings/nyc-dec828ec-dc99-5f57-9dac-7e702766d997?back=%2Fexplore%3Fview%3Dmap" },
];

await mkdir(outDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

for (const shot of shots) {
  if (shot.viewport) await page.setViewportSize(shot.viewport);
  else await page.setViewportSize({ width: 1280, height: 900 });

  if (shot.buildingPage) {
    await page.goto(base + shot.buildingPage, { waitUntil: "networkidle" });
    await page.waitForSelector(".map-detail .map-canvas canvas", { timeout: 60_000 });
  } else {
    await page.goto(`${base}/explore?view=map`, { waitUntil: "domcontentloaded" });
    await page.evaluate(
      ({ key, center, zoom }) => {
        sessionStorage.setItem(key, JSON.stringify({ center, zoom }));
      },
      { key: storageKey, center: shot.center, zoom: shot.zoom },
    );
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector(".map-canvas canvas", { timeout: 60_000 });
  }

  await page.waitForFunction(() => {
    const notice = document.querySelector(".map-notice");
    return !notice?.textContent?.includes("Loading");
  }, { timeout: 60_000 });
  await page.waitForTimeout(2500);
  const target = shot.buildingPage ? ".map-detail .map-canvas" : ".map-canvas";
  await page.locator(target).screenshot({ path: path.join(outDir, shot.file) });
  console.log("wrote", shot.file);
}

// Hover: explore map at z14 near Empire State screen position
await page.setViewportSize({ width: 1280, height: 900 });
await page.goto(`${base}/explore?view=map`, { waitUntil: "domcontentloaded" });
await page.evaluate(
  ({ key }) => {
    sessionStorage.setItem(key, JSON.stringify({ center: [-73.9857, 40.7484], zoom: 15.2 }));
  },
  { key: storageKey },
);
await page.reload({ waitUntil: "networkidle" });
await page.waitForSelector(".map-canvas canvas", { timeout: 60_000 });
await page.waitForTimeout(3000);
const canvas = page.locator(".map-canvas canvas");
const box = await canvas.boundingBox();
if (box) {
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(800);
}
await page.locator(".map-canvas").screenshot({ path: path.join(outDir, "z15-midtown-hover.png") });
console.log("wrote z15-midtown-hover.png");

await browser.close();
console.log("Done:", outDir);