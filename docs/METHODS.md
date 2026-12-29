# Methods: adding buildings and finding photos

One place for the working methods behind the catalog. `AGENTS.md` has the rules, `docs/PHOTOS.md` has the photo data model, and this file has the steps. Update it when a method changes.

## Sources

| Source | Use it for | Notes |
| --- | --- | --- |
| [NYC GeoSearch](https://geosearch.planninglabs.nyc/docs/) (`DCP-GEOSEARCH`) | Address to BIN (building) and BBL (tax lot) | One address can return a podium or sibling building on the same lot. Check every footprint on the lot. "Fourth Avenue" can resolve to Brooklyn; add the borough and check the BBL starts with the borough digit (1 = Manhattan). |
| [PLUTO](https://data.cityofnewyork.us/resource/64uk-42ks.json) (`DCP-PLUTO`) | Year built, floors, historic district, landmark flag | Query `bbl='<10 digits>.00000000'`. Year built is an estimate for old buildings, so write it as approximate (`~1899`). Building class is the current use, not what it was built as. |
| [Building footprints](https://data.cityofnewyork.us/resource/5zhs-2jue.json) (`OTI-FOOT`) | Outline, roof height, construction year, BIN, DOITT ID | Query by `bin` or `doitt_id`. Roof height is from the lowest ground to the main roof, so it is often lower than a "reported" height. |
| LPC data on NYC Open Data (`LPC-SITES`, `LPC-ARC`) | Landmark identity, architect, dates, style | nyc.gov itself may block automated requests; the Open Data layers work. |
| Wikipedia (`WIKI-*`, one source ID per article) | Names, aliases, completion year, reported height, architect | Cite facts; don't copy prose. The API rate-limits: send one request at a time and honor `retry-after`. |
| Skyscraper Museum Ten & Taller, CTBUH, AIA Guide | Discovery and individual facts | Normal citable sources, linked wherever cited. Don't copy their prose, captions or images wholesale. |
| NYC Municipal Archives tax photos (1940s, 1980s) | What stood on a lot then | Matched by BBL, so a photo can show a predecessor building. |

Network access to NYC Open Data and GeoSearch works from the cloud sessions. Expect occasional 503s from Open Data; retry with backoff.

## Adding or verifying a building

**The database is now the source of truth.** Steps 1–4 and 6 still apply. Steps 5 and 7–10 describe the older research-folder workflow. To add a building now, use a candidate and `accept_candidate`, as described under "How agents grow the catalog" in [DATABASE.md](DATABASE.md).

1. **Find the candidate.** Search the full research catalog by name, alias and address first. Many "missing" buildings already exist under another name, or are linked through a different footprint on the same lot.
2. **Resolve identity.** GeoSearch the address, then read PLUTO for the lot and the footprint for the BIN. Confirm the name against an independent source (LPC, Wikipedia, an agency or the architect).
3. **Check it isn't a duplicate.** If the BIN is already on an existing record, and the name and landmark designation agree, attach the new source to that record instead of creating one. For a Skyscraper Museum tile, add `tile|bin:<BIN>` to `research/ten-links.psv`. Never merge on address or overlap alone.
4. **Decide the status.**
   - Standing: the lot holds a building whose City year matches the source's era, and the footprint is unique.
   - Replaced or demolished: the City year on the lot is much later than the source's era (for the 1874–1900 museum records, after 1910).
   - Contradicted: a source says standing, but City records show a later building. Keep it off the site with a reason in `catalog/holds.json`.
   - Two source records on one footprint: don't publish both as the same building without a source that tells them apart.
5. **Write the seed rows** in the research folder (`research/`):
   - `curated.psv`: `key|name|borough|type|tier|status|status_date|date_kind|date|source_ids|tags|reason`. Use `ten:<tile>` for museum records. A `~` before the date marks it approximate.
   - `modern-footprint-links.psv`: `key|doitt_id|direct|note`. The note records the BIN, lot and check date.
   - `profile-claims.psv`: address (GeoSearch), floors, height, architect, aliases, chronology, visual identifiers.
   - `source-registry.psv`: any new source.
   - Footprints under 400 ft are not in the raw tall-building file. Add their rows (with `the_geom`) to `inputs/source/foot-curated.json` and update its checksum in `research/snapshot-manifest.json`.
6. **Keep conflicts.** When the City and another source disagree on height or year, record both values. Don't pick one.
7. **Rebuild** in a temporary folder (steps in the research folder's README), then compare against the current release: count new IDs, changed existing records and removed IDs. Expect zero removed published IDs.
8. **Regenerate the website** with `node scripts/prepare-catalog.mjs <release>` and run `npm run check`.
9. **Review** on the branch preview: search, the building page, the map pin and outline, and the 3D view for standing buildings inside its district.
10. **Hand back the research changes.** The research folder is not a repo. Give Jake the changed seed tables and the rebuilt release.

## Finding photos

### Where to look, in order
1. Wikidata P18 (image) and P373 (Commons category) for the building's Wikidata item, matched by BIN.
2. The building's own Commons category.
3. Commons files with the address or building name in the title.
4. Commons geosearch within 50 m, then 100 m, of the building point.
5. Openverse or Flickr Creative Commons. This search stalled earlier and was never finished.
6. NYC Municipal Archives tax photos by BBL, from photos.1940s.nyc, with 80snyc.bdon.org as the 1980s fallback.

Not allowed: Google Images, Street View, real-estate sites. Never contact photographers. No paid API (such as OpenAI vision) without Jake's OK and a stated cost.

### Deciding which building a photo shows
- Use metadata, not vision: the address or name in the file title, the building's own Commons category, Wikidata P18/P373, and the photo's coordinates against the building's address.
- gpt-4o-mini identified the building wrongly about 40% of the time. Use vision only to check that a photo is an exterior, not a close-up, shows the whole building, and is good quality.
- Watch for same-name buildings: Childs restaurants (Coney Island vs Woodside), St. George's churches, Lord & Taylor stores, two Churches of the Transfiguration, P.S. 166 in Manhattan vs Queens, and neighboring mansions (Trevor vs Hammond).
- Tax photos are by lot, so check that the depicted building isn't a predecessor (built after the photo date, or a different address on the card). Drop the "substitute/easement" placeholder cards.
- Audit each batch from metadata before shipping, and sort it into confirmed, plausible and suspect. The PR #26 audit found 35 suspects in 315 photos, and 33 of those were wrong.

### Publishing a photo
1. Convert to WebP, at most 1200 px on the long side, quality 80. Apply EXIF orientation, then strip metadata.
2. Upload to R2 bucket `skyinfoline-photos` (account "jakedcl") at `building-photos/<building id>/<file>.webp`, with `Cache-Control: public, max-age=31536000, immutable`. Never overwrite a key; use a new file name. Use the bucket-scoped R2 API token through an S3 client.
3. HEAD-check every uploaded URL at concurrency 8 or less. A 429 is throttling.
4. Add a `photo_candidates` row. An owner publishes it with `publish_photo()`, which takes the photo's fields (listed in [PHOTOS.md](PHOTOS.md)). Don't edit `catalog/building-photos.jsonl`; it's an export. The first photo per building is the lead photo: modern photo(s) first, then the 1940s tax photo, then the 1980s one.
5. `depicted_date` uses `YYYY`, `YYYY-MM` or `YYYY-MM-DD` only. Never `00` for an unknown month or day: it breaks the build.
6. After the next build, check the building's page.

## Status files

- `catalog/holds.json`: records kept off the site, with reasons.
- Photo-pass working data, review decisions and scripts are in the `skyinfoline-handoff-v2` package. Many scripts there have hard-coded `/workspace/...` paths from the old machine.
