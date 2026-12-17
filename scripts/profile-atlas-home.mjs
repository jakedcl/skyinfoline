#!/usr/bin/env node
/**
 * Measure atlas home load: canvas visible, map idle, transfer size.
 * Usage: node scripts/profile-atlas-home.mjs [url] [--slow-4g]
 * Default url: http://127.0.0.1:3000/
 */
import { chromium } from "playwright";

const args = process.argv.slice(2);
const slow4g = args.includes("--slow-4g");
const url = args.find((a) => !a.startsWith("--")) ?? "http://127.0.0.1:3000/";

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();

  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");

  if (slow4g) {
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
      latency: 150,
    });
  }

  let transferBytes = 0;
  cdp.on("Network.loadingFinished", (msg) => {
    transferBytes += msg.encodedDataLength ?? 0;
  });

  const navStart = Date.now();
  await page.goto(url, { waitUntil: "commit" });

  const canvasVisibleMs = await page.waitForFunction(
    () => {
      const canvas = document.querySelector(".atlas-home-map-canvas canvas");
      if (!(canvas instanceof HTMLCanvasElement)) return false;
      return canvas.width > 0 && canvas.height > 0;
    },
    { timeout: 120_000 },
  ).then(() => Date.now() - navStart);

  const mapIdleMs = await page
    .waitForFunction(
      () => {
        const map = window.__atlasMap;
        return Boolean(map && typeof map.loaded === "function" && map.loaded() && !map.isMoving());
      },
      { timeout: 120_000 },
    )
    .then(() => Date.now() - navStart);

  const buildingFeatures = await page.evaluate(() => {
    const map = window.__atlasMap;
    if (!map?.queryRenderedFeatures) return null;
    const canvas = map.getCanvas();
    const features = map.queryRenderedFeatures(
      [
        [canvas.width * 0.45, canvas.height * 0.55],
        [canvas.width * 0.55, canvas.height * 0.65],
      ],
      { layers: ["context-buildings"] },
    );
    return features.length;
  });

  const screenshotPath = `/opt/cursor/artifacts/atlas-home-${slow4g ? "slow4g" : "fast"}-${Date.now()}.png`;
  await page.screenshot({ path: screenshotPath, fullPage: false });

  console.log(
    JSON.stringify(
      {
        url,
        network: slow4g ? "slow-4g" : "fast",
        canvasVisibleMs,
        mapIdleMs,
        transferBytes,
        contextBuildingFeaturesInView: buildingFeatures,
        screenshotPath,
      },
      null,
      2,
    ),
  );

  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});