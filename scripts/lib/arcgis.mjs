// Reads an ArcGIS REST feature layer (the kind the National Park Service publishes), page by page.
// Public data, no login. It exposes the same three calls as scripts/lib/socrata.mjs (datasetInfo, totalRows,
// pages) so scripts/ingest.mjs can use either: a source config with a `provider` uses it instead of Socrata.
// NOTE: another branch (source-wikidata) adds a generic `fetch` async-generator option to ingest.mjs; the two
// should be reconciled into one mechanism (see docs/DATABASE.md).
// Browser-like headers: the NPS layer has returned HTTP 403 to GitHub Actions runners for the old script User-Agent.
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const HEADERS = { "User-Agent": UA, Accept: "application/json" };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, params, label) {
  const body = new URLSearchParams({ ...params, f: "json" });
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch(`${url}?${body}`, { headers: HEADERS });
      if (res.ok) {
        const json = await res.json();
        if (!json.error) return json;
        if (json.error.code && json.error.code < 500) throw new Error(`${label}: HTTP 4${json.error.code} ${json.error.message}`);
      } else if (res.status !== 429 && res.status < 500) throw new Error(`${label}: HTTP ${res.status}`);
    } catch (error) {
      if (attempt === 5 || /HTTP 4/.test(String(error.message))) throw error;
    }
    await pause(2000 * (attempt + 1));
  }
  throw new Error(`${label}: failed after retries`);
}

// Returns a provider for one layer. `layer` is the layer URL (ending in /MapServer/0 or /FeatureServer/0).
export function arcgisProvider({ layer, editField }) {
  const where = (w) => w || "1=1";
  return {
    async datasetInfo(_id, w) {
      const meta = await getJson(layer, {}, "layer metadata");
      // The layer reports no update time, so the newest edit date among the loaded rows stands in for it.
      let updatedAt = null;
      if (editField) {
        const stats = await getJson(`${layer}/query`, {
          where: where(w),
          outStatistics: JSON.stringify([{ statisticType: "max", onStatisticField: editField, outStatisticFieldName: "m" }]),
        }, "layer stats");
        const ms = stats.features?.[0]?.attributes?.m;
        updatedAt = ms ? new Date(ms).toISOString() : null;
      }
      return { id: layer, name: meta.name, updatedAt, license: "US Government work (National Park Service), public domain" };
    },
    async totalRows(_id, w) {
      return (await getJson(`${layer}/query`, { where: where(w), returnCountOnly: "true" }, "count")).count;
    },
    // Yields arrays of flat rows: the attributes plus lon/lat from the point geometry.
    async *pages(_id, { where: w, limit = Infinity, pageSize = 1000 } = {}) {
      let offset = 0;
      while (offset < limit) {
        const res = await getJson(`${layer}/query`, {
          where: where(w), outFields: "*", outSR: "4326", orderByFields: "OBJECTID",
          resultOffset: String(offset), resultRecordCount: String(Math.min(pageSize, limit - offset)),
        }, `page @${offset}`);
        const rows = (res.features ?? []).map((f) => ({ ...f.attributes, lon: f.geometry?.x ?? null, lat: f.geometry?.y ?? null }));
        if (!rows.length) return;
        yield rows;
        offset += rows.length;
        if (rows.length < pageSize && !res.exceededTransferLimit) return;
        await pause(500); // polite: one request every half second
      }
    },
  };
}
