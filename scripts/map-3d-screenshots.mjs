/**
 * Explore map 3D screenshots for PR review. Run with dev server up.
 * Usage: node scripts/map-3d-screenshots.mjs
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const base = "http://localhost:3000";
const back = "/explore?view=map";
const storageKey = `skyinfoline-map:${back}`;
const modeKey = "skyinfoline-explore-map-3d";
const outDir = path.join(process.cwd(), "artifacts", "map-3d");

const shots = [
  { file: "midtown-z15-3d.png", center: [-73.984, 40.754], zoom: 15, mode3d: true },
  { file: "lower-manhattan-z15-3d.png", center: [-74.011, 40.7075], zoom: 15, mode3d: true },
  { file: "downtown-brooklyn-z15-3d.png", center: [-73.985, 40.693], zoom: 15, mode3d: true },
  { file: "midtown-z15-2d.png", center: [-73.984, 40.754], zoom: 15, mode3d: false },
];

await mkdir(outDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

for (const shot of shots) {
  await page.goto(`${base}/explore?view=map`, { waitUntil: "domcontentloaded" });
  await page.evaluate(
    ({ key, modeKey, center, zoom, mode3d }) => {
      sessionStorage.setItem(key, JSON.stringify({ center, zoom }));
      sessionStorage.setItem(modeKey, mode3d ? "1" : "0");
    },
    { key: storageKey, modeKey, center: shot.center, zoom: shot.zoom, mode3d: shot.mode3d },
  );
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".map-canvas canvas", { timeout: 60_000 });
  await page.waitForFunction(() => {
    const notice = document.querySelector(".map-notice");
    return !notice?.textContent?.includes("Loading");
  }, { timeout: 60_000 });
  await page.waitForTimeout(shot.mode3d ? 3500 : 2500);
  await page.locator(".map-canvas").screenshot({ path: path.join(outDir, shot.file) });
  console.log("wrote", shot.file);
}

await browser.close();
console.log("Done:", outDir);