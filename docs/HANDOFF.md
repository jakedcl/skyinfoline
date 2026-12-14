# Handoff: continuing SkyInfoLine without Claude

Written Dec 14, 2026, for Jake and for any AI agent or developer who picks this up. Read this first, then `AGENTS.md`, `docs/DATABASE.md` and `docs/GUIDE.md`. Everything is in the repository `jakedcl/skyinfoline`; nothing important lives only in a chat.

## What this is

SkyInfoLine is a public, non-commercial catalog of New York City buildings, live at https://skyinfoline.dcldev.com. Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, MapLibre. Hosted on Vercel (project `prj_iFcouqzx15WWXDGAv06yD2q5e3vH`, team `dcldev`). The `main` branch is the live site; every merge to `main` redeploys it in 2 to 4 minutes.

**The Neon Postgres database is the source of truth.** At build time `scripts/pull-catalog.mjs` pulls a snapshot of it (using the read-only login in the Vercel variable `CATALOG_DATABASE_URL`) and the site is built from that. The running site never queries the database. Without that variable, the build reads `catalog/*.jsonl`, which is an export of the database (`npm run db:export`). Never edit the `.jsonl` files by hand.

## Where things stand (Dec 14, 2026)

- 6,786 buildings: the 1,956 originally researched, 4,823 added by rule from public data, 7 added by review. 4,452 photos. The database is about 520 MB of Neon's free 1 GiB.
- Public datasets loaded: NYC building footprints and PLUTO tax lots (whole city, slim columns, schema `city`), LPC landmark data, National Register (NPS), Wikidata. Raw copies in schemas `raw` and `city`; facts attached to buildings in `catalog.official_facts`; conflicts with researched data in `catalog.conflicts` (never overwritten, a person decides).
- Site features: explore with filters (designation filter, architect and style search), building pages with a "From public records" section, common names from Wikidata, the `/sources` page with last-refreshed dates, a 3D Lower Manhattan view.
- Photos: about 850 Wikimedia Commons photos (Wikidata P18 images of the added buildings) were published on Dec 14 by an automated run that was cut off by a usage limit. A sample of 25 was checked (all load, all licensed). A few hundred more buildings with a Wikidata photo were not processed (the run's progress file is in the handoff zip: `wdphotos/progress.jsonl`). Re-running `python3 scripts/wikidata-photos.py` (see its header for usage and environment variables) is safe: it skips buildings that already have a photo.
- Open conflicts: 131 (mostly small year differences on added buildings), plus 6 researched ones listed below.

## The rules that matter (from AGENTS.md; keep them)

1. **Never merge without Jake's OK.** Squash merges only. Open PRs as drafts; review the Vercel preview.
2. **No AI co-author lines** in commits or PRs.
3. **Everything stays free.** No paid APIs or services, no Neon plan change, without Jake's explicit yes and an exact cost.
4. **Never print or commit secrets.** Connection strings live only in environment variables, GitHub secrets and Vercel variables.
5. **Licensed photo sources only**: Wikimedia Commons, Wikidata, Openverse/Flickr CC, NYC Municipal Archives. No Google Images, Street View or real-estate sites. Never contact photographers. Photos are stored in Cloudflare R2 (account "skyinfoline", bucket `skyinfoline-photos`); never create or upload anything in the `jakedcl` Cloudflare account; never overwrite an R2 key.
6. Never merge two buildings only because they share an address. Catalog IDs (`nyc-<uuid>`) are stable.
7. No owner or person names from public datasets (PLUTO owner fields are never loaded; no permit applicant names).
8. Keep `unoptimized` on `next/image` (Vercel image quota is shared across Jake's team). Never write `00` for an unknown month or day in a date.
9. Change the database through its write functions (`apply_claim`, `accept_candidate`, `publish_photo`, `review_conflict`, `promote_buildings`), not by hand. Test migrations on the Neon `staging` branch first. Back up `main` (a Neon branch copy) before big changes. Evidence text is read by regex for "BIN 1234567", so never put BIN or BBL numbers in locators or notes.

## Credentials: where they are (values are not in this repo or zip)

| What | Where |
| --- | --- |
| Neon owner login (full access) | Neon console, project `gentle-moon-60630290`, branch `main` (Connect). Use as `NEON_DATABASE_URL` for `db:*` commands. |
| Site read-only login | Vercel env `CATALOG_DATABASE_URL` (Production and Preview) |
| Monthly refresh login (limited) | GitHub secret `INGEST_DATABASE_URL` (**not created yet**, see below) |
| R2 upload keys | Jake's Cloudflare "skyinfoline" account, bucket-scoped token; keep in env vars `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, `R2_BUCKET` |
| Socrata app token (optional, free) | GitHub secret `SOCRATA_APP_TOKEN` |

## The one thing Jake still has to do (10 minutes): turn on the monthly refresh

The workflow `.github/workflows/monthly-data-refresh.yml` reloads the public datasets on the 3rd of each month, but does nothing until it has a login.

1. In the Neon SQL editor (project `gentle-moon-60630290`, branch `main`, database `neondb`) run, with your own password of 24+ letters and digits:
   `create role ingest_bot login password 'YOUR_PASSWORD'; grant catalog_ingest to ingest_bot;`
   Use SQL, not the console's "Add role" button (that grants more power than needed).
2. The connection string is `postgresql://ingest_bot:YOUR_PASSWORD@ep-floral-cake-aqxokypx-pooler.c-8.us-east-1.aws.neon.tech/neondb?sslmode=require`. Save it at https://github.com/jakedcl/skyinfoline/settings/secrets/actions/new as `INGEST_DATABASE_URL`.
3. Run it once: https://github.com/jakedcl/skyinfoline/actions/workflows/monthly-data-refresh.yml, "Run workflow". The run's summary shows what changed. The first real run also confirms the ingest login can read the city tables (untested on `main`).

Known gap: the refresh updates the database but does not redeploy the site, so new data and "last refreshed" dates only appear after the next merge or manual redeploy. To close it: create a Vercel Deploy Hook (project settings, Git, Deploy Hooks), save its URL as the GitHub secret `VERCEL_DEPLOY_HOOK`, and add a last step to the workflow: `curl -X POST "$VERCEL_DEPLOY_HOOK"`.

## Everyday operations

```bash
npm ci
npm run check            # lint + typecheck + build (uses catalog/*.jsonl without the database variable)
npm run db:check         # needs NEON_DATABASE_URL; all checks must pass
npm run db:status        # what is loaded
npm run db:facts -- --list   # open conflicts with their ids
npm run db:export        # write catalog/*.jsonl from the database (do this in a branch, PR, merge)
npm run db:promote       # dry run of the rule that adds public-data buildings (add --apply --batch <id> to run it)
```

- **Review a conflict:** `select catalog.review_conflict(<id>, 'dismissed'|'accepted', 'your name', 'why');`
- **Fix a fact:** insert a row into `catalog.proposed_claims` (building_id, field JSON pointer, value, source_id, locator, confidence), then `select catalog.apply_claim(<claim id>, 'your name');`. Source ids come from `catalog.sources` (for example `OTI-FOOT`, `DCP-PLUTO`, `WIKIDATA`).
- **Add a building:** `catalog.candidates`, then `review_candidate`, then `accept_candidate` (see `docs/DATABASE.md`).
- **Undo the bulk addition:** `npm run db:promote -- --rollback promote-2026-12 --apply` (only while those buildings have no edits or photos).
- **Add a name merge:** a line `spelling<TAB>canonical name` in `db/vocab/*.tsv`, then `npm run db:vocab`.
- **Migrations:** `db/migrations/NNNN_*.sql` through `npm run db:migrate`. After a `create or replace function` on a SECURITY DEFINER function, re-apply `alter function ... security definer set search_path = ...` and the grants (see 0016 for the pattern).
- **Backups:** the free Neon plan allows one snapshot, so back up by creating a branch from `main` (Neon console or API). Existing backups: `before-phase-4`, `before-nrhp-wikidata`, `before-city-layer`, `before-promotion`. The database can also be rebuilt from `catalog/*.jsonl` (`npm run db:load`) but that discards anything newer than the last export, so keep the export fresh (do `db:export` after any significant change).

## Neon branches

`main` (default, production), `staging` (test migrations here first; it holds Manhattan-only data and misses migrations 0014 and later, and has a known 0012 checksum mismatch, so apply new migrations to it with a one-off script), and the four backup branches above.

## Unmerged work and loose ends

- `scripts/wikidata-photos.py`: the script that published the Wikidata photos (resumable). The run was cut off before a final report, so skim its output for oddities and re-run it to finish the remaining buildings.
- Open conflicts needing a human: Ernest Flagg estate outbuildings (3 year conflicts, LPC says only "before 1909"); Trinity, Seligman and Old St. James floor counts were corrected from LPC reports (Old St. James rests on one source, spot-check it); 37 National Register pairs held for review (see PR #45).
- 10 standing buildings with no map point need a human with the city's property records: Brooklyn Tower and Steinway Hall (no separate footprint), 141-143 and 145-147 Fifth Avenue, 530 and 532-534 Broadway, Rouss Buildings I and II (shared lots), Pennsylvania Station (underground), Metropolitan Life Annex (may be gone). Four more have a medium-confidence point not applied (Lighthouse Point, 111 West 57th Street, Hearst Tower, Dime Savings Bank of Brooklyn).
- The rule that adds public-data buildings held back 1,071 with no name or address and 71 possible duplicates (`catalog.promotion_candidates()` lists them; `--allow-unlabeled` includes the unnamed ones). About 20 famous buildings Wikidata knows but the city data cannot match (Lincoln Center and Rockefeller Center parts, many museums and theaters) are not added; the pattern for adding one is in `docs/DATABASE.md` (candidate, accept, then a claim citing source `WIKIDATA` with the item id as locator so `build_wikidata_facts()` links it).
- Two registry URLs are dead (parks.ny.gov TWATerminal.pdf, wyckoffmuseum.org House-Overview.pdf): fix them in `catalog.sources` and evidence through the database.
- The Wikidata-linked fame signal drives the order in Explore (`computeFame` in `src/lib/catalog.ts`): Wikipedia language count, our tier, landmark and National Register status, height, photo. Tune it there.

## Ideas, in order of value (all free, saved in `docs/IDEAS.md`)

1. Photos for the remaining buildings; stories from LPC designation reports (needs an AI run, so cost must be agreed first).
2. Architect and style pages; "nearby buildings" on every page.
3. Building permit history (summary only, no applicant or contractor names), loaded as a typed table like `city` so it stays within free storage; it also tells us which towers were demolished.
4. Neighborhood and historic-district pages; "then and now" using the 1940s tax photos; "what's this building?" on a phone using the map.
5. National Register matching by address (184 candidates have no city building number).
6. Keep an eye on free limits: Neon 1 GiB, R2 10 GB, Vercel image quota.

## History in brief

Phase 1 to 3 (done Dec 11): moved the catalog into Neon and made the site build from it. Phase 4 (PRs #40 to #51): raw layer, normalized names, official facts, National Register, Wikidata, the whole-city footprints and tax lots, the monthly refresh, the Sources page. Dec 14 (PRs #53 to #62): last-refreshed dates, rule-based addition of 4,823 buildings, public-record facts on pages, designation filter, fame ordering, common names, 48 footprint links, 7 famous buildings added. The Top 100 page and "Surprise me" were built and removed again at Jake's request (he finds that style corny; keep the tone plain).
