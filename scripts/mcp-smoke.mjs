#!/usr/bin/env node
// End-to-end check of the read-only SkyInfoLine MCP endpoint.
// Usage: node scripts/mcp-smoke.mjs [baseUrl]
// Env: MCP_URL, VERCEL_AUTOMATION_BYPASS_SECRET (sent as x-vercel-protection-bypass; never printed)

import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const SITE = "https://skyinfoline.dcldev.com";
const WOOLWORTH = "nyc-82536d53-eb1f-55cb-9adc-737954acf714";
const CHRYSLER = "nyc-86fdfbd6-c018-5e60-8992-539ab94b9b20";
const EMPIRE = "nyc-dec828ec-dc99-5f57-9dac-7e702766d997";
const EXPECTED_TOOLS = [
  "search_buildings",
  "get_building",
  "buildings_near",
  "best_viewing_spots",
  "catalog_gaps",
];

const rawBase = process.argv[2] || process.env.MCP_URL || "http://localhost:3000";
const endpoint = rawBase.replace(/\/$/, "").endsWith("/api/mcp")
  ? rawBase.replace(/\/$/, "")
  : `${rawBase.replace(/\/$/, "")}/api/mcp`;

const headers = {};
if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) {
  headers["x-vercel-protection-bypass"] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
}

let failed = 0;
const timings = [];

function pass(step, reason) {
  console.log(`PASS  ${step}  ${reason}`);
}
function fail(step, reason) {
  failed += 1;
  console.log(`FAIL  ${step}  ${reason}`);
}

function payload(result) {
  if (result?.structuredContent && typeof result.structuredContent === "object") {
    return result.structuredContent;
  }
  const text = result?.content?.find((block) => block.type === "text")?.text;
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { text };
  }
}

async function timed(name, fn) {
  const start = performance.now();
  try {
    return await fn();
  } finally {
    timings.push({ name, ms: performance.now() - start });
  }
}

async function callTool(client, name, args) {
  return timed(name, () => client.callTool({ name, arguments: args }));
}

function checkBuilding(step, detail, id, year) {
  if (!detail || detail.id !== id) {
    fail(step, `expected id ${id}, got ${detail?.id ?? "nothing"}`);
    return;
  }
  if (detail.name == null || String(detail.name).length === 0) {
    fail(step, "missing name");
    return;
  }
  if (detail.url !== `${SITE}/buildings/${id}`) {
    fail(step, `url ${detail.url}`);
    return;
  }
  if (String(detail.year) !== String(year) && !String(detail.year ?? "").includes(String(year))) {
    fail(step, `year ${detail.year}, expected ${year}`);
    return;
  }
  if (!(detail.photo_count >= 1)) {
    fail(step, `photo_count ${detail.photo_count}`);
    return;
  }
  const photos = detail.photos ?? [];
  if (!photos.length || photos.some((photo) => !photo.license || !photo.attribution)) {
    fail(step, "a photo is missing license or attribution");
    return;
  }
  if (!(detail.sources?.length >= 1)) {
    fail(step, "no sources");
    return;
  }
  pass(step, `${detail.name} (${detail.year}), ${detail.photo_count} photo(s), ${detail.sources.length} source(s)`);
}

const started = performance.now();
const client = new Client({ name: "skyinfoline-smoke", version: "1.0.0" });
const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
  requestInit: { headers },
});

try {
  await timed("connect", () => client.connect(transport));
  const version = client.getServerVersion();
  if (version?.name && version?.version) {
    pass("1 connect", `${version.name} ${version.version}`);
  } else {
    fail("1 connect", "server did not report a name and version");
  }

  const { tools } = await timed("listTools", () => client.listTools());
  const toolNames = tools.map((tool) => tool.name).sort();
  const expected = [...EXPECTED_TOOLS].sort();
  if (toolNames.length === expected.length && expected.every((name, i) => toolNames[i] === name)) {
    pass("2 listTools", toolNames.join(", "));
  } else {
    fail("2 listTools", `got ${toolNames.join(", ") || "(none)"}`);
  }

  const { resources } = await timed("listResources", () => client.listResources());
  if (resources.some((resource) => resource.uri === "skyinfoline://catalog/info")) {
    pass("2 listResources", "skyinfoline://catalog/info");
  } else {
    fail("2 listResources", `got ${(resources.map((resource) => resource.uri).join(", ") || "(none)")}`);
  }

  const woolworthSearch = payload(await callTool(client, "search_buildings", {
    query: "Woolworth Building",
    limit: 3,
  }));
  if (woolworthSearch?.results?.[0]?.id === WOOLWORTH) {
    pass("3 search Woolworth", woolworthSearch.results[0].id);
  } else {
    fail("3 search Woolworth", `first id ${woolworthSearch?.results?.[0]?.id ?? "none"}`);
  }

  const vanAlen = payload(await callTool(client, "search_buildings", { architect: "van alen" }));
  if (vanAlen?.results?.some((row) => row.id === CHRYSLER)) {
    pass("4 architect van alen", "includes Chrysler Building");
  } else {
    fail("4 architect van alen", "Chrysler id missing");
  }

  const artDeco = payload(await callTool(client, "search_buildings", {
    style: "art deco",
    borough: "Manhattan",
    limit: 25,
  }));
  if (artDeco?.total > 0) {
    pass("4 style art deco", `total ${artDeco.total}`);
  } else {
    fail("4 style art deco", `total ${artDeco?.total ?? "none"}`);
  }

  const buildings = [
    ["5 Woolworth", WOOLWORTH, "1913"],
    ["5 Chrysler", CHRYSLER, "1930"],
    ["5 Empire State", EMPIRE, "1931"],
  ];
  for (const [step, id, year] of buildings) {
    const result = await callTool(client, "get_building", { id });
    if (result.isError) {
      fail(step, payload(result)?.text || "isError");
      continue;
    }
    checkBuilding(step, payload(result), id, year);
  }

  const byUrl = await callTool(client, "get_building", {
    id: `${SITE}/buildings/${EMPIRE}`,
  });
  const esb = payload(byUrl);
  if (!byUrl.isError && esb?.id === EMPIRE) {
    pass("6 get_building URL", esb.name);
  } else {
    fail("6 get_building URL", byUrl.isError ? "isError" : `id ${esb?.id ?? "none"}`);
  }

  const near = payload(await callTool(client, "buildings_near", {
    lat: 40.71246,
    lng: -74.00814,
    radius_m: 300,
  }));
  if (near?.results?.[0]?.id === WOOLWORTH && near.results[0].distance_m < 50) {
    pass("7 buildings_near", `${near.results[0].id} at ${near.results[0].distance_m} m`);
  } else {
    fail("7 buildings_near", `first ${near?.results?.[0]?.id ?? "none"} distance ${near?.results?.[0]?.distance_m ?? "?"}`);
  }

  const spots = payload(await callTool(client, "best_viewing_spots", { landmark: "Chrysler" }));
  const chryslerSpot = spots?.results?.[0];
  if (spots?.results?.length === 1 && chryslerSpot?.building_id === CHRYSLER && chryslerSpot.spots?.length >= 1) {
    pass("8 viewing spots", `${chryslerSpot.spots.length} spot(s)`);
  } else {
    fail("8 viewing spots", `results ${spots?.results?.length ?? 0}, building_id ${chryslerSpot?.building_id ?? "none"}`);
  }

  const gaps = payload(await callTool(client, "catalog_gaps", { limit: 5 }));
  const kinds = ["year", "photo", "map_point", "map_outline"];
  if (gaps?.counts && kinds.every((kind) => typeof gaps.counts[kind] === "number") && (gaps.results?.length ?? 0) <= 5) {
    pass("9 catalog_gaps", `results ${gaps.results.length}, public_total ${gaps.public_total}`);
  } else {
    fail("9 catalog_gaps", "counts or page size wrong");
  }

  let nearBad = false;
  try {
    const badNear = await callTool(client, "buildings_near", { lat: 0, lng: 0 });
    nearBad = Boolean(badNear.isError);
  } catch {
    nearBad = true;
  }
  if (nearBad) pass("10 bad near", "rejected lat 0, lng 0");
  else fail("10 bad near", "expected an error");

  let missingBad = false;
  try {
    const missing = await callTool(client, "get_building", {
      id: "nyc-00000000-0000-0000-0000-000000000000",
    });
    missingBad = Boolean(missing.isError);
  } catch {
    missingBad = true;
  }
  if (missingBad) pass("10 missing building", "isError");
  else fail("10 missing building", "expected isError");
} catch (error) {
  fail("smoke", error instanceof Error ? error.message : String(error));
} finally {
  try {
    await client.close();
  } catch {
    // ignore close errors
  }
}

const total = performance.now() - started;
const slowest = timings.reduce((best, row) => (row.ms > best.ms ? row : best), { name: "none", ms: 0 });
console.log(`TIME  total ${total.toFixed(0)} ms; slowest ${slowest.name} ${slowest.ms.toFixed(0)} ms`);
if (failed) {
  console.log(`FAILED  ${failed} check(s)`);
  process.exit(1);
}
console.log("OK  all checks passed");
