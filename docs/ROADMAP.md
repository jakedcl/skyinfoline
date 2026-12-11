# Roadmap: the database becomes the catalog

Status: **Phases 1–3 done; Phase 4 and the agent pilot (Phase 5) next** (Dec 11, 2026). Each phase below is a unit of work an agent session can pick up. Work top to bottom; a phase starts only when the one before it is merged, unless it says it can run in parallel.

## Where we are and where we're going

**Today.** The site reads `catalog/*.jsonl` from the repo (`src/lib/catalog.ts` loads every file into memory). A Neon Postgres database holds a *copy* of that data plus a workbench for agents (tasks, candidates, proposed claims, photo candidates). The site never reads the database. See `docs/DATABASE.md`.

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
Can run in parallel with the agent pilot in Phase 5.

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

### Phase 4: live updates and a review screen
- `POST /api/revalidate` (secret-protected) called by the write functions' caller after an approval; refreshes only the tagged pages.
- A private review page (`/review`, behind Vercel deployment protection or Neon Auth) listing proposals with their sources, one-click accept or reject. This is the portfolio centerpiece: agents propose, you approve, the site updates.
- **Done when:** approving a proposal on the review page changes the live building page within a few minutes, and the change shows in `change_log`.

### Phase 5: the agent program
The pilot can start now (proposals only); publishing waits for Phase 1.

Agents are Claude sessions given one role, one database login (member of `catalog_agent`), and the rules in `AGENTS.md` and `docs/METHODS.md`. They take work only from `claim_next_task()`, write only proposals, and end every run with `finish_task` and an `agent_runs` status.

| Agent | Takes tasks | Writes | Sources it may use |
| --- | --- | --- | --- |
| Intake | `add_building` (leads from the Ten & Taller index, LPC designations, NYC Open Data) | `candidates` after `match_building()` | City records (BIN/BBL, LPC), museum index, CTBUH, AIA Guide |
| Enricher | `enrich_field` (`/people/architect`, `/dates/*`, `/architecture/building_type`, `/spatial/point`) | `proposed_claims` with source and quote | LPC reports, NYC Open Data, museum index, CTBUH, AIA Guide, Wikidata |
| Photo finder | `find_photo` | `photo_candidates` with `identity_basis` | Commons, Wikidata, Openverse/Flickr CC, Municipal Archives only |
| Verifier | `verify_building`, and a sample of other agents' proposals | `proposed_claims` (confirming or contradicting) | same as above |
| Writer | `enrich_field /overview` | `proposed_claims` for `/overview`, built only from facts already in the record, every sentence traceable to evidence | the building's own evidence |

How a run goes: start a run → claim a batch (for example 25 tasks) → research → propose → finish tasks → close the run → `npm run db:status`. Several agents can run at once; the queue never hands the same task out twice.

**Pilot (next):** one Enricher run on 25 iconic buildings missing an architect, and one Intake run on 10 leads. Judge the proposals by hand, then tighten the runbook before scaling.

**Quality bar:** a verifier spot-checks at least 1 in 10 accepted proposals; any agent whose proposals are rejected more than 1 time in 5 is paused and its runbook revised. No paid model or API spend without Jake's OK and a stated cost.

### Phase 6: AI features on the finished product (later)
- Embeddings (`vector` is already installed) for semantic search: "Art Deco towers by women architects in Brooklyn".
- "Ask the catalog": answers built only from records and their cited sources, with links.
- Agent-suggested related buildings, walking tours, comparisons.

## What Jake does
- Approve each phase's PR (nothing merges without it).
- Approve adding the read-only database login to Vercel's environment variables (Phase 2).
- Review proposals (on the database until Phase 4, then on the review page).

## Rules for any agent working this plan
- Follow `AGENTS.md`. Branch, draft PR, Vercel preview, never merge without Jake's OK, no AI co-author lines.
- Run every migration on Neon `staging` first. Never run destructive SQL on `main` without Jake asking for that exact action.
- Connection strings and keys live in environment variables only: never in the repo, chat, logs or a table.
- Keep catalog IDs stable. Never merge two buildings because they share an address.

## Costs and limits
Neon free plan: the data is about 70 MB against a 0.5 GB limit; compute suspends when idle, and cached pages keep queries rare. Vercel: building pages are cached, so database reads happen on revalidation, not on every visit. Photos stay in R2. Nothing here needs a paid plan; check again before Phase 6 (embeddings).
