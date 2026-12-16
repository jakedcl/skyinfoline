/**
 * Measure atlas footprint setData churn after the map settles at z16 Midtown.
 * Usage: node scripts/atlas-map-perf-check.mjs [baseUrl]
 */
import { chromium } from "playwright";

const baseUrl = process.argv[2] ?? "http://localhost:3000";

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage();
  await page.goto(
    `${baseUrl}/?at=-73.9840,40.7540,16,0,0`,
    { waitUntil: "networkidle", timeout: 120_000 },
  );
  await page.waitForFunction(() => (window.__atlasFootprintSetData ?? 0) > 0, { timeout: 90_000 });
  await page.waitForTimeout(2_000);

  await page.evaluate(() => {
    window.__atlasFootprintSetData = 0;
  });

  const metrics = await page.evaluate(async () => {
    let longTaskMs = 0;
    let longTaskCount = 0;
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        longTaskMs += entry.duration;
        longTaskCount += 1;
      }
    });
    observer.observe({ type: "longtask", buffered: true });

    await new Promise((resolve) => setTimeout(resolve, 10_000));
    observer.disconnect();
    return {
      setDataCalls: window.__atlasFootprintSetData ?? 0,
      longTaskMs,
      longTaskCount,
    };
  });

  console.log(JSON.stringify({ baseUrl, ...metrics }, null, 2));
  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});