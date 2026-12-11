// Reads building and structure items located in New York City from Wikidata (free, CC0) through the public
// SPARQL endpoint. One query at a time, with a short pause between them, a descriptive User-Agent and retries
// that honour Retry-After. Wikidata's endpoint kills any query that runs over 60 seconds, so the work is split
// into small queries on purpose: a spatial box, then lookups for a few hundred items at a time.
const endpoint = "https://query.wikidata.org/sparql";
const userAgent = "SkyInfoLine-ingest/1.0 (non-commercial NYC architecture catalog; https://skyinfoline.dcldev.com)";
const pause = 1500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let last = 0;
export async function sparql(query, label = "query") {
  for (let attempt = 0; attempt < 6; attempt++) {
    const wait = last + pause - Date.now();
    if (wait > 0) await sleep(wait);
    let retryAfter = 0;
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "User-Agent": userAgent, Accept: "application/sparql-results+json", "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ query }),
      });
      last = Date.now();
      if (res.ok) return (await res.json()).results.bindings;
      if (res.status === 429 || res.status === 503) retryAfter = Number(res.headers.get("retry-after")) * 1000 || 0;
      else if (res.status < 500) throw new Error(`${label}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    } catch (error) {
      last = Date.now();
      if (/HTTP 4/.test(String(error.message))) throw error;
    }
    await sleep(retryAfter || 5000 * (attempt + 1));
  }
  throw new Error(`${label}: failed after retries`);
}

export const qid = (uri) => uri.slice(uri.lastIndexOf("/") + 1);
const values = (ids) => ids.map((id) => `wd:${id}`).join(" ");
const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));

// A box that covers the five boroughs with a margin; items outside the city (New Jersey, Nassau) are dropped
// afterwards by their "located in" chain.
const box = { sw: "Point(-74.27 40.49)", ne: "Point(-73.69 40.92)" };
const root = "Q60"; // New York City
const structure = "Q811979"; // architectural structure (building is a subclass of it)

// Which of `ids` reach `target` by following `prop` upward (subclass of, located in...). One cheap query per
// level of the hierarchy instead of one expensive transitive query, which Wikidata would time out.
async function reaching(ids, prop, target, label) {
  const parents = new Map();
  let level = [...new Set(ids)];
  while (level.length) {
    const next = new Set();
    for (const part of chunks(level, 500)) {
      for (const id of part) parents.set(id, []);
      for (const r of await sparql(`SELECT ?c ?p WHERE { VALUES ?c { ${values(part)} } ?c wdt:${prop} ?p }`, `${label} parents`)) {
        const c = qid(r.c.value), p = qid(r.p.value);
        parents.get(c).push(p);
        if (!parents.has(p)) next.add(p);
      }
    }
    level = [...next].filter((id) => !parents.has(id));
  }
  const memo = new Map();
  const reaches = (id, seen = new Set()) => {
    if (id === target) return true;
    if (memo.has(id)) return memo.get(id);
    if (seen.has(id)) return false;
    seen.add(id);
    const ok = (parents.get(id) ?? []).some((p) => reaches(p, seen));
    memo.set(id, ok);
    return ok;
  };
  return new Set(ids.filter((id) => reaches(id)));
}

const num = (v) => (v === "" || v == null ? null : Number(v));
const list = (v) => (v ? v.split("|") : []);
// "2001-01-01T00:00:00Z@11" -> { date: "2001-01-01", precision: "day" } (Wikidata precision 9 = year, 10 = month, 11 = day)
const when = (v) => {
  const [stamp, precision] = v.split("@");
  const m = /^(-?\d{4,})-(\d\d)-(\d\d)/.exec(stamp);
  if (!m) return null;
  const p = Number(precision);
  const date = p >= 11 ? `${m[1]}-${m[2]}-${m[3]}` : p === 10 ? `${m[1]}-${m[2]}` : p === 9 ? m[1] : null;
  return date ? { date, precision: p >= 11 ? "day" : p === 10 ? "month" : "year" } : null;
};
const dates = (v) => list(v).map(when).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));

// Turns one row of the details query into the slim record that is stored.
function slim(id, r, classLabels) {
  const v = (k) => r[k]?.value ?? "";
  const point = list(v("points"))[0]?.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
  const architects = list(v("architects")).map((a) => { const [uri, ...label] = a.split("~"); return { qid: qid(uri), label: label.join("~") || null }; });
  const wikipedia = v("article") ? decodeURIComponent(v("article").replace(/^https:\/\/en\.wikipedia\.org\/wiki\//, "")).replace(/_/g, " ") : null;
  const row = {
    qid: id,
    label: v("label") || null,
    classes: list(v("classes")).map((c) => ({ qid: qid(c), label: classLabels.get(qid(c)) ?? null })).sort((a, b) => a.qid.localeCompare(b.qid)),
    architects: architects.sort((a, b) => a.qid.localeCompare(b.qid)),
    inception: dates(v("inceptions"))[0] ?? null,
    opened: dates(v("openings"))[0] ?? null,
    demolished: dates(v("ends"))[0] ?? null,
    bin: list(v("bins")).sort(),
    nrhp: list(v("nrhps")).sort(),
    lpc_id: list(v("lpcs")).sort(),
    point: point ? { lon: Number(point[1]), lat: Number(point[2]) } : null,
    height_m: num(list(v("heights"))[0]),
    floors: num(list(v("floors"))[0]),
    image: list(v("images")).map((u) => decodeURIComponent(u.replace(/^.*\/Special:FilePath\//, ""))).sort()[0] ?? null,
    commons_category: list(v("categories")).sort()[0] ?? null,
    sitelinks: num(v("sitelinks")) ?? 0,
    wikipedia,
  };
  // Drop empty values so unchanged items hash the same however Wikidata orders them.
  return Object.fromEntries(Object.entries(row).filter(([, x]) => x !== null && !(Array.isArray(x) && !x.length)));
}

// Yields pages of slim records for every building or structure in the five boroughs.
// Properties read: P31 instance of, P84 architect, P571 inception, P1619 date of official opening,
// P576 dissolved or demolished, P6082 NYC BIN, P649 NRHP reference number, P4273 LPC ID, P625 coordinates,
// P2048 height, P1101 floors above ground, P18 image, P373 Commons category, plus the sitelink count.
export async function* fetchWikidataNyc({ log = () => {} } = {}) {
  // 1. Candidates: everything with coordinates inside the box, plus everything that carries a BIN.
  const found = new Map(); // qid -> Set of class ids
  const add = (rows) => { for (const r of rows) { const id = qid(r.i.value); const cs = found.get(id) ?? found.set(id, new Set()).get(id); if (r.c) cs.add(qid(r.c.value)); } };
  add(await sparql(`SELECT ?i ?c WHERE { SERVICE wikibase:box { ?i wdt:P625 ?pt . bd:serviceParam wikibase:cornerSouthWest "${box.sw}"^^geo:wktLiteral . bd:serviceParam wikibase:cornerNorthEast "${box.ne}"^^geo:wktLiteral } OPTIONAL { ?i wdt:P31 ?c } }`, "box"));
  const withBin = new Set();
  const binRows = await sparql(`SELECT ?i ?c WHERE { ?i wdt:P6082 ?b OPTIONAL { ?i wdt:P31 ?c } }`, "bin");
  add(binRows);
  for (const r of binRows) withBin.add(qid(r.i.value));
  log(`candidates (coordinates in the box, or a BIN): ${found.size}`);

  // 2. Keep those whose class is a building or structure (the class, or anything it is a subclass of).
  const classes = [...new Set([...found.values()].flatMap((s) => [...s]))];
  const structural = await reaching(classes, "P279", structure, "classes");
  log(`classes: ${classes.length}, of which a kind of structure: ${structural.size}`);
  const typed = [...found].filter(([id, cs]) => withBin.has(id) || [...cs].some((c) => structural.has(c))).map(([id]) => id);

  // 3. Keep those in New York City: a BIN says so; otherwise the "located in" chain must reach the city.
  const places = new Map(); // item -> direct places
  for (const part of chunks(typed, 500)) {
    for (const r of await sparql(`SELECT ?i ?x WHERE { VALUES ?i { ${values(part)} } ?i wdt:P131 ?x }`, "places")) {
      const id = qid(r.i.value);
      (places.get(id) ?? places.set(id, []).get(id)).push(qid(r.x.value));
    }
  }
  const inNyc = await reaching([...new Set([...places.values()].flat())], "P131", root, "places");
  const keep = typed.filter((id) => withBin.has(id) || (places.get(id) ?? []).some((x) => inNyc.has(x) || x === root)).sort();
  log(`building or structure: ${typed.length}; kept as in New York City (by BIN or located-in chain): ${keep.length}; dropped: ${typed.length - keep.length}`);

  // 4. Names for the classes in use.
  const used = [...new Set(keep.flatMap((id) => [...found.get(id)]))];
  const classLabels = new Map();
  for (const part of chunks(used, 500)) {
    for (const r of await sparql(`SELECT ?c ?l WHERE { VALUES ?c { ${values(part)} } ?c rdfs:label ?l FILTER(LANG(?l) = "en") }`, "class labels")) classLabels.set(qid(r.c.value), r.l.value);
  }

  // 5. Details, a few hundred items at a time. Multi-valued properties are folded into one text each.
  for (const part of chunks(keep, 200)) {
    const rows = await sparql(`
SELECT ?i (SAMPLE(?lab) AS ?label) (SAMPLE(?sl) AS ?sitelinks) (SAMPLE(?art) AS ?article)
  (GROUP_CONCAT(DISTINCT STR(?cls); separator="|") AS ?classes)
  (GROUP_CONCAT(DISTINCT CONCAT(STR(?arch), "~", COALESCE(?archLab, "")); separator="|") AS ?architects)
  (GROUP_CONCAT(DISTINCT CONCAT(STR(?inc), "@", STR(?incp)); separator="|") AS ?inceptions)
  (GROUP_CONCAT(DISTINCT CONCAT(STR(?opn), "@", STR(?opnp)); separator="|") AS ?openings)
  (GROUP_CONCAT(DISTINCT CONCAT(STR(?end), "@", STR(?endp)); separator="|") AS ?ends)
  (GROUP_CONCAT(DISTINCT STR(?bin); separator="|") AS ?bins)
  (GROUP_CONCAT(DISTINCT STR(?nrhp); separator="|") AS ?nrhps)
  (GROUP_CONCAT(DISTINCT STR(?lpc); separator="|") AS ?lpcs)
  (GROUP_CONCAT(DISTINCT STR(?pt); separator="|") AS ?points)
  (GROUP_CONCAT(DISTINCT STR(?h); separator="|") AS ?heights)
  (GROUP_CONCAT(DISTINCT STR(?fl); separator="|") AS ?floors)
  (GROUP_CONCAT(DISTINCT STR(?img); separator="|") AS ?images)
  (GROUP_CONCAT(DISTINCT STR(?cat); separator="|") AS ?categories)
WHERE {
  VALUES ?i { ${values(part)} }
  OPTIONAL { ?i rdfs:label ?lab FILTER(LANG(?lab) = "en") }
  OPTIONAL { ?i wikibase:sitelinks ?sl }
  OPTIONAL { ?art schema:about ?i ; schema:isPartOf <https://en.wikipedia.org/> }
  OPTIONAL { ?i wdt:P31 ?cls }
  OPTIONAL { ?i wdt:P84 ?arch OPTIONAL { ?arch rdfs:label ?archLab FILTER(LANG(?archLab) = "en") } }
  OPTIONAL { ?i p:P571/psv:P571 [ wikibase:timeValue ?inc ; wikibase:timePrecision ?incp ] }
  OPTIONAL { ?i p:P1619/psv:P1619 [ wikibase:timeValue ?opn ; wikibase:timePrecision ?opnp ] }
  OPTIONAL { ?i p:P576/psv:P576 [ wikibase:timeValue ?end ; wikibase:timePrecision ?endp ] }
  OPTIONAL { ?i wdt:P6082 ?bin }
  OPTIONAL { ?i wdt:P649 ?nrhp }
  OPTIONAL { ?i wdt:P4273 ?lpc }
  OPTIONAL { ?i wdt:P625 ?pt }
  OPTIONAL { ?i p:P2048/psn:P2048/wikibase:quantityAmount ?h }
  OPTIONAL { ?i wdt:P1101 ?fl }
  OPTIONAL { ?i wdt:P18 ?img }
  OPTIONAL { ?i wdt:P373 ?cat }
} GROUP BY ?i`, "details");
    yield rows.map((r) => slim(qid(r.i.value), r, classLabels));
  }
}
