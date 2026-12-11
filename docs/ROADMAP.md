# Roadmap: the database becomes the catalog

Status: **Phases 1–3 done. Proposed next: Phase 4, bulk ingest of public datasets (awaiting Jake's OK); the agent program moves behind it** (Dec 11, 2026). Each phase below is a unit of work an agent session can pick up. Work top to bottom; a phase starts only when the one before it is merged, unless it says it can run in parallel.

## Where we are and where we're going

**Today (Dec 11).** Neon `main` is the source of truth for the ~1,950 researched buildings. The site is built from a snapshot of it (Phases 2–3); `catalog/*.jsonl` is an export. A workbench (tasks, candidates, proposed claims) exists for agents. What is missing: the city's own datasets were pulled once, by hand, into the research release. There is no scripted bulk import and no refresh, which is what Phase 4 adds. See `docs/DATABASE.md`.

**Goal.** Neon is the one source of truth. The site reads from it. Agents propose, a person approves, the approval writes into the database with an audit trail, and the affected pages refresh on their own within minutes. The JSONL files become an export (a backup and an offline snapshot), not the thing anyone edits.

```
 agents ──propose──► workflow tables ──approve──► catalog tables ──► website (cached pages)
   ▲                  (tasks, claims,      │        (Neon = truth)        ▲
   │                   candidates, photos) │              │               │
   └──── next task ◄── task queue          └─ change_log  └─ export ──► catalog/*.jsonl (snapshot)
                                              (audit)        refresh signal ──┘
```

## Decisions (and why)

1. **Neon `main` is the source of truth.** Not the repo. Edits to `catalog/*.jsonl` stop once Phase 3 lands.
2. **A building's record is the `buildings.profile` document.** It already holds the whole record in the shape the site uses (`src/lib/types.ts`). The columns on `buildings` and the tables built from it (`building_names`, `building_addresses`, `building_identifiers`, `evidence`, `alternatives`, `building_events`, `building_people`, `building_relationships`) become *derived*: a database function rebuilds them from the document on every write, so they can never disagree with it. They exist for search, matching and coverage. `photos`, `sources`, `geometries`, `status_history`, `viewpoints` and `holds` are already their own tables and are canonical as they are.
   *Why not split every field into columns now:* the site, the types and the research release all use the document shape; splitting it would be a rewrite with no visible gain. Hot fields can still be promoted to real columns later, one migration at a time.
3. **Every write goes through a database function** (`apply_claim`, `accept_candidate`, `publish_photo`, …) that checks the input, writes the change, and records it in `change_log` (what changed, old and new value, which claim, which agent run, who approved). No hand-written `update` statements against the catalog.
4. **The site reads through one data layer** (`src/lib/db/`), using Neon's serverless driver over HTTPS with a **read-only login** (member of `catalog_reader`). Pages are cached with Next's `use cache` + `cacheTag`; an approval calls a protected revalidate route so only the affected pages rebuild. Building pages stay fast and mostly static.
5. **Search runs in Postgres** (trigram name/alias/address search plus filters), replacing the in-memory search for `/explore`.
6. **Environments.** Neon `main` serves production. Neon `staging` serves Vercel previews and is where every migration runs first. `staging` is reset from `main` whenever it drifts.
7. **The JSONL files remain as an export.** `npm run db:export` writes them from the database. Local development can run from that snapshot (`CATALOG_SOURCE=snapshot`) so no database key is needed to work on the UI.

## Phases

Each phase ends with a draft PR, a green Vercel preview, `npm run check`, `npm run db:check` on `staging`, and Jake's OK before merge.

### Phase 1: make the database able to own the data (done)
Can run in parallel with the agent pilot in Phase 6.

Result (Dec 10): migration `0005_canonical.sql`, `scripts/db-export.mjs`, `scripts/db-roundtrip.mjs`. `db:roundtrip` passes: all 8 files come back from the database with identical meaning. The SQL derive function reproduced the old JavaScript loader's output exactly across all nine derived tables, and a full refresh takes about 3 seconds. Differences from the plan below: the audit log is written by the write functions at field level (old and new value, claim, run, approver) instead of by triggers on every table, which would have logged the whole bulk load; exported files list nested keys in the database's order, so the first export in Phase 3 will reformat the files once.

- Migration `0005_canonical.sql`:
  - `change_log` table and audit triggers on every catalog table (`table_name, row_id, field, old_value, new_value, claim_id, run_id, actor, changed_at`).
  - `refresh_building(id)`: rebuilds the columns and derived tables for one building from `profile` (the logic now in `scripts/load-catalog-db.mjs`, moved into SQL). `refresh_all()` for every building.
  - Write functions: `apply_claim(claim_id, reviewer)` (sets the value at the claim's JSON pointer, adds the evidence entry, marks the claim accepted, refreshes the building), `accept_candidate(candidate_id, reviewer)` (creates the building with a new stable `nyc-<uuid>` id, minimal profile, evidence), `publish_photo(photo_candidate_id, r2_path, width, height, alt, position)`, `reject_*` counterparts.
  - Validation: a check that `profile` has the required keys (id, canonical_name, evidence, research, significance), status values, date formats (never `00` for month or day).
- `scripts/db-export.mjs` (`npm run db:export`): writes `catalog/*.jsonl` from the database.
- **Done when:** `db:load` then `db:export` reproduces the current `catalog/` files with no differences (round-trip test, run in CI), and each write function is exercised on `staging` with a before/after `db:check`.

### Phase 2: the site is built from the database (preview only)
Result (Dec 10): `scripts/pull-catalog.mjs` runs before `next build`. With `CATALOG_DATABASE_URL` set (a read-only Neon login) it pulls a snapshot of the catalog into `.catalog/` and the site builds from that; without it, the site builds from the committed `catalog/` files exactly as before. `src/lib/catalog.ts` reads `.catalog/` when present. A guard refuses to build from an empty or partial database.
- **Parity:** built from the files and from the database, all 1,957 prerendered pages have identical markup.
- **Read-only login:** `site_reader` on Neon `staging`, SELECT on the catalog tables only (not tasks, claims or the log). It is stored as a sensitive Vercel variable scoped to Preview and the branch `phase-2-site-reads-database`, so production and other previews are untouched. After this phase merges, the variable is widened to all previews; Phase 3 adds a `site_reader` on Neon `main` for Production.
- **Decisions that differ from the first draft of this plan:** (1) the running site never queries the database. It is built from a snapshot, so pages stay as fast as static files, there is no database cost per visit, and an existing deployment keeps serving if Neon is down. A change reaches the site by a rebuild (triggered automatically in Phase 4), not by a live query. (2) Search stays in memory: with about 2,000 records it is instant, and moving it to Postgres would add a network hop for no gain. Revisit if the catalog grows by an order of magnitude or for semantic search (Phase 6). (3) `use cache` and `cacheTag` are not needed with a snapshot build; Phase 4's refresh becomes a Vercel deploy hook.
- **Done when:** the preview of this branch shows "built from the database" in its build log and matches production page for page. (Met.)

### Phase 3: cut over (done Dec 11)
Result: Neon `main` has a read-only `site_reader`; its URL is the Production `CATALOG_DATABASE_URL`, so production builds from the database (log line `[catalog] built from the database`). `catalog/*.jsonl` was re-exported once from the database (same records, new key order) and is now an export; READMEs say so. Differences from the plan below: `prepare-catalog.mjs` was not rewritten to write through the database (it only matters for importing a future research release; it is marked as seed-only and must not be run against live data), and the weekly export is a manual `npm run db:export` + PR until Phase 4 (an automatic job needs a stored database login in GitHub). A Neon snapshot `before-phase-3-cutover` was taken first.

Original plan:
- Merge Phase 2 (production now reads Neon `main`).
- `catalog/README.md` and `AGENTS.md`: the files are an export; edit the database through the write functions.
- `prepare-catalog.mjs` (research release importer) writes into the database through the same functions instead of into files.
- A weekly scheduled export commits `catalog/*.jsonl` so the repo keeps a readable history of the data.
- **Done when:** production serves from Neon, a test claim applied on `main` shows on the live page after revalidation, and the export matches.

### Phase 4: bulk ingest of public datasets (proposed, needs Jake's OK before any building)

**Why this changes the plan.** Most of what the catalog needs (every building, its address, year built, height, landmark status, permit history) is published as structured city data. Growing the catalog by having an agent propose one building or one fact at a time, each for a person to approve, is the wrong tool for that: it is slow, it costs money, and it is less reliable than the source. So the default becomes **approve the rules, not the rows.** Jake approves each dataset's field mapping, join rules and validation thresholds once, in a PR. After that a scheduled job loads the data and publishes it without per-row approval, and refuses to publish anything that fails its checks. Agents keep only what structured data cannot give (stories from designation reports, photos, projects not yet in city data); see Phase 6.

**In plain language.** Two layers on one site:
- **Base layer:** every building in New York City (about a million) with the official facts, filled in automatically, each fact carrying its source and the date it was retrieved. No opinions, no prose.
- **Curated layer (the "Pokédex"):** today's ~1,950 researched buildings, unchanged: photos, sourced stories, depth scores. Each is linked to its base row by BIN. Official data never overwrites a researched value; a disagreement is flagged for review instead.

#### 4a. Raw layer (separate `raw` schema)
- One table per source, loaded whole by a script, never edited by hand. A `raw.loads` table records `source_id`, dataset name and version/date, `retrieved_at`, row count, a checksum of the file, and the outcome.
- **Keep changes, not copies.** Every raw row carries a content hash. Each load compares against the previous one and writes `raw.changes` (added, changed, removed rows, with the old hash/values for changed ones). Monthly changes are then visible ("212 new buildings, 31 demolitions, 4 landmark designations") without storing 12 full copies.
- Loads are idempotent (re-running the same file changes nothing) and staged: rows go into a staging table, are validated, and only then swapped in, in one transaction. A failed check leaves the previous load in place.
- A dedicated `ingest` database role (insert/update on `raw` and `base`, execute on the ingest functions; no access to the curated tables beyond the functions) runs the job. It is separate from the owner role and from `catalog_agent`.

#### 4b. Sources (all free, public)
| Source | What it gives | Key | Notes |
| --- | --- | --- | --- |
| OTI Building Footprints (NYC Open Data `5zhs-2jue`, about 1M features) | The master list of what exists: outline, roof height, construction year, BIN | BIN | Defines which buildings get a base row, so vacant land is excluded automatically. |
| DCP PLUTO (per tax lot, about 860k lots) | Year built, floors, area, land use, zoning, frontage, lot facts | BBL | **Lot-level, not building-level.** A lot with several buildings gets its facts labeled as lot facts, never attributed to one building. Year built 1900 or 0 are often placeholders and are treated as unknown (to verify when building). |
| LPC Individual Landmark and Historic District Building Database (about 38k buildings) | Style, architect/builder, date, original use, district | BIN, BBL | Main structured source for architects and styles. |
| LPC designated sites and landmark polygons | LP numbers, designation dates, boundaries | LP number, BBL | Many-to-many with tax lots. |
| DOB job filings and permits (BIS and DOB NOW) | New building, alteration, demolition and conversion history | BIN | Millions of rows; also surfaces new construction before it appears in footprints. |
| NPS National Register | Listed properties and dates | reference number, coordinates | Weak keys; matched by location and name, ambiguous matches go to review. |
| Wikidata (SPARQL) | Notable buildings, architects, dates, images (P18), BIN/BBL where present | QID, BIN | CC0. Photos still follow the photo rules in `AGENTS.md`. |
| Later: ACRIS, DOB certificates of occupancy, film permits | Sales and owners, occupancy, film locations | BBL, BIN | **Owner and seller names can identify private individuals. Do not show person names for residential or small lots on a public site;** institutional and landmark owners only, if at all. Decide before loading ACRIS or PLUTO owner fields. |

Retrieval uses the Socrata API or bulk downloads with an optional free app token. Licensing: NYC Open Data terms, CC0 for Wikidata, public domain for NPS; each is recorded in `catalog.sources`. This sandbox's network may not reach all of these hosts, so the job runs from GitHub Actions (6-hour limit per job), not from a Vercel function.

#### 4c. Join layer (`base` schema)
- **Order:** BIN first, then BBL, then (for weak sources only) location plus name, and only into a review queue.
- **Cases the research release already documents, handled explicitly:** reused BINs (a demolished building's BIN given to a new one: key on BIN plus footprint identity and keep a `bin_history`), merged or multipart footprints, many-to-many LP number to BBL, condominiums (billing lot vs unit lots), placeholder BINs for buildings with no number yet (to verify), and several buildings on one lot.
- **Accuracy rule: attach a fact only when the join is unambiguous.** One footprint to one lot and one BIN to one record: auto-publish. Anything ambiguous is not guessed; it is written to `base.join_review` with the candidates and a reason, and the fact stays off the page until resolved (by a rule improvement, not row by row, where possible).
- **Every base fact is a row** (`base.facts`: building, field, value, `source_id`, locator, `retrieved_at`, `load_id`), so provenance is queryable and the page can cite it. A `base.buildings` row per BIN holds the current values and a stable id (see decisions).
- **Linking to curated records:** each curated building already has a BIN (or several). `base.curated_link` maps curated id to BIN(s). The curated record stays authoritative for what the site shows; where the two disagree on year built, height, floors, address, status or landmark status, a row goes to `catalog.conflicts` (curated value, official value, both sources, open/accepted/dismissed). Nothing is overwritten.

#### 4d. Computed facts (templates, no AI)
Deterministic statements computed from the full dataset, each stored with its formula id, inputs and as-of load so it is reproducible and can be recomputed monthly: "oldest building on its block" (block = first six digits of BBL), "taller than 87% of buildings in its neighborhood", "converted from a stable in 1927" (from original use vs current use plus DOB conversion), "one of 14 buildings by this architect in the catalog". A statement is emitted only when its inputs are complete and unambiguous; otherwise it is simply absent. Wording comes from fixed templates, reviewed once in a PR.

#### 4e. Serving the site (decision needed, my recommendation first)
A million static pages cannot be built from the snapshot. Recommended design:
1. **Curated pages stay static, exactly as now** (about 1,950 pages built from the snapshot; fast; works if Neon is down).
2. **Base pages render on demand** (`/b/<id>`), read-only from Neon through a separate `site_runtime` role limited to `base`, cached for a month with revalidation by tag when the monthly load changes that building. This reverses the Phase 2 rule that the running site never queries the database, for base pages only, and is the main new operational dependency: if Neon is slow or asleep, base pages are slow (a sleeping database adds roughly a second to the first request) while curated pages are unaffected.
3. **Map and "near me" use vector tiles, not the database.** A monthly job builds PMTiles from the footprints (tippecanoe), stored in the existing R2 bucket and read directly by MapLibre; clicking a building opens its page (`/b/<id>` or the curated page if linked). Footprint geometry then does not need to live in Neon at all. "Near me" by distance is a PostGIS query on a centroid point column with a spatial index (small), or computed from the browser's map view.
4. **Search:** the curated in-memory search stays. Base search (by address or BIN) is a Postgres query (trigram plus exact BIN/address) behind a small API route, shown only when the curated results are thin.
5. **Sitemap and indexing:** curated pages only at first. A 1M-URL sitemap is not worth it for a hobby site; base pages are `noindex` until Jake decides otherwise.

Alternative considered: generate base pages only for buildings near curated ones (for example within 200 m) and nothing else. Simpler (no runtime database) but arbitrary: "why does this block have pages and the next not?"

#### 4f. Storage and cost on Neon (estimates; the first task is to measure)
- The project is on the **free plan with a 1 GiB limit per branch** (project settings show `branch_logical_size_limit` 1073741824) against about 70 MB used today. The staging branch counts separately.
- Rough, unmeasured estimates: base table with about 1M rows and indexes, 0.4 to 0.8 GB; DOB filings (millions of rows), several GB if loaded whole; footprint geometry at full resolution, 1 GB or more. **Everything in 4b loaded whole will not fit the free plan.**
- Options: (A) trim what goes in Neon: footprints keep BIN, height, year and a centroid but no polygon (polygons live in the PMTiles on R2, full files archived in R2 per month); DOB keeps only the filing types that matter (new building, demolition, major alteration, conversion) and the columns the page shows; the rest stay in R2 as dated Parquet/CSV. Probably fits in about 1 GB but leaves no headroom and no room for a second branch. (B) move to a paid Neon plan (usage-based; I expect single-digit to low double-digit dollars a month at this size, **a number I must verify against current pricing before asking**). Recommended: do (A) anyway (it is better engineering and keeps costs flat), measure on one borough, then ask for (B) only if the measured size says so. No plan change without Jake's explicit yes and a stated monthly cost.
- R2: the PMTiles and archives are hundreds of MB to a few GB, inside R2's free allowance (estimate). Photos are unaffected.

#### 4g. Schedule and safety
- A monthly GitHub Action (and a manual button) runs: snapshot Neon `main` first, load each source into staging, validate, swap, rebuild `base`, recompute computed facts, run `db:check` and the new base checks, then post a summary (rows added/changed/removed per source, new conflicts, join_review count) as an issue or a PR comment. On any failed check the run stops and the previous data stays live.
- **Base checks:** row counts within 2% of the source's own reported count; BIN unique; at least 99% of footprints joined to a lot; no fact without a source and a date; no `-00` dates; every curated BIN present in base or explained; conflict count reported.
- The ingest login is stored as a GitHub Actions secret. **Jake adds that secret himself** (reset the `ingest` role's password in the Neon console and paste it into GitHub's secret form; it never goes through chat).
- Rollout: pilot one borough first (Manhattan: densest overlap with the curated set), compare 100 random buildings against the source and the existing curated records, fix rules, then the city.

#### What this phase deliberately does not do
No AI generation, no paid APIs, no new photos, no change to curated prose. It does not replace the curated layer; it surrounds it.

#### Decisions for Jake
1. **Serve everything or only the base near the curated set?** Recommended: everything, on demand, with tiles for the map (4e). Cheaper fallback: only buildings near curated ones.
2. **Neon plan.** Recommended: trim to fit the free plan first (4f option A), measure, then ask. Not a yes to spending today.
3. **How base and curated pages differ.** Recommended: the base page is a compact "official record" card (address, BIN/BBL, year built, floors, height, use, landmark status and district, permit timeline, computed facts, a map, every line sourced) with a clear label "Official data. Not yet researched." Curated pages keep the full layout with a "Researched" badge. Explore's map shows base footprints as a quiet layer and curated buildings as highlighted points. A base building becomes curated by creating a researched profile for the same BIN; the base card and URL keep working.
4. **Base building ids.** Recommended: mint a stable `base-<uuid>` the first time a footprint is seen, keep the BIN as an attribute with its history, and offer `/bin/<BIN>` as a redirect. Using the BIN as the id would break when the city reuses or renumbers BINs.
5. **Owner and person names.** Recommended: never display them for residential or small lots; load no ACRIS owner/seller names until this is settled.
6. **Pilot scope.** Recommended: Manhattan, all of 4a to 4e, then the other boroughs.

**Done when:** one monthly run loads every source in 4b for the pilot area, every base fact has a source and date, the base checks pass, curated records are untouched with conflicts listed, a base building page and the tile map work on a preview, and a second run the next month shows only the real changes.

### Phase 5: live updates and a review screen
- `POST /api/revalidate` (secret-protected) called by the write functions' caller after an approval; refreshes only the tagged pages.
- A private review page (`/review`, behind Vercel deployment protection or Neon Auth) listing proposals with their sources, one-click accept or reject. This is the portfolio centerpiece: agents propose, you approve, the site updates.
- **Done when:** approving a proposal on the review page changes the live building page within a few minutes, and the change shows in `change_log`.

### Phase 6: the agent program (narrowed)
Structured public data now comes from Phase 4, not from agents. Agents handle what a dataset cannot give: stories and context from LPC designation report PDFs, photos, projects announced but not yet in city data, and cross-checks of conflicts. Proposals only, reviewed by a person; any paid model run needs an exact cost and Jake's explicit yes first. The pilot waits for Phase 4 so agents don't spend effort on fields the datasets already fill (architect and style, for example, come from LPC and Wikidata first; only the remaining gaps become tasks).

Agents are Claude sessions given one role, one database login (member of `catalog_agent`), and the rules in `AGENTS.md` and `docs/METHODS.md`. They take work only from `claim_next_task()`, write only proposals, and end every run with `finish_task` and an `agent_runs` status.

| Agent | Takes tasks | Writes | Sources it may use |
| --- | --- | --- | --- |
| Intake (narrowed) | `add_building` only for buildings missing from city data: announced projects, museum-index leads. Which base buildings to research next is a promotion queue ranked by rules (landmark, height, age, Wikidata presence), not an agent. | `candidates` after `match_building()` | City records (BIN/BBL, LPC), museum index, CTBUH, AIA Guide |
| Enricher | `enrich_field` (`/people/architect`, `/dates/*`, `/architecture/building_type`, `/spatial/point`) | `proposed_claims` with source and quote | LPC reports, NYC Open Data, museum index, CTBUH, AIA Guide, Wikidata |
| Photo finder | `find_photo` | `photo_candidates` with `identity_basis` | Commons, Wikidata, Openverse/Flickr CC, Municipal Archives only |
| Verifier | `verify_building`, and a sample of other agents' proposals | `proposed_claims` (confirming or contradicting) | same as above |
| Writer | `enrich_field /overview` | `proposed_claims` for `/overview`, built only from facts already in the record, every sentence traceable to evidence | the building's own evidence |

How a run goes: start a run → claim a batch (for example 25 tasks) → research → propose → finish tasks → close the run → `npm run db:status`. Several agents can run at once; the queue never hands the same task out twice.

**Pilot (after Phase 4, or sooner if Jake chooses; it only writes proposals):** one Enricher run on 25 iconic buildings missing an architect, and one Intake run on 10 leads. Judge the proposals by hand, then tighten the runbook before scaling.

**Quality bar:** a verifier spot-checks at least 1 in 10 accepted proposals; any agent whose proposals are rejected more than 1 time in 5 is paused and its runbook revised. No paid model or API spend without Jake's OK and a stated cost.

### Phase 7: AI features on the finished product (later)
- Embeddings (`vector` is already installed) for semantic search: "Art Deco towers by women architects in Brooklyn".
- "Ask the catalog": answers built only from records and their cited sources, with links.
- Agent-suggested related buildings, walking tours, comparisons.

## What Jake does
- Approve each phase's PR (nothing merges without it).
- Phase 4: answer the six decisions at the end of that phase, and add the `ingest` database password as a GitHub Actions secret (from the Neon console, never in chat).
- Approve adding the read-only database login to Vercel's environment variables (Phase 2).
- Review proposals (on the database until Phase 5, then on the review page).

## Rules for any agent working this plan
- Follow `AGENTS.md`. Branch, draft PR, Vercel preview, never merge without Jake's OK, no AI co-author lines.
- Run every migration on Neon `staging` first. Never run destructive SQL on `main` without Jake asking for that exact action.
- Connection strings and keys live in environment variables only: never in the repo, chat, logs or a table.
- Keep catalog IDs stable. Never merge two buildings because they share an address.

## Costs and limits
Neon free plan: the data is about 70 MB against a 0.5 GB limit; compute suspends when idle, and cached pages keep queries rare. Vercel: building pages are cached, so database reads happen on revalidation, not on every visit. Photos stay in R2. Phases 1–3 need no paid plan. Phase 4's raw and base data probably exceed the free 1 GiB branch limit unless trimmed (see 4f); any plan change needs Jake's yes and a stated monthly cost. Check again before Phase 7 (embeddings).
