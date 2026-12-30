/**
 * Clicks through the map home and Browse on a phone and a desktop.
 * Usage: node scripts/play-map-e2e.mjs [base url]   (default http://localhost:3000)
 * Set SHOTS=<folder> to also save screenshots.
 */
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

// Playwright is not a project dependency; require() also finds a global install through NODE_PATH.
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const base = process.argv[2] ?? "http://localhost:3000";
const shots = process.env.SHOTS;
const FLATIRON = "nyc-0fd47b65-8199-59d7-83cb-0e650efb7f07";
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const PHONE = { ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, defaultBrowserType: undefined };
const WAIT = 45_000;

let failures = 0;
const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
if (shots) await mkdir(shots, { recursive: true });

async function scenario(name, options, run) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT);
  const problems = [];
  page.on("pageerror", (error) => problems.push(`page error: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !/Failed to load resource/.test(message.text())) problems.push(`console: ${message.text()}`);
  });
  const check = (label, ok, got) => { if (!ok) problems.push(`${label}${got === undefined ? "" : ` (got ${JSON.stringify(got)})`}`); };
  const shot = (label) => (shots ? page.screenshot({ path: path.join(shots, `${name}-${label}.png`) }) : null);
  try {
    await run({ page, check, shot });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check("page scrolls sideways", wide <= 0, wide);
  } catch (error) {
    problems.push(String(error.message).split("\n").slice(0, 3).join(" "));
    await shot("failed");
  }
  await context.close();
  failures += problems.length;
  console.log(`${problems.length ? "FAIL" : "ok  "} ${name}${problems.map((problem) => `\n       ${problem}`).join("")}`);
}

const mapReady = async (page) => {
  await page.locator(".pl-zoom, .pl-callout, .pl-card").first().waitFor({ state: "attached" });
  await page.waitForFunction(() => window.__playMap?.isStyleLoaded() && window.__playMap.areTilesLoaded());
};
const still = (page) => page.waitForFunction(() => !window.__playMap.isMoving());
const param = (page, key) => new URL(page.url()).searchParams.get(key);

const mapTour = (phone) => async ({ page, check, shot }) => {
  await page.goto(base);
  await mapReady(page);
  const labels = page.locator("button.pl-callout");
  await labels.first().waitFor();
  await page.evaluate(() => Promise.all(Array.from(document.querySelectorAll(".pl-callout"))
    .flatMap(el => el.getAnimations().map(animation => animation.finished))));
  const count = await labels.count();
  check("home has a small group of labels", count >= 2 && count <= (phone ? 2 : 5), count);
  const clear = await labels.evaluateAll(elements => {
    const boxes = [...document.querySelectorAll(".pl-top, .pl-zoom, .pl-time, .maplibregl-ctrl-attrib")].map(el => el.getBoundingClientRect());
    return elements.every(el => {
      const rect = el.getBoundingClientRect();
      const fits = rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom + 10 <= innerHeight &&
        boxes.every(b => rect.right <= b.left || rect.left >= b.right || rect.bottom + 10 <= b.top || rect.top >= b.bottom + 10);
      boxes.push(rect);
      return fits;
    });
  });
  check("labels clear each other and map controls", clear);
  await shot("1-home");

  const bubble = await labels.first().locator("strong").innerText();
  if (!phone) {
    const positions = () => labels.evaluateAll(nodes => nodes.map(el => [el.innerText, el.offsetLeft, el.offsetTop]));
    const before = await positions();
    const target = await labels.first().boundingBox();
    await page.mouse.move(780, 490);
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 });
    check("crossing the skyline preserves every click target", JSON.stringify(before) === JSON.stringify(await positions()));
    await page.mouse.down();
    await page.mouse.up();
  } else await labels.first().click();
  await page.locator(".pl-card h1").waitFor();
  check("bubble opens its building", (await page.locator(".pl-card h1").innerText()) === bubble);
  await still(page);
  await shot("2-card");
  const first = param(page, "sel");
  check("address has the building", Boolean(first));

  await page.locator(".pl-next").click();
  await page.waitForFunction((id) => new URL(location.href).searchParams.get("sel") !== id, first);
  const second = param(page, "sel");
  await page.goBack();
  await page.waitForFunction((id) => new URL(location.href).searchParams.get("sel") === id, first);
  check("back reopens the last building", (await page.locator(".pl-card h1").innerText()) === bubble);
  check("next stop is a different building", second !== first);

  await page.keyboard.press("Escape");
  await page.locator(".pl-card").waitFor({ state: "detached" });

  await page.locator(".pl-dice").click();
  await page.locator(".pl-card h1").waitFor();
  await still(page);
  await page.locator(".pl-card-close").click();

  await page.locator(".pl-top .pl-search").click();
  await page.getByPlaceholder("Building, architect or style").fill("flatiron building");
  await page.getByRole("option", { name: "Flatiron Building" }).first().click();
  await page.locator(".pl-card h1", { hasText: "Flatiron Building" }).waitFor();
  await page.locator(".pl-wipe-handle").waitFor();
  await still(page);
  await page.waitForFunction(() => window.__playMap.areTilesLoaded());
  await shot("3-flatiron");
  const slider = page.locator(".pl-then-now input");
  await slider.fill("80");
  check("photo slider moves", (await slider.inputValue()) === "80");
  await page.locator(".pl-card-close").click();

  await page.locator(".pl-top .pl-search").click();
  await page.getByPlaceholder("Building, architect or style").fill("art deco");
  await shot("4-search");
  await page.locator('section[aria-label="Styles"] button', { hasText: "Art Deco" }).first().click();
  await page.locator(".pl-filter", { hasText: "Art Deco" }).waitFor();
  await still(page);
  await page.waitForTimeout(400);
  await shot("5-filter");
  await page.getByLabel("Show all buildings again").click();
  await page.locator(".pl-filter").waitFor({ state: "detached" });

  // Pointing at a building shows its name; a click on the drawing opens it.
  if (!phone) {
    await page.goto(`${base}/?at=-73.98975,40.74105,16.4,50,0`);
    await mapReady(page);
    const spot = await page.waitForFunction((id) => {
      const map = window.__playMap;
      const { clientWidth, clientHeight } = map.getCanvas();
      for (let y = 60; y < clientHeight - 160; y += 12) for (let x = 430; x < clientWidth - 90; x += 12) {
        if (map.queryRenderedFeatures([x, y], { layers: ["play-buildings"] })[0]?.properties.cid === id) return { x, y };
      }
      return null;
    }, FLATIRON).then((handle) => handle.jsonValue());
    await page.mouse.move(spot.x, spot.y, { steps: 3 });
    await page.locator(".pl-callout", { hasText: "Flatiron" }).waitFor();
    await page.mouse.click(spot.x, spot.y);
    await page.locator(".pl-card h1", { hasText: "Flatiron" }).waitFor();
  }
};

// Zoomed out: oversized buildings that can be pointed at and opened, in any year.
const toyTour = (phone) => async ({ page, check, shot }) => {
  await page.goto(`${base}/?at=-73.99,40.73,11.6,50,0`);
  await mapReady(page);
  const find = () => page.waitForFunction(() => {
    const map = window.__playMap;
    const layers = map.getLayersOrder().filter((id) => id.startsWith("play-toys") && map.getPaintProperty(id, "fill-extrusion-opacity") === 1);
    if (layers.length !== 1) return null;
    for (let y = 100; y < innerHeight - 200; y += 6) for (let x = 20; x < innerWidth - 100; x += 6) {
      if (document.elementFromPoint(x, y)?.tagName !== "CANVAS") continue;
      const [toy] = map.queryRenderedFeatures([x, y], { layers });
      if (toy?.properties.h > 150) return { x, y, id: toy.properties.id, layer: layers[0] };
    }
    return null;
  }).then((handle) => handle.jsonValue());
  const toy = await find();
  await shot("1-far");
  check("toys match the zoom", toy.layer === "play-toys-11.5", toy.layer);
  if (phone) await page.touchscreen.tap(toy.x, toy.y); else await page.mouse.click(toy.x, toy.y);
  await page.locator(".pl-card h1").waitFor();
  check("a toy opens its building", param(page, "sel") === toy.id);
  await still(page);
  await page.waitForFunction(() => window.__playMap.getLayersOrder().filter((id) => id.startsWith("play-toys")).every((id) => window.__playMap.getPaintProperty(id, "fill-extrusion-opacity") === 0));
  await page.goto(`${base}/?at=-73.99,40.73,11.6,50,0&year=1935`);
  await mapReady(page);
  await find();
  await shot("2-1935");
};

// The little person: drop, look, meet a building, light it up, walk, and step back out.
const streetTour = (phone) => async ({ page, check, shot }) => {
  await page.goto(`${base}/?at=-73.9857,40.758,16,50,0`);
  await mapReady(page);
  const guy = page.locator(".pl-guy:visible"), title = page.locator(".pl-street-head h2");
  if (phone) await guy.click();
  else {
    const from = await guy.boundingBox();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(840, 420, { steps: 10 });
    await page.mouse.up();
  }
  await title.waitFor();
  await page.waitForFunction(() => /^-73\.98\d+,40\.7\d+,\d+$/.test(new URL(location.href).searchParams.get("stand") ?? ""));
  await page.locator(".sv-label button").first().waitFor();
  await still(page);
  check("quiz link starts from the same spot", /lat=40\.7\d+&lng=-73\.98\d+&bearing=\d+$/.test(await page.locator(".sv-more").getAttribute("href")));
  await shot("1-street");
  const before = param(page, "stand");
  await page.locator(".sv-steps button").click();
  await page.waitForFunction((old) => new URL(location.href).searchParams.get("stand")?.split(",")[1] !== old.split(",")[1], before);

  await page.locator(".sv-label button").first().dispatchEvent("click");
  await page.waitForFunction(() => new URL(location.href).searchParams.get("sel"));
  if (phone) { check("the card waits on a phone", !(await page.locator(".pl-card").isVisible())); await page.locator(".pl-about").first().click(); }
  await page.locator(".pl-card h1").waitFor();

  await page.goto(`${base}/?sel=${FLATIRON}`);
  await mapReady(page);
  await page.locator(".pl-light-btn").click();
  await page.locator(".pl-light .is-go").click();
  await page.locator(".pl-street-head p", { hasText: /^\d+% of Flatiron Building in view$/ }).waitFor();
  check("address has the light", param(page, "light") === "whole");
  await page.locator(".sv-label button", { hasText: "Flatiron" }).waitFor();
  await still(page);
  await shot("2-light");
  const link = page.url();
  await page.keyboard.press("Escape");
  await title.waitFor({ state: "detached" });
  await page.keyboard.press("Escape");
  await page.locator(".pl-light").waitFor({ state: "detached" });
  check("Escape leaves the card open", await page.locator(".pl-card h1").isVisible());
  check("daylight comes back", await page.evaluate(() => !window.__playMap.getLayer("night-ground") && window.__playMap.getPaintProperty("play-buildings", "fill-extrusion-opacity") === 1));

  await page.goto(link);
  await title.waitFor();
  await page.locator(".pl-light .pl-looks").waitFor();
  // Back is a full page load here, so wait for the page it lands on.
  await page.goBack();
  await page.waitForURL((url) => !url.searchParams.has("stand") && !url.searchParams.has("light"));
  await mapReady(page);
  await page.locator(".pl-card h1").waitFor();
  check("Back leaves the street and the light", !(await title.count()) && !(await page.locator(".pl-light").count()));
};

const timeTour = async ({ page, check, shot }) => {
  await page.goto(`${base}/?year=1931`);
  await mapReady(page);
  check("year from the address", (await page.locator(".pl-year").innerText()) === "1931");
  await page.waitForTimeout(600);
  await shot("1-1931");
  await page.locator(".pl-slider input").fill("1890");
  await page.waitForFunction(() => new URL(location.href).searchParams.get("year") === "1890");
  await page.waitForFunction(() => window.__playMap.getGlobalState().year === 1890);
  await page.locator(".pl-play").click();
  await page.waitForFunction(() => Number(document.querySelector(".pl-year").textContent) >= 1905);
  await page.locator(".pl-play").click();
  const stopped = await page.locator(".pl-year").innerText();
  await page.waitForTimeout(500);
  check("pause holds the year", (await page.locator(".pl-year").innerText()) === stopped);
  await page.waitForFunction((year) => window.__playMap.getGlobalState().year === Number(year), stopped);
};

const browseTour = async ({ page, check, shot }) => {
  await page.goto(`${base}/styles`);
  await shot("1-styles");
  await page.locator(".br-tile", { hasText: "Art Deco" }).click();
  await page.locator(".br-hero h1", { hasText: "Art Deco" }).waitFor();
  await page.waitForLoadState("networkidle");
  await shot("2-art-deco");
  await page.getByRole("link", { name: "Light them up on the map" }).click();
  await page.locator(".pl-filter", { hasText: "Art Deco" }).waitFor();
  await mapReady(page);
  await page.goBack();
  await page.locator(".br-hero h1", { hasText: "Art Deco" }).waitFor();
  await page.locator(".br-tile").first().click();
  await page.waitForURL(/\/buildings\/nyc-/);
  await page.waitForLoadState("networkidle");
  await shot("3-building");

  await page.goto(`${base}/architects`);
  await page.locator(".br-rest input").fill("gilbert");
  check("name search narrows", (await page.locator(".br-rest li").count()) < 20);
  await shot("4-architects");
  await page.goto(`${base}/buildings?q=building+woolworth`);
  check("word search finds Woolworth", await page.locator(".br-tile", { hasText: "Woolworth Building" }).count() > 0);
  await page.locator(".br-sort select").selectOption("completed:asc");
  await page.waitForURL(/sort=completed/);
  await shot("5-buildings");
};

const noWebgl = async ({ page, check, shot }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function getContext(kind, ...rest) {
      return /webgl/.test(kind) ? null : real.call(this, kind, ...rest);
    };
  });
  await page.goto(`${base}/?sel=${FLATIRON}`);
  await page.locator(".leaflet-container").waitFor();
  await page.locator(".pl-card h1", { hasText: "Flatiron" }).waitFor();
  await page.waitForTimeout(1500);
  await shot("flat");
  await page.locator(".pl-card-close").click();
  check("no time slider without 3D", (await page.locator(".pl-time").count()) === 0);
};

const noScript = async ({ page, check, shot }) => {
  await page.goto(base);
  check("links without JavaScript", await page.locator('.pl-nojs a[href^="/"]').first().isVisible());
  await shot("nojs");
};

await Promise.all([
  scenario("map-desktop", DESKTOP, mapTour(false)),
  scenario("map-phone", PHONE, mapTour(true)),
  scenario("time-phone", PHONE, timeTour),
]);
await Promise.all([
  scenario("far-desktop", DESKTOP, toyTour(false)),
  scenario("far-phone", PHONE, toyTour(true)),
]);
await Promise.all([
  scenario("street-desktop", DESKTOP, streetTour(false)),
  scenario("street-phone", PHONE, streetTour(true)),
]);
await Promise.all([
  scenario("time-desktop", DESKTOP, timeTour),
  scenario("browse-desktop", DESKTOP, browseTour),
  scenario("browse-phone", PHONE, browseTour),
]);
await Promise.all([
  scenario("tablet", { viewport: { width: 900, height: 700 } }, async ({ page, shot }) => { await page.goto(base); await mapReady(page); await shot("home"); }),
  scenario("no-webgl", DESKTOP, noWebgl),
  scenario("no-script", { ...PHONE, javaScriptEnabled: false }, noScript),
]);
await browser.close();
console.log(failures ? `${failures} problems` : "All good");
process.exitCode = failures ? 1 : 0;
