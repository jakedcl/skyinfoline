#!/usr/bin/env python3
"""Publish the Commons image that Wikidata links (P18) for promoted buildings.

Resumable and idempotent. Needs env: NEON_DATABASE_URL (owner), R2_ACCESS_KEY_ID,
R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_ENDPOINT. Never prints secrets.

  python3 scripts/wikidata-photos.py --work DIR [--limit N] [--batch promote-2026-12]

Progress is kept in DIR/progress.jsonl (one line per building, last line wins) and
DIR/meta.json (cached Commons metadata). Buildings that already have a photo are skipped.
"""
import argparse, html, io, json, os, re, sys, time, urllib.parse, urllib.request, urllib.error
import boto3
from PIL import Image, ImageOps

UA = "SkyInfoLineBot/1.0 (non-commercial NYC architecture catalog)"
PUBLIC = "https://pub-920cfb4b1ff140e38ca8a9c064f7d1f5.r2.dev"
REVIEWER = "claude (delegated by Jake)"
CHANGES = "Resized to max 1200 px, converted to WebP, metadata stripped"
FREE = re.compile(r"^(CC0|CC[- ]BY(-SA)?[- ]\d|Public domain|PD[- ]|PD$|GFDL$|GFDL[- ]|FAL$|Free Art|Copyrighted free use|Attribution|No restrictions)", re.I)
BAD_NAME = re.compile(r"\b(interior|interiors|inside|lobby|plan|plans|floorplan|map|maps|logo|aerial|model|engraving|lithograph|drawing|diagram|sketch|rendering|render|blueprint|elevation|plaque|sign|flag|seal|emblem|icon|locator|location|detail|window|altar|organ|ceiling|staircase|stair|skyline|panorama|panoramic|poster|postcard|cutaway|section|letter|nypl|document|certificate|newspaper|advertisement|ad|ticket|stamp|coin|painting|pavilion model|view from|from the empire|night)\b", re.I)
BAD_CAT = re.compile(r"(^|\b)(Interiors? of|Maps? of|Floor plans?|Plans? of|Logos? of|Drawings? of|Models? of|Engravings? of|Architectural drawings|Diagrams? of|Blueprints?)\b", re.I)


def neon():
    url = os.environ["NEON_DATABASE_URL"]
    host = urllib.parse.urlparse(re.sub(r"^postgres(ql)?:", "https:", url)).hostname
    def sql(q, params=()):
        body = json.dumps({"query": q, "params": list(params)}).encode()
        for a in range(5):
            req = urllib.request.Request(f"https://{host}/sql", body, {"Neon-Connection-String": url, "Content-Type": "application/json"})
            try:
                return json.load(urllib.request.urlopen(req, timeout=60))["rows"]
            except urllib.error.HTTPError as e:
                t = e.read().decode()
                if e.code >= 500 or e.code == 429:
                    time.sleep(1.5 * (a + 1)); continue
                raise RuntimeError(re.sub(r"npg_[A-Za-z0-9]+", "***", f"SQL {e.code}: {t[:500]}"))
            except Exception:
                time.sleep(1.5 * (a + 1))
        raise RuntimeError("SQL failed after retries")
    return sql


def get(url, params=None, binary=False, attempts=6):
    if params:
        url += "?" + urllib.parse.urlencode(params)
    for a in range(attempts):
        time.sleep(2.0)
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=90)
            d = r.read()
            return d if binary else json.loads(d)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504):
                if attempts == 1:
                    return "throttled" if e.code == 429 else None
                ra = e.headers.get("Retry-After")
                print(f"  http {e.code}, retry-after={ra}, attempt {a}", flush=True)
                time.sleep(min(int(ra) + 5 if ra and ra.isdigit() else 5 * 2 ** a, 900)); continue
            if binary: return None
            raise
        except Exception:
            time.sleep(5 * (a + 1))
    return None


def get_image(ii):
    """Bytes of an image no wider than needed. Originals on upload.wikimedia.org are throttled harder than
    thumbnails, so prefer a 1280 px thumbnail; for smaller originals try the original once, then the 960 px
    thumbnail. Returns bytes, 'throttled' (try again later) or None."""
    w = ii.get("width", 0)
    if w > 1280:
        return get(ii["thumburl"], binary=True, attempts=3)
    d = get(ii["url"].split("?")[0], binary=True, attempts=1)
    if d == "throttled" and w > 960:
        u = re.sub(r"(wikipedia/commons)/([0-9a-f]/[0-9a-f]{2})/([^/]+)$", lambda x: f"{x[1]}/thumb/{x[2]}/{x[3]}/960px-{x[3]}", ii["url"].split("?")[0])
        d = get(u, binary=True, attempts=2)
    return d


def strip(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s or ""))).strip()


def fetch_meta(files, cache_path):
    cache = json.load(open(cache_path)) if os.path.exists(cache_path) else {}
    todo = [f for f in files if f not in cache]
    for i in range(0, len(todo), 40):
        chunk = todo[i:i + 40]
        j = get("https://commons.wikimedia.org/w/api.php", {
            "action": "query", "format": "json", "redirects": 1, "titles": "|".join("File:" + f for f in chunk),
            "prop": "imageinfo|categories", "iiprop": "url|size|extmetadata|mime", "iiurlwidth": 1280, "cllimit": "max"})
        q = j["query"]
        alias = {}
        for n in q.get("normalized", []): alias[n["from"]] = n["to"]
        for r in q.get("redirects", []): alias[r["from"]] = r["to"]
        pages = {p["title"]: p for p in q["pages"].values()}
        for f in chunk:
            t = "File:" + f
            for _ in range(3):
                t = alias.get(t, t)
            p = pages.get(t)
            if not p or "imageinfo" not in p:
                cache[f] = {"missing": True}; continue
            ii = p["imageinfo"][0]
            cache[f] = {"title": p["title"], "ii": ii, "cats": [c["title"] for c in p.get("categories", [])]}
        json.dump(cache, open(cache_path, "w"))
        # categories may be continued for files with many; ignore (best effort)
    return cache


def parse_date(s):
    s = strip(s)
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})\b", s)
    if m and 1 <= int(m[2]) <= 12 and 1 <= int(m[3]) <= 31:
        d = f"{m[1]}-{m[2]}-{m[3]}"; return {"start": d, "end": d, "precision": "day", "approximate": False}
    m = re.match(r"^(\d{4})-(\d{2})$", s)
    if m and 1 <= int(m[2]) <= 12:
        d = f"{m[1]}-{m[2]}"; return {"start": d, "end": d, "precision": "month", "approximate": False}
    m = re.match(r"^(\d{4})$", s)
    if m and 1800 <= int(m[1]) <= 2030:
        return {"start": m[1], "end": m[1], "precision": "year", "approximate": False}
    return None


def slug(s, n=60):
    s = re.sub(r"\.[A-Za-z]+$", "", s)
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:n].strip("-") or "photo"


def screen(f, m):
    """Returns (ok, reason, info)."""
    if m.get("missing"): return False, "missing_on_commons", None
    ii = m["ii"]; em = ii.get("extmetadata", {})
    lic = strip(em.get("LicenseShortName", {}).get("value", ""))
    if not lic or not FREE.match(lic) or re.search(r"\b(NC|ND)\b", lic) or em.get("NonFree", {}).get("value") == "true":
        return False, "licence", lic
    if ii.get("mime") not in ("image/jpeg", "image/png", "image/webp"): return False, "mime", ii.get("mime")
    w, h = ii.get("width", 0), ii.get("height", 0)
    if w < 600 or h < 400 or max(w, h) / max(1, min(w, h)) > 4: return False, "size", f"{w}x{h}"
    stem = re.sub(r"\.[A-Za-z]+$", "", f).replace("_", " ")
    mm = BAD_NAME.search(stem)
    if mm: return False, "keyword_filename", mm[0]
    for c in m["cats"]:
        mm = BAD_CAT.search(c.replace("Category:", ""))
        if mm: return False, "keyword_category", c
    return True, "ok", lic


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True); ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--batch", default="promote-2026-12")
    a = ap.parse_args()
    os.makedirs(a.work, exist_ok=True)
    sql = neon()
    s3 = boto3.client("s3", endpoint_url=os.environ["R2_ENDPOINT"], aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
                      aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"], region_name="auto")
    bucket = os.environ["R2_BUCKET"]
    prog_path = os.path.join(a.work, "progress.jsonl")
    prog = {}
    if os.path.exists(prog_path):
        for line in open(prog_path):
            r = json.loads(line); prog[r["building_id"]] = r
    def record(bid, status, **kw):
        r = {"building_id": bid, "status": status, **kw}; prog[bid] = r
        open(prog_path, "a").write(json.dumps(r) + "\n")

    rows = sql("""select p.building_id, w.data->>'qid' qid, w.data->>'image' image, w.data->>'label' wlabel, b.name
      from catalog.promoted_buildings p
      join catalog.buildings b on b.id = p.building_id
      join catalog.official_facts f on f.building_id = p.building_id and f.field = 'wikidata_qid'
      join raw.rows w on w.source = 'wikidata_nyc' and w.data->>'qid' = (f.value #>> '{}')
      where p.batch = $1 and w.data->>'image' is not null
        and not exists (select 1 from catalog.photos ph where ph.building_id = p.building_id)
      order by p.building_id""", [a.batch])
    todo = [r for r in rows if prog.get(r["building_id"], {}).get("status") not in ("published", "skipped")]
    if a.limit:
        # limit counts buildings processed in total (published or skipped) across runs
        done = sum(1 for v in prog.values() if v["status"] in ("published", "skipped"))
        todo = todo[:max(0, a.limit - done)]
    print(f"{len(rows)} buildings with P18 and no photo; {len(todo)} to process now", flush=True)
    if not todo: return
    meta = fetch_meta(sorted({r["image"] for r in todo}), os.path.join(a.work, "meta.json"))
    run_id = None
    rp = os.path.join(a.work, "run_id.txt")
    if os.path.exists(rp): run_id = int(open(rp).read())
    else:
        run_id = int(sql("insert into catalog.agent_runs (agent, model, purpose) values ($1,$2,$3) returning id",
            ["wikidata-p18-photos", "none (script, no vision)", "Publish the Wikidata P18 Commons image for promoted buildings"])[0]["id"])
        open(rp, "w").write(str(run_id))

    for n, r in enumerate(todo, 1):
        bid, f = r["building_id"], r["image"]
        try:
            ok, reason, info = screen(f, meta[f])
            if not ok:
                record(bid, "skipped", reason=reason, info=info, file=f); print(n, bid, "skip", reason, info, flush=True); continue
            m = meta[f]; ii = m["ii"]; em = ii["extmetadata"]
            page = "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(m["title"].replace(" ", "_"), safe=":_(),!'~-.")
            key = f"building-photos/{bid}/{slug(f)}.webp"
            st = prog.get(bid, {})
            exists = False
            try:
                s3.head_object(Bucket=bucket, Key=key); exists = True
            except Exception as e:
                if getattr(e, "response", {}).get("Error", {}).get("Code") not in ("404", "NoSuchKey", "NotFound"): raise
            webp = None
            if exists and st.get("uploaded") != key:
                record(bid, "skipped", reason="r2_key_exists", file=f); print(n, bid, "skip key exists", flush=True); continue
            if not exists:
                data = get_image(ii)
                if data == "throttled":
                    record(bid, "deferred", reason="download_throttled", file=f); print(n, bid, "deferred (throttled)", flush=True); time.sleep(30); continue
                if not data:
                    record(bid, "skipped", reason="download_failed", file=f); print(n, bid, "skip download", flush=True); continue
                im = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
                im = im.convert("RGB") if im.mode not in ("RGB",) else im
                im.thumbnail((1200, 1200), Image.LANCZOS)
                buf = io.BytesIO(); im.save(buf, "WEBP", quality=80, method=6)  # no exif/icc passed: metadata stripped
                webp = buf.getvalue(); W, H = im.size
                s3.put_object(Bucket=bucket, Key=key, Body=webp, ContentType="image/webp",
                              CacheControl="public, max-age=31536000, immutable")
                record(bid, "uploaded", uploaded=key, width=W, height=H, bytes=len(webp), file=f)
            else:
                W, H = st["width"], st["height"]
            label = r["wlabel"] or r["name"]
            creator = strip(em.get("Artist", {}).get("value", "")) or None
            lic = strip(em["LicenseShortName"]["value"])
            lurl = strip(em.get("LicenseUrl", {}).get("value", "")) or (page + "#Licensing")
            desc = strip(em.get("ImageDescription", {}).get("value", ""))
            title = (desc if 0 < len(desc) <= 140 else "") or re.sub(r"\.[A-Za-z]+$", "", f).replace("_", " ")
            date = parse_date(em.get("DateTimeOriginal", {}).get("value", ""))
            photo = {"url": page, "title": title, "creator": creator, "credit": "Wikimedia Commons", "rights": lic,
                     "license_url": lurl, "depicted_date": date, "path": f"{PUBLIC}/{key}", "width": W, "height": H,
                     "alt": f"Photograph of {label}", "caption": f"{label}. Image linked from the building's Wikidata item (P18).",
                     "changes": CHANGES}
            basis = f"Wikidata P18 of item {r['qid']}, whose BIN equals the building BIN"
            cid = sql("""insert into catalog.photo_candidates (run_id, building_id, source_url, file_title, creator, license, license_url,
                         depicted_date, identity_basis, verdict, reason) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'ok',$10)
                         on conflict (building_id, source_url) do update set verdict = catalog.photo_candidates.verdict
                         returning id, status""",
                      [run_id, bid, page, m["title"], creator, lic, lurl, date["start"] if date else None, basis,
                       "Wikidata-linked exterior image; passed licence, mime, size and filename/category screens"])[0]
            if cid["status"] != "published":
                sql("select catalog.publish_photo($1::bigint, $2, $3::jsonb, 0)", [cid["id"], REVIEWER, json.dumps(photo)])
            record(bid, "published", candidate=cid["id"], key=key, file=f, bytes=(len(webp) if webp else st.get("bytes")), width=W, height=H)
            print(n, bid, "published", f, flush=True)
        except Exception as e:
            msg = re.sub(r"(npg_|[A-Za-z0-9/+]{30,})[A-Za-z0-9]*", "***", str(e))[:300]
            record(bid, "error", error=msg, file=f); print(n, bid, "ERROR", msg, flush=True)

if __name__ == "__main__":
    main()
