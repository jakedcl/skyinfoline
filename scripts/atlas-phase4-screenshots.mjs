/**
 * Phase 4 UI screenshots for PR review. Dev server required on :3000.
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const base = "http://localhost:3000";
const outDir = "/opt/cursor/artifacts";

const views = [
  { name: "desktop-1440-chips", width: 1440, height: 900, path: "/", actions: [] },
  {
    name: "desktop-1440-filters",
    width: 1440,
    height: 900,
    path: "/?borough=Manhattan",
    actions: [
      async (page) => {
        await page.getByRole("button", { name: "All filters" }).click();
        await page.waitForSelector(".atlas-filter-panel.is-desktop");
      },
    ],
  },
  {
    name: "desktop-1440-search",
    width: 1440,
    height: 900,
    path: "/",
    actions: [
      async (page) => {
        await page.getByRole("button", { name: /Search/i }).click();
        await page.waitForSelector(".atlas-search-dialog");
        await page.getByPlaceholder("Search buildings, architects, styles").fill("post");
      },
    ],
  },
  { name: "phone-390-chips", width: 390, height: 844, path: "/", actions: [] },
  {
    name: "phone-390-filters",
    width: 390,
    height: 844,
    path: "/?era=postwar_modern",
    actions: [
      async (page) => {
        await page.getByRole("button", { name: "All filters" }).click();
        await page.waitForSelector(".atlas-filter-panel.is-sheet");
      },
    ],
  },
  {
    name: "phone-390-search",
    width: 390,
    height: 844,
    path: "/",
    actions: [
      async (page) => {
        await page.keyboard.press("Control+k");
        await page.waitForSelector(".atlas-search-dialog");
        await page.getByPlaceholder("Search buildings, architects, styles").fill("post");
      },
    ],
  },
];

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({
  args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const context = await browser.newContext();

for (const view of views) {
  const page = await context.newPage();
  await page.setViewportSize({ width: view.width, height: view.height });
  await page.goto(base + view.path, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.waitForSelector(".atlas-home-map-canvas canvas", { timeout: 120_000 });
  await page.waitForTimeout(2500);
  for (const action of view.actions) await action(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(outDir, `${view.name}.png`), fullPage: false });
  await page.close();
}

await browser.close();
console.log("Saved screenshots to", outDir);