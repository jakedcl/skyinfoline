// Reads a whole NYC Open Data (Socrata) dataset, page by page. Public data, no login needed; an optional
// free app token (SOCRATA_APP_TOKEN) raises the rate limit.
const base = "https://data.cityofnewyork.us";

async function getJson(url, label) {
  const headers = process.env.SOCRATA_APP_TOKEN ? { "X-App-Token": process.env.SOCRATA_APP_TOKEN } : {};
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch(url, { headers });
      if (res.ok) return await res.json(); // await, so a connection dropped mid-body is retried too
      if (res.status !== 429 && res.status < 500) throw new Error(`${label}: HTTP ${res.status}`);
    } catch (error) {
      if (attempt === 5 || /HTTP 4/.test(String(error.message))) throw error;
    }
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
  throw new Error(`${label}: failed after retries`);
}

export async function datasetInfo(id) {
  const view = await getJson(`${base}/api/views/${id}.json`, `metadata ${id}`);
  return {
    id,
    name: view.name,
    updatedAt: view.rowsUpdatedAt ? new Date(view.rowsUpdatedAt * 1000).toISOString() : null,
    license: view.license?.name ?? null,
  };
}

export async function totalRows(id, where) {
  const q = new URLSearchParams({ $select: "count(*)" });
  if (where) q.set("$where", where);
  const [row] = await getJson(`${base}/resource/${id}.json?${q}`, `count ${id}`);
  return Number(row.count);
}

// Yields arrays of rows, ordered by Socrata's stable internal id so pages never overlap.
export async function* pages(id, { where, select, pageSize = 20000, limit = Infinity } = {}) {
  let offset = 0;
  while (offset < limit) {
    const q = new URLSearchParams({ $order: ":id", $limit: String(Math.min(pageSize, limit - offset)), $offset: String(offset) });
    if (where) q.set("$where", where);
    if (select) q.set("$select", select);
    const rows = await getJson(`${base}/resource/${id}.json?${q}`, `page ${id}@${offset}`);
    if (!rows.length) return;
    yield rows;
    offset += rows.length;
    if (rows.length < pageSize) return;
  }
}
