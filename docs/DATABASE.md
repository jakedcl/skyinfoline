# Database

SkyInfoLine keeps a queryable Postgres copy of the catalog in a Neon project (`skyinfoline`, in the `dcldev` organization, schema `catalog`). It has two jobs:

1. **A searchable copy of the catalog.** Ask questions across all buildings at once: which ones lack an architect, what is within 100 m of this point, which name looks like this one.
2. **A workbench for growing the catalog.** AI agents (and people) put *proposals* here: new buildings, new facts, new photos. Nothing a proposal contains reaches the site until someone reviews it.

**The database (Neon branch `main`) is the source of truth** (since Phase 3, Dec 11, 2026). Production builds pull a snapshot of it. The `catalog/*.jsonl` files in the repo are an export (`npm run db:export`): a readable history and an offline copy, not something to edit. The catalog tables can still be rebuilt from the files (`npm run db:load`), but that would discard any approved changes made since the last export, so treat it as a disaster-recovery step. The workflow tables (tasks, candidates, claims, change_log) are not in the files at all, so they are the part to protect (see Backups).

Why Postgres on Neon: PostGIS for map and distance queries, pgvector for AI search later, trigram search for fuzzy names, and Neon branches for testing a change on a copy of the data. Photos stay in Cloudflare R2; the `photos` table holds their URLs.

## How it works, in plain language

A database is a set of tables, like spreadsheets with strict columns. Each row is one thing (a building, a photo, a source). Tables point at each other by ID: a `photos` row carries a `building_id` that says which building it belongs to. SQL is the language for asking questions across tables:

```sql
-- the 10 tallest standing buildings that have no photo
select name, roof_height_ft from catalog.buildings b
where status = 'standing' and not exists (select 1 from catalog.photos p where p.building_id = b.id)
order by roof_height_ft desc nulls last limit 10;
```

Things that are **columns** (`buildings`): name, borough, status, built year, type, styles, significance, map point. Things that are **separate tables** because a building can have many: names, addresses, photos, sources, people, events. The **complete original record** is also kept in `buildings.profile` as JSON, so nothing is lost by the column split. Written overview and fun facts are columns on `buildings` too (`overview` is empty until written).

There are four layers:

| Layer | Tables | Who writes | Rebuilt from files? |
| --- | --- | --- | --- |
| Catalog | `buildings`, `building_names`, `building_addresses`, `building_identifiers`, `evidence`, `sources`, `alternatives`, `building_events`, `status_history`, `building_people`, `building_relationships`, `geometries`, `photos`, `holds`, `viewpoints` | only `npm run db:load` | yes |
| Workflow | `agent_runs`, `tasks`, `candidates`, `proposed_claims`, `photo_candidates` | agents add proposals; a reviewer decides | no, keep safe |
| Views and functions | `building_coverage`, `task_gaps`, `lead_photos`, `match_building()`, `seed_tasks()`, `claim_next_task()`, `finish_task()` | built by migrations | rebuilt by migrations |
| Bookkeeping | `schema_migrations`, `load_runs`, `change_log` | the scripts and the approval functions | no (`change_log` is history, keep it) |

## Commands

All need `NEON_DATABASE_URL` (the connection string from the Neon console; never commit it or paste it into chat).

```bash
npm run db:migrate   # create or update the structure (safe to re-run; applies only new files)
npm run db:load      # empty the catalog tables and reload them from catalog/*.jsonl
npm run db:check     # integrity checks; exits 1 if anything is wrong
npm run db:status    # completeness, open work, and what is waiting for review
npm run db:export    # write catalog/*.jsonl and holds.json from the database (optional folder argument)
npm run db:roundtrip # prove the database, exported again, equals the files in catalog/ exactly
```

The scripts talk to Neon over HTTPS, so they work where port 5432 is blocked and need no Postgres driver.

## Changing the structure (migrations)

Structure lives in numbered files in `db/migrations/` (`0001_baseline.sql`, `0002_workflow.sql`, …). `db:migrate` runs each file once, inside a transaction (all of it applies or none of it), and records it with a checksum in `catalog.schema_migrations`. Never edit a file that has already been applied; add the next number. Test a new migration on the Neon `staging` branch first (a copy of the data that costs nothing to break), then run it on `main`.

## Approving changes (the write functions)

A building's complete record lives in `buildings.profile` (JSON, the same shape the site uses). The columns on `buildings` and the tables `building_names`, `building_addresses`, `building_identifiers`, `evidence`, `alternatives`, `building_events`, `building_people` and `building_relationships` are **derived** from it by `refresh_buildings()`, so they cannot disagree with it. (`photos`, `sources`, `geometries`, `status_history`, `viewpoints` and `holds` are their own tables.) To change the catalog, a reviewer (owner role) calls one of these functions rather than editing rows. Each validates its input, makes the change, re-derives the building's tables and writes `change_log`:

| Function | What it does |
| --- | --- |
| `apply_claim(claim_id, reviewer)` | Sets the claim's `field` (a JSON pointer such as `/dates/construction`; a trailing `/-` appends to a list such as `/people/-`) to its `value`, adds the claim's source to the building's evidence, marks the claim accepted. Refuses protected fields (`id`, `canonical_name`, `evidence`, `research`, `significance`, `relationships`, `alternatives`), unknown sources and invalid dates (a `00` month or day). |
| `reject_claim(claim_id, reviewer, note)` | Marks a claim rejected. |
| `review_candidate(candidate_id, reviewer, status, matched_building_id, note)` | Records the decision: `new_building`, `matched_existing`, `needs_review` or `rejected`. |
| `accept_candidate(candidate_id, reviewer, reason)` | Creates the building for a candidate marked `new_building`, with a fresh `nyc-<uuid>` id and its source as evidence. `reason` becomes its significance statement. |
| `publish_photo(photo_candidate_id, reviewer, photo_json, position)` | Adds a photo row (the same fields as a row of `building-photos.jsonl`, with the R2 `path`), position 0 for the lead photo; later photos move down. |
| `rename_building(building_id, new_name, source_id, locator, actor, reason)` | Sets `canonical_name` in the building's profile, appends evidence for `/canonical_name`, re-derives searchable tables, and logs the change. The building id is unchanged. |
| `finish_lpc_designation_followup_0020(reviewer)` | Snapshots current `lpc_designation` official facts, runs `build_official_facts()`, and logs each newly attached designation in `change_log`. |
| `profile_problems(record)` | Lists what is wrong with a record (empty list = valid). `db:check` runs it on every building. |

`change_log` has one row per change: table, row, field, old and new value, the claim and agent run behind it, and who approved. Agents cannot run these functions (`db:check` verifies it). Editing `profile` by hand is possible for the owner but is not logged; if you do, run `select catalog.refresh_buildings(array['<id>'])` afterwards.

## Normalized names (Phase 4)

The researched record keeps names exactly as recorded. `catalog.vocab` holds one canonical entry for each architect, builder or firm, style, building type and use; `catalog.vocab_alias` lists every spelling that points to it; `catalog.building_terms` links each building to its entries, with the role (architect, builder, landscape architect...), a qualifier (attributed, alternative, early, late, altered, transitional) and, for "Firm [Person]", the person inside the firm. So "McKim, Mead & White [Stanford White]" is the firm McKim, Mead & White (member: Stanford White) on 41 buildings, not five different strings.

```bash
npm run db:vocab -- --dry-run --report review.txt   # rebuild in memory and write the review list
npm run db:vocab                                     # rebuild the tables (run after db:load)
```

- **Rules** (in `scripts/lib/vocab.mjs`) merge only spellings that differ in case, punctuation, accents or "&" vs "and", and read `;` lists, `(builder)` roles, `[Person]` members and `(or)` alternatives. `&` is never split: it is usually one firm.
- **Reviewed merges** live in `db/vocab/<kind>.tsv` (`spelling<TAB>canonical`). They are the place for typos and well-known name variants and are approved in a PR like any code. Architect merges also go in `catalog/architect-aliases.json`, which the site reads at build time.
- **Not guessed:** near-duplicates the rules cannot decide (for example `Jr.` vs `Sr.`, which are different people) are listed in the review report and stay separate until someone adds a line to the file.
- The tables are derived from the profiles and these files, so they are safe to rebuild and are never edited by hand.

## The raw layer (Phase 4)

Public datasets are loaded whole into a separate schema, `raw`, before anything is attached to a building. Nothing on the site reads it; the site and agent logins cannot see it.

- `raw.rows`: every source row as delivered (geometry columns dropped where we keep them elsewhere), one partition per source, with a content hash.
- `raw.loads`: one row per load: source, dataset id, the publisher's "updated" date, when we retrieved it, counts of rows added, changed, removed and unchanged, and whether it succeeded.
- `raw.changes`: every difference between one load and the previous one, with the old values for changed and removed rows. Monthly changes are visible without storing a full copy each month.
- Loads are safe to repeat: an unchanged dataset changes nothing. A load that is empty, much smaller than the last good one (under 90%), or that disagrees with the source's own row count is refused and the previous data stays.

```bash
npm run db:ingest -- lpc_buildings            # load or refresh one source
npm run db:ingest -- lpc_buildings --dry-run  # fetch and check only
```

Sources are listed in `scripts/ingest-sources.mjs` (dataset id, columns kept, how a row is identified). Approving a source means approving its entry there. Run migrations and first loads on `staging`.

Loaded so far (see also Wikidata below and the city layer): the LPC building database, LPC designations, LPC landmark sites and LPC historic districts (whole city); building footprints and PLUTO live in the typed city layer (next section), not in `raw.rows`, and load for the whole city. Owner names from PLUTO are not downloaded or stored.

### Wikidata (`wikidata_nyc`)

Every Wikidata item that is a building or structure in New York City, one slim row each (key = QID). Wikidata is free and CC0; the loader uses the public SPARQL endpoint politely (custom `User-Agent: SkyInfoLine-ingest/1.0`, one query at a time, a pause between queries, retries that honour `Retry-After`).

- **Which items**: items with coordinates inside a box around the five boroughs, plus every item with a BIN. Kept if an `instance of` class is a kind of "architectural structure" (the class tree is walked one level per query, because one transitive query is killed by Wikidata's 60 second limit), and if a BIN is present or the "located in" chain reaches New York City (drops New Jersey, Nassau and similar). Items with no coordinates, no BIN and no location are not found.
- **Stored (slim)**: QID, English label, instance-of classes (QID and label), architects (QID and label), inception, opening and demolition dates (with their precision), NYC BIN (P6082), NRHP reference number (P649), LPC ID (P4273), coordinates, height in metres, floors, image file name (P18), Commons category (P373), sitelink count and English Wikipedia title. No free-text descriptions.
- **How it loads**: `scripts/ingest.mjs` accepts a source with its own `fetch` async generator (pages of rows) in place of a Socrata dataset. Keys, content hash, staging, change tracking and `raw.apply_load` are the same; the only difference is that there is no published row count to compare with, so a load is guarded by the 90% shrink check. Code: `scripts/lib/wikidata.mjs`. A load takes about 2 minutes.
- **Facts** (migration 0011): `catalog.build_wikidata_facts()` adds `wikidata_qid` and `wikidata_sitelinks` to researched buildings, matched by BIN only when unambiguous: the item has exactly one BIN, no other item has it, and the building matches no other item. `npm run db:facts` runs it straight after `build_official_facts()` (which empties the facts table). It is a separate function so the larger facts function stays untouched.
- **No BIN = leads**: `select data ->> 'qid', data ->> 'label', data ->> 'sitelinks' from raw.rows where source = 'wikidata_nyc' and removed_in_load is null and not data ? 'bin' order by (data ->> 'sitelinks')::int desc` lists notable buildings that city data does not cover; those with several sitelinks are the best candidates to research next.
- **Freshness**: Wikidata is edited all the time (thousands of edits an hour overall), but the set of notable New York buildings and their architects, dates and identifiers changes slowly: a few dozen items a month. Sitelink counts drift most, so a monthly reload will usually show some changed rows (mostly `sitelinks`). Monthly is appropriate; weekly would only add noise. The reload is in the monthly workflow.

### National Register of Historic Places (`nrhp_nyc`)

- **Source chosen**: the National Park Service's public feature layer `nrhp_locations` (layer 0, points), `https://mapservices.nps.gov/arcgis/rest/services/cultural_resources/nrhp_locations/MapServer/0`. It is the federal register's own spatial layer, carries the real NRHP reference number (the key every other NRHP source uses), resource type, address, county, listing month, and a National Archives link to the nomination form, needs no login or key, and is US Government work (public domain; the NPS asks that it be used as general reference, not as a Section 106 substitute). The alternative, NY State's data.ny.gov dataset `iisn-hnyv`, was rejected: it has no NRHP reference number (only the state's SPHINX number), no address and no resource type, and was last updated in September 2024. NPGallery has no bulk download. A layer filter picks the five boroughs (`State='NEW YORK'` and county New York, Kings, Queens, Bronx, Richmond): 826 mapped points for 815 listings, about 0.7 MB in the database.
- **Stored (slim)**: `ref_number`, `name`, `listed` (as the NPS gives it: `YYYY-MM-DD`, usually `YYYY-MM-` because the day is not recorded), `category` (building, district, site, structure, object), `status`, `address`, `city`, `county`, `borough`, `lon`/`lat`, `multiple_property_name`, `national_historic_landmark`, `extant` (mostly `Unknown`), `location_id`, `npgallery_url`, `nara_url`. The layer has **no architect, style, areas of significance or period of significance**; those exist only in the nomination documents.
- **Key**: reference number plus the NPS location GUID, because the layer has one point per mapped location (a few listings, such as Hunterfly Road, have several).
- **Reader**: `scripts/lib/arcgis.mjs` (a source config with a `provider` uses it instead of Socrata; it sends `User-Agent: SkyInfoLine-ingest/1.0`, pages 1,000 rows with a pause between requests). The branch `source-wikidata` adds a generic `fetch` async-generator option to `ingest.mjs`; the two mechanisms should be merged into one when both land.
- **Facts** (migration 0012): `catalog.nrhp_candidates` lists every pairing of a listing with a researched building and a verdict; only `match` becomes the official fact `nrhp_listing` `{ref_number, name, listed, category, url}`. A pairing is a match only if (a) the building has an `nrhp` identifier equal to the reference number, or (b) the normalized NRHP address equals one of the building's street addresses in the same borough, a building name is similar to the NRHP name (trigram similarity 0.5 or more, and numbers in the names do not contradict), the points are within 2 km, and the pairing is one-to-one. Districts and removed listings are never attached. Everything else carries a reason (`select * from catalog.nrhp_candidates where verdict <> 'match'`) and is for a person to review. Nothing is written to building records or conflicts.
- **Freshness**: the NPS layer has no published update date. The loader records the newest `EDIT_DATE` in the borough rows as the dataset date (August 2026 at the time of writing); new listings appear as the NPS keeps the layer in step with its weekly list, and NYC gains only a few listings a year. A monthly refresh is more than enough; a load that finds nothing new changes nothing.

## The city layer: footprints and PLUTO as real columns (Phase 4)

**Why.** `raw.rows` keeps each row as one JSON cell, plus a change-log copy. That is flexible, and fine for the small sources, but for the two giant datasets it is wasteful: footprints cost about 400 bytes a row plus about 220 bytes of change log, so the whole city (1,082,865 footprints and 858,312 tax lots) came to about 1.4 GB, more than the free plan's 1 GiB. The city layer (schema `city`, migration `0013_city_layer.sql`) gives those two datasets real typed columns instead.

- `city.buildings`: one row per building footprint. BIN (as the text key, with `#1`, `#2` for the 13 BINs the city gives to several footprints), base BBL, borough (generated from the BBL's first digit), centre point (lon, lat), roof height (ft), ground elevation (ft), construction year (a rounded estimate; 0 = unknown), status (a small code; words in `city.building_statuses`, readable view `city.v_buildings`), name. Plus bookkeeping: `row_hash`, `first_load`, `last_changed_load`, `removed_in_load`.
- `city.lots`: one row per PLUTO tax lot (BBL): address, building class, land use, number of buildings, floors, year built, two alteration years, lot area, building area, residential units, historic district, landmark, zoning district. These are **lot facts**: they are never merged into buildings. There is no owner column and the owner fields are never even downloaded (the loader asks Socrata only for the columns above).
- No dimensions, geometry, plumbing IDs or owner type: they are not kept.
- `city.changes`: the change log, for changed rows (only the columns that changed, with their old values), removed rows (the whole old row), and for added rows only when the source already had live rows. The very first full load logs nothing per row. Counts for every load are still in `raw.loads`. `city.prune_changes(12)` drops old values beyond the last 12 loads (the monthly job runs it).
- `city.stage_buildings`, `city.stage_lots`: unlogged staging tables the loader fills. `city.apply_load(load, source, min_ratio)` applies them in one transaction with the same safety rules as `raw.apply_load`: it refuses an empty load, a load under 90% of the live rows, a row count that differs from the source's own count (recorded in `raw.loads.rows_expected`), repeated keys, and a load that is not running; rows missing from the new load are marked removed, not deleted.
- **`row_hash`** is 8 bytes (the start of a SHA-256 of the row's values). It is only compared between the old and new version of the same row, so a collision would mean one changed row going unnoticed: odds of about 1 in 10^19 per changed row.
- **How it relates to the raw layer.** Load bookkeeping is the same (`raw.loads`, sources still named `footprints` and `pluto`). The old `raw.rows` partitions for those two sources are legacy: nothing reads them any more. They are not dropped here; dropping them needs Jake's approval (about 60 MB on Neon `main`).
- **Facts.** `catalog.build_official_facts()` now reads city.buildings and city.lots. On staging (Manhattan) the rebuilt facts are identical to the ones built from the raw layer: 30,098 facts, 0 differences in building, field, source, value, scope, approximate flag, source key and join basis. `official_facts.source` is still `footprints` or `pluto`; `source_key` is the BIN key or the 10-digit BBL, `load_id` the load that last changed that row.

How to run it (same commands as before; the loader detects the typed sources):

```bash
npm run db:migrate
node scripts/ingest.mjs footprints                          # whole city (about 9 minutes)
node scripts/ingest.mjs pluto                               # whole city (about 3 minutes)
node scripts/ingest.mjs footprints --where "starts_with(base_bbl,'1')"   # Manhattan only, for a test
node scripts/ingest.mjs pluto --where "borough='MN'"
node scripts/ingest.mjs footprints --dry-run                # read and check, write nothing
npm run db:facts && npm run db:check
```

**Measured sizes** (Neon branch `city-test`, a copy of `main`, all five boroughs):

| Table | Rows | Size | Bytes per row (table + key index) |
| --- | --- | --- | --- |
| `city.buildings` | 1,082,865 | 143 MB (112 heap, 30 index) | 139 |
| `city.lots` | 858,312 | 122 MB (97 heap, 24 index) | 150 |

The database went from 252 MB (a copy of `main`) to 518 MB after both whole-city loads and 520 MB after the facts rebuild: the loads add the 265 MB of city tables and nothing else, because the staging tables are unlogged and emptied by `truncate` when a load finishes (sampled every 20 seconds, the size never went above the final figure). A second run of both loads reported 0 added, 0 changed, 0 removed. Projected total on `main` after this lands: about 520 MB (252 MB today in `pg_database_size`, plus 265 MB for the city layer, plus about 3 MB of extra facts), or about 460 MB once the legacy footprints and PLUTO rows in `raw.rows` (60 MB) are dropped, against the 1 GiB limit. Neon's dashboard figure can lag by many minutes.

Limits worth knowing: the HTTPS SQL endpoint allows about 60 seconds per statement; the whole-city `city.apply_load` ran well inside that. PLUTO has a handful of mistyped alteration years in the source (1201, 2790...); `db:check` tolerates up to 50.

## Official facts and conflicts (Phase 4)

`npm run db:facts` runs `catalog.build_official_facts()`, which attaches facts from the raw layer to researched buildings and compares them with the researched values. It never changes a building record.

- `catalog.official_facts`: one row per fact: building, field (for example `roof_height_ft`, `year_built`, `lpc_designation`, `designation_report_url`), value, source, the source row it came from, the load and retrieval date, and how it was joined (`join_basis`). `scope` says whether it describes the building or the whole tax lot (PLUTO facts are lot facts; a lot can hold several buildings). Years the source marks as unknown (PLUTO's 0 and 1900) are left out, and bucketed footprint years are marked approximate.
- **Joins**: by BIN to footprints, the LPC building database and LPC designations (for designations on BIN: keep the row when the BBL matches the building lot, or the LPC name matches a building name, or the lots share borough+tax block for a non-sprawling Individual Landmark; sprawling multi-block designations never attach on block alone; LP-00098 never attaches to 60 Water Street); by the footprint's BBL to PLUTO; by LP number to landmark sites. A BIN that matches several LPC building-database rows is skipped rather than guessed.
- `catalog.conflicts`: a researched value that an official source contradicts, beyond a tolerance (year built more than 5 years from PLUTO on a one-building lot, or outside the LPC date range; roof height more than 5 ft and 5%; floors off by more than 1; a standing building missing from its borough's footprints or marked for demolition). Conflicts are a review list only.

```bash
npm run db:facts             # rebuild facts and refresh the conflict list
npm run db:facts -- --list   # also print the open conflicts with their ids
```

To decide a conflict (owner login): `select catalog.review_conflict(<id>, 'dismissed', 'jake', 'museum date is right');` Decisions are `accepted` (the official value is right; then fix the record with a claim), `dismissed` (ours is right) or `open`. A decision survives every rebuild until the official value itself changes; a conflict that disappears is marked `resolved`.

## Promoting public-data buildings (migration 0015)

Adds buildings that the city layer, the LPC and Wikidata already describe, so the catalog is not limited to the researched 1,952. It is rule-based, additive and reversible. Code: `db/migrations/0015_promote_buildings.sql`, `scripts/promote-buildings.mjs`.

**The rule.** A footprint (`city.buildings`, matched by BIN) is added if ANY of these holds:

| Rule | Meaning |
| --- | --- |
| `landmark` | An individual NYC landmark: `lpc_designations` with `lm_type = 'Individual Landmark'`, `status = 'DESIGNATED'` and a real BIN. |
| `wikidata` | A Wikidata item (`wikidata_nyc`) lists the building's BIN. |
| `tall` | Roof height of at least 200 ft, or at least 100 ft and built 1600 to 1944. |
| `nrhp` | Off by default (`--nrhp`): a National Register building or structure whose address equals the address of the building's tax lot, when the lot has one footprint and the listing matches one building, within 300 m. |

Historic-district membership alone never qualifies. **The thresholds are in one place**: the `RULES` constant at the top of `scripts/promote-buildings.mjs` (or `--tall-ft 250`, `--mid-ft`, `--mid-from`, `--mid-to`, `--nrhp` on the command line); they are passed to the SQL as parameters.

**Skipped or held, never merged.** A BIN already in `building_identifiers` is skipped. Footprints with a repeated BIN (`#2` keys) are not promoted. A building at the same address, or within 15 m, of a standing/unknown catalog building that has **no** BIN is held as a possible duplicate (counted, not promoted, never merged). A building with neither a name nor a tax-lot address is held (`--allow-unlabeled` to include it).

**What a promoted record holds** (and nothing more): name (LPC name, else Wikidata label, else the tax-lot address in title case), tax-lot address, footprint status and map point (`point_on_oti_footprint`), footprint roof height, a construction year (the footprint year, marked approximate; else the Wikidata year), the LPC designation for landmarks, and the sources OTI-FOOT, DCP-PLUTO, LPC-SITES and WIKIDATA (two sources are added to the registry if missing: `WIKIDATA`, `NPS-NRHP`). The BIN and BBL appear once, in the OTI-FOOT evidence locator, which is how `refresh_buildings()` derives the `bin` and `bbl` identifiers (the same way as for every older record). No owner or person names, no architects, styles or stories. Stage `source_indexed`; the significance statement starts "Added from public data by rule; not yet researched" and says which rule qualified it. The record carries `research.flags = ['promoted_public_data']`.

**Safety.**

- Additive: the functions only INSERT (buildings and their derived rows, the batch record, `change_log`, two registry sources `on conflict do nothing`). Nothing existing is updated or deleted.
- Proof: `--apply` records, before and after, the row counts and an md5 hash of every row of 16 building tables, claims, candidates, tasks and sources for all pre-existing buildings, and a hash of each pre-existing building profile; it fails unless they are identical.
- Idempotent: the BIN is the key (`promoted_buildings.bin` is unique); a second run adds 0.
- Marker: every new building is in `catalog.promoted_buildings` with its batch id and rules.
- Rollback: `npm run db:promote -- --rollback <batch> --apply` removes exactly that batch (and open tasks for it). It refuses if a promoted building has since gained photos, claims, holds, candidates or non-promotion changes. The `change_log` keeps the insert and delete rows.
- `db:check` fails if any of the original ids in `catalog/buildings.jsonl` or `context-entities.jsonl` is missing, and checks the promotion tables and roles. Agents, the ingest role and readers cannot run the promotion functions.

```bash
npm run db:promote                                          # dry run: counts only (default)
npm run db:promote -- --apply --batch promote-2026-12 --proof proof.json --sample sample.tsv
npm run db:promote -- --list
npm run db:promote -- --rollback promote-2026-12            # dry run; add --apply to remove the batch
npm run db:facts && npm run db:check                        # afterwards: attach official facts to the new buildings
```

Notes: promoted buildings are not in `catalog/*.jsonl` until the next `npm run db:export`; `db:check` expects `files + promoted`. `db:load` (disaster recovery from the files) would not restore them, and `db:roundtrip` will differ until you export. `seed_tasks()` will create find-photo and other tasks for them. Each call is a transaction of up to 400 buildings, so it can be interrupted and re-run.

## Location suggestions

`npm run db:locations -- out.tsv` looks up the recorded address of every standing building with no map point in NYC GeoSearch (free, no key) and writes a review list. It changes nothing. A row is `strong` only when the house number, street, borough and BIN all agree and no other building already has that BIN; everything else is `check`.

## The monthly refresh

`.github/workflows/monthly-data-refresh.yml` runs on the 3rd of each month (and on demand from the Actions tab): it loads every source (the LPC, footprints, PLUTO, National Register and Wikidata sources), rebuilds normalized names and official facts, trims old change history (`raw.prune_changes(12)`) and runs `db:check`. A load that fails its checks is refused and the previous data stays. The workflow requires both `INGEST_DATABASE_URL` and `VERCEL_DEPLOY_HOOK` before loading data. After checks pass it requests a production rebuild. See the [publishing setup](../README.md#how-data-reaches-the-site). `SOCRATA_APP_TOKEN` (free, optional) raises NYC Open Data's rate limit.

To set it up (Jake, once, after the migrations are on `main`): in the Neon console, on the `main` branch, create a role (for example `ingest_bot`), then in the SQL editor run `grant catalog_ingest to ingest_bot;`. Copy its pooled connection string into GitHub → Settings → Secrets and variables → Actions → New repository secret `INGEST_DATABASE_URL`. Never paste it into chat or a file in the repo.

## How the site gets its data

`npm run build` first runs `scripts/pull-catalog.mjs`. If `CATALOG_DATABASE_URL` (a read-only login, member of `catalog_reader` or created read-only) is set, it pulls a snapshot of the catalog from Neon into `.catalog/` (git-ignored) and the site builds from that. Without it, local builds use the committed `catalog/` files and Vercel production builds fail. The running site never connects to the database. Set the variable in Vercel for Preview and Production. Locally you do not need it.

## Roles (who may do what)

- The **owner** role (the connection string in the Neon console) changes everything. Only migrations, the loader and the reviewer use it.
- `catalog_reader` can read the whole `catalog` schema. Use it for the website and read-only agents.
- `catalog_agent` can read, and can add proposals: runs, tasks, candidates, claims, photo candidates. It cannot write to any catalog table, and it cannot set review fields (`match_status`, `status`, `reviewed_by`, …), so an agent can never accept its own work. `npm run db:check` verifies this.

- `catalog_ingest` is for the monthly refresh. It can load into the raw layer (only through `raw.apply_load`, which refuses bad loads) and the city layer (it fills the stage tables and calls `city.apply_load`; it can read the city tables but not write them directly), and rebuild the derived tables (normalized names, official facts, conflicts) through their functions. It cannot change a building record, review a conflict, or approve anything. `catalog_reader`, `catalog_agent` and `site_reader` cannot see the `city` schema.

These are group roles that cannot log in. To give an agent access, create a login role in the Neon console (or with the Neon API) and grant it membership: `grant catalog_agent to <login_role>;`. Give each agent its own login so its work can be traced and its access revoked alone.

## How agents grow the catalog

```
        seed_tasks()            claim_next_task()           proposals                review              JSONL + PR
 gaps ───────────────► tasks ─────────────────► agent ───────────────► candidates /  ───────────► accepted ───────────► site
 (task_gaps view)                                work                   proposed_claims /           work              (db:load)
                                                                         photo_candidates
```

1. **Find work.** `select * from catalog.seed_tasks();` turns every gap in `task_gaps` (no photo, no architect, no map point, no construction year, no overview, …) into an open task with a priority (iconic buildings first). Re-running is safe: it never duplicates a task and closes tasks whose gap has been filled. People can also add tasks, for example `add_building` with a lead in `payload`.
2. **Claim a task.** An agent starts a run (`insert into catalog.agent_runs (agent, model, purpose) …`), then calls `select * from catalog.claim_next_task(<run id>, 'find_photo');`. Two agents asking at once always get different tasks. Finish with `select catalog.finish_task(<task>, <run>, 'done', 'note');` (or `blocked`, `wont_do`, or `open` to hand it back). `release_stale_tasks()` frees tasks from a crashed run.
3. **Check it is not already there.** Before proposing a new building, run
   `select * from catalog.match_building(p_bin => …, p_bbl => …, p_name => …, p_address => …, p_lon => …, p_lat => …);`
   It returns existing buildings with a score and the reasons. A BIN match is definitive; 0.8+ (for example name plus location) is very likely the same building; 0.4–0.8 needs a look; below 0.4 is a different building. A shared address alone tops out at 0.4 on purpose, because two buildings can share an address.
4. **Propose, with a source.** Insert into:
   - `candidates`: a building that may not exist yet (name, address, BIN/BBL, point, a source and a short quote).
   - `proposed_claims`: one fact about a building or candidate. `field` is a JSON pointer into the building record (`/dates/construction`, `/architecture/building_type`, `/people`, `/fun_facts`, `/overview`); `value` is the proposed value; it needs a `source_id` from the registry or a `new_source`, plus a locator or URL, and a `confidence`.
   - `photo_candidates`: a licensed photo (Commons, Wikidata, Openverse/Flickr CC, NYC Municipal Archives only), with `identity_basis` saying how the metadata ties it to this exact building.
5. **Review.** `npm run db:status` shows what is waiting. A reviewer sets `match_status` / `status` and the review columns (owner role only).
6. **Publish through the database.** An owner approves a proposal with the write functions (`apply_claim`, `accept_candidate`, `publish_photo`), which check the input, change the record, and log it in `change_log`. Photos are uploaded to R2 first. The site shows the change after its next build (a Vercel redeploy; automatic in Phase 4). Never edit catalog tables by hand.

The rules in `AGENTS.md` and `docs/METHODS.md` still apply to everything an agent proposes: licensed sources only, no paid services without Jake's OK, source and vintage reviewed before showing a historical location or conflicting dimension, never merge buildings only because they share an address.

### Task kinds

| `kind` | Meaning | `field` |
| --- | --- | --- |
| `find_photo` | A standing building with no photo | none |
| `enrich_field` | A missing fact | `/spatial/point`, `/dates/construction`, `/dates/demolition`, `/people/architect`, `/architecture/building_type`, `/overview` |
| `verify_building` | Check an existing record against sources | optional |
| `fix_data` | A known mistake to correct | optional |
| `add_building` | Research a new building from a lead | none (`payload` holds the lead) |

## Tables (schema `catalog`)

| Table | What it holds |
| --- | --- |
| `buildings` | One row per building, with real columns for the common fields and the full original record in `profile`. |
| `building_names`, `building_addresses` | Every name and address a building has had. Search here to match a name or address. |
| `building_identifiers` | Outside IDs: BIN, BBL, landmark numbers, footprint IDs, museum tile numbers. |
| `evidence`, `sources` | Which source supports which fields of a building, and the source list. |
| `alternatives` | Conflicting values kept side by side, with the reason one is preferred. |
| `building_events`, `status_history`, `building_people`, `building_relationships` | Timeline, status changes, architects and owners, links between buildings. |
| `geometries` | Building outlines as map shapes. |
| `photos`, view `lead_photos` | Photo rows. `position` is display order; 0 is the lead photo. |
| `holds` | Records kept off the public site, with reasons. |
| `building_coverage` (view) | One row per building: which facts it has, photo count, `depth_score` out of 10. |
| `agent_runs`, `tasks`, `candidates`, `proposed_claims`, `photo_candidates` | The workflow layer above. |
| `load_runs` | One row per `db:load` (time, git commit, row counts). |

The Dec 9 photo review is already in the workflow layer as `agent_runs` #1: 1,029 `photo_candidates` (72 published in PR #34, 745 rejected, 31 good photos not shipped, 181 `maybe` waiting for a decision).

## Logins and Neon branches

Neon project `gentle-moon-60630290`. Values are never in this repo.

| Login | Where |
| --- | --- |
| Owner (full access), used as `NEON_DATABASE_URL` for `db:*` commands | Neon console |
| Site, read-only (`CATALOG_DATABASE_URL`) | Vercel, Production and Preview |
| Monthly refresh (`INGEST_DATABASE_URL`) | GitHub Actions secret |
| R2 upload keys | Jake's Cloudflare "jakedcl" account |

- `main` is production. `staging` is where migrations run first, and Vercel previews read it.
- Reset `staging` from `main` when previews drift from the live site, for example when most buildings on the map turn into dots. **A reset also replaces the `site_reader` password on `staging`.** Set a new one there (`alter role site_reader password '...'`, on `staging` only) and save the new connection string in the Vercel Preview variable `CATALOG_DATABASE_URL`. Preview builds fail until that's done.
- After `create or replace function` on a `security definer` function, re-apply its `alter function` settings and grants. Migration 0016 shows the pattern.
- Evidence text is searched for "BIN 1234567", so never put BIN or BBL numbers in locators or notes.

## Backups

Neon keeps point-in-time history (6 hours on the free plan). The catalog can always be reloaded from the JSONL files. The workflow tables cannot, so before large agent runs, take a Neon snapshot or branch (`branch from main`) or export `agent_runs`, `tasks`, `candidates`, `proposed_claims` and `photo_candidates`.

## Rules

- Building IDs are stable. Never reuse or merge them because two buildings share an address.
- Match a new building with `match_building()` (BIN first) before it is added.
- Every fact needs a registered source.
- Don't put keys or connection strings in the repo, in chat, or in a table.
- `db:load` only fills the catalog tables; it never changes structure. Structure changes go through a migration.
- The files in `catalog/` are an export. Refresh them with `npm run db:export` and commit the result in a PR now and then (a weekly habit; Phase 4 or 5 of the roadmap can automate it). Never edit them by hand.
