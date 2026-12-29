# Roadmap: the database becomes the catalog

Status: **Phases 1–4 done and merged (PRs #40–#51, Dec 14, 2026): raw layer, normalized names, official facts, National Register, Wikidata and the whole-city footprints/PLUTO city layer are live on Neon `main` (about 460 MB of the free 1 GiB). Waiting on Jake: the monthly-refresh login and GitHub secret. Next: permit summary loader. On hold: ranking and the agent pilot.** Every building in the catalog gets a page (richness varies; filters decide what shows); there are no light-entry or reserve tiers.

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
4. *(Superseded in Phase 2: the site builds from a snapshot and never queries the database.)* **The site reads through one data layer** (a planned `db` folder, never built), using Neon's serverless driver over HTTPS with a **read-only login** (member of `catalog_reader`). Pages are cached with Next's `use cache` + `cacheTag`; an approval calls a protected revalidate route so only the affected pages rebuild. Building pages stay fast and mostly static.
5. *(Superseded in Phase 2: search stays in memory.)* **Search runs in Postgres** (trigram name/alias/address search plus filters), replacing the in-memory search for `/explore`.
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

### Phase 4: the data foundation (done; merged in #40–#51)

**Goal.** One normalized catalog of every New York City building, built from reliable public sources, refreshed monthly, with the ~1,950 researched buildings kept on top. The website's pages do not change in this phase. No AI, no paid services, no new page designs.

**Principle: approve the rules, not the rows.** Jake approves each source's field mapping, join rules and checks once, in a PR. After that a scheduled job loads and publishes without per-row approval, and refuses to publish if its checks fail. Facts from official data never overwrite a researched value; a disagreement is listed for review.

**What it also fixes.** Several known gaps are just missing data and should close on their own: standing buildings with no map point (35), unknown status (55), missing built or demolition dates. It will not fix photos (no city dataset has them), and the 16 held records are decisions, not data.

**Why normalize.** The current records show the problem: 1,259 architect entries are 648 distinct strings, many of them one firm written several ways ("McKim, Mead & White", "McKim, Mead & White [Stanford White]", "...[Sanford White]"), and 557 contain several names in one string. People, places and styles need one canonical entry each, with aliases, before anything can link them (see `docs/IDEAS.md`).

#### Steps (each ends with its checks; each is its own PR)
1. **Raw layer.** A `raw` schema, one table per source, loaded whole by script; every load recorded (source, version, retrieved_at, row count, checksum); each load compares with the last and records what was added, changed or removed. Idempotent and staged, so a failed check leaves the previous data live.
2. **Sources** (all free): OTI Building Footprints, DCP PLUTO, LPC Individual Landmark and Historic District Building Database, LPC designated sites, DOB filings and permits, National Register, Wikidata. Later: ACRIS, certificates of occupancy, film permits.
3. **Normalize names.** Canonical tables with aliases for people and firms (one row per person or firm; a building links to one or more), architectural styles, building types and uses, places (neighborhoods, historic districts). Built by rules plus the sources' own IDs where they exist (Wikidata QIDs, LPC fields). Strings the rules cannot resolve go to a list, not a guess. The existing 1,952 records are normalized first, since that is small and the design depends on it.
4. **Join and attach facts.** BIN first, then BBL; every fact is a row with its source and retrieval date. Join cases to handle explicitly: reused BINs, merged footprints, many-to-many landmark-to-lot, condos, several buildings on one lot. A fact is attached only when the join is unambiguous; otherwise it goes to a review list. PLUTO is per lot, so lot facts stay labeled as lot facts.
5. **One ID space.** Every building keeps one stable id of ours; city ids (BIN, BBL, LP, footprint, museum tile) are labels in the existing identifiers table. Buildings with no BIN (demolished, unbuilt, announced) stay first-class entries. A BIN can be reused by the city, so it is never the id.
6. **Monthly refresh.** A scheduled GitHub Action: take a Neon snapshot, load, validate, rebuild, run `db:check` and new source checks, and post a summary of what changed. Stops on any failed check.

#### Progress and findings (Dec 11, on Neon `staging`; nothing on `main` yet)
- **Step 1 (raw layer): built** (#41). **Step 3 (normalized names): built for the existing 1,952 records** (#42). **Step 2 (sources): LPC, footprints and PLUTO load**; Manhattan loaded for footprints (45,169) and PLUTO (42,550); the LPC building database is loaded for the whole city (38,110). DOB, National Register and Wikidata are not loaded yet.
- **Join rate is high.** 1,129 of the 1,130 researched Manhattan buildings with a BIN are in the footprint data; 1,025 of them also resolve to a PLUTO lot.
- **Official years are noisy, so they are flagged, not trusted.** PLUTO's year built is 0 for 6% of Manhattan lots and exactly 1900 for 10% (placeholders). The footprint construction year is heavily bucketed (6,393 buildings say 1910, 4,961 say 1900). Where a researched building and PLUTO both have a real year, 400 of 504 agree within 2 years and 92 differ by more than 5. Those 92 go on the conflict list for review.
- **Lot facts are not building facts.** 262 of the 1,025 matched lots hold several buildings.
- **Size (measured; solved by the city layer, built in PR for migration 0013).** In the generic JSON layout footprints cost about 0.5 KB per row and PLUTO about 0.7 KB, about 1.4 GB for the whole city. Footprints and PLUTO now load into typed columns (schema `city`, about 140 to 150 bytes per row including the key index): the whole city (1,082,865 footprints, 858,312 lots) is 265 MB, and a copy of `main` with both loaded measured 520 MB against the 1 GiB limit, with the generic raw layer kept for the small sources. Official facts built from it match the previous ones exactly on Manhattan. Remaining step: apply on Neon `main` after Jake's OK, then decide on dropping the legacy `raw.rows` footprints and PLUTO partitions (60 MB). See docs/DATABASE.md.
- **PLUTO's BBL is stored as `1021180019.00000000`**; the key is normalized to the plain 10-digit number so it joins to every other source. Owner names are not stored.
- **Change history can be large** when a dataset's shape changes (a column change re-writes every row), so `raw.prune_changes()` drops old contents beyond the last 12 loads.
- **Of the 40 standing researched buildings with no map point, 33 are in Manhattan, but only 1 has a BIN that appears in the footprints.** Most have no BIN at all (museum-list entries), so the footprint data will not place them; an address lookup or a manual check will.
- **Step 4 (join and attach facts): built** (#44). About 28,600 official facts on researched buildings (footprints, PLUTO as lot facts, the LPC building database, LPC designations and designation report links for about 1,650 buildings). 47 conflicts with researched values are listed for review (year built 32, floors 14, roof height 1); review decisions survive rebuilds.
- **Step 6 (monthly refresh): built** (#44). A GitHub Action loads every source, rebuilds names and facts, trims history and runs `db:check`, using a limited `catalog_ingest` login that cannot change building records or review anything. Tested end to end on `staging` with such a login. Not active until Jake adds the secret.
- **Location suggestions** (`npm run db:locations`): an address lookup in NYC GeoSearch for the 38 standing buildings still without a point. 6 are safe matches; the rest need a person, mostly because no address is recorded or the BIN already belongs to another record (an older or newer building on the same site).
- **Not done yet:** DOB, National Register and Wikidata sources; places (neighborhoods, districts) as normalized entries; the curated style list; loading Neon `main`.

#### Checks
Row counts within 2% of the source's own count; BIN unique; at least 99% of footprints joined to a lot; no fact without a source and date; no `-00` dates; every curated BIN present or explained; conflicts and review-list sizes reported; a random sample of 100 buildings compared by hand against the source.

#### Open decisions
- **Scale on Neon.** The free plan allows 1 GiB per branch (about 70 MB used). Loading a million buildings plus permit history whole will probably not fit; plan: keep slim columns in Neon (no polygons), archive full files in R2, measure on one borough first. Any plan change needs Jake's yes and a stated monthly cost.
- **Owner and person names** (PLUTO, ACRIS) can identify private individuals on a public site: do not show them for residential or small lots; decide before loading those fields.
- **Pilot area.** Start with the existing 1,952 for normalization, then one borough for the full load.
- **Monthly job secret.** The job needs a database login stored as a GitHub secret; Jake adds it himself from the Neon console.

**Done when:** the existing records have normalized people, styles, types and places; one borough is loaded with sourced facts and passing checks; conflicts with researched data are listed, not overwritten; and a second monthly run shows only real changes.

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
