# Guide: what's built and how to use it

Plain-language version, for Jake. Details are in `docs/DATABASE.md`; the plan is in `docs/ROADMAP.md`.

## The short version

- **Public site:** two main tabs. **Map** (`/`) is a 3D city colored by age, with a time slider, search and a Surprise me button. **Browse** has photo tiles for **Styles**, **Architects**, **Eras** and **All buildings** (building pages at `/buildings/[id]`). The older **`/explore`** list/map UI and **`/lower-manhattan-3d`** page are still there.
- **The Neon database is the source of truth.** The site builds from a snapshot of it; the running site never queries the database.
- **Every building in the catalog gets a page.** Some pages are rich (photos, story, sourced facts) and some are sparse. Filters decide what shows where. The only real line is whether a building is in the catalog at all; ranking and promoting buildings into it is on hold.
- **Public data is loaded systematically** ("approve the rules, not the rows"): NYC footprints and tax lots for the whole city, landmark records, the National Register and Wikidata. Each fact keeps its source. Where the city's data disagrees with ours, it is flagged as a conflict, never overwritten.
- **Everything stays free.** Main is about 460 MB of Neon's free 1 GiB.

## What is live

| Piece | State |
| --- | --- |
| Raw layer for small sources (landmarks, National Register, Wikidata) | Live on `main` |
| City layer for footprints and tax lots (whole city, slim columns) | Live on `main` |
| Normalized names (architects, styles, types) | Live |
| Official facts and the conflict list | Live (about 38,500 facts) |
| Public Sources page (`/sources`) | Live |
| Atlas map home (`/`), buildings index (`/buildings`), architect/style/era indexes | Live on the atlas-reference stack (preview until merged) |
| Legacy explore (`/explore`) and Lower Manhattan 3D (`/lower-manhattan-3d`) | Still available |
| Monthly refresh job | Built; waits for the login and secret below |

## What you still need to do

1. **Create the refresh login** in the Neon SQL editor (branch `main`, database `neondb`):
   `create role ingest_bot login password '<24+ letters and digits>'; grant catalog_ingest to ingest_bot;`
   Use SQL, not the console's "Add role" button (that grants more power).
2. **Save it as a GitHub secret** named `INGEST_DATABASE_URL`, in the form `postgresql://ingest_bot:YOUR_PASSWORD@ep-floral-cake-aqxokypx-pooler.c-8.us-east-1.aws.neon.tech/neondb?sslmode=require`.
3. **Run the workflow once** (GitHub → Actions → "Monthly data refresh" → Run workflow) and tell me how it went. After that it runs by itself on the 3rd of each month.

## How to check things yourself

Get a connection string from the Neon console (project → branch → Connect). Never paste it into chat.

```bash
export NEON_DATABASE_URL='<connection string from the Neon console>'
```

```bash
npm run db:check
```
All checks should pass.

```bash
npm run db:facts -- --list
```
Prints the open conflicts with their ids.

In the Neon SQL editor:

```sql
select field, count(*) from catalog.official_facts group by 1 order by 2 desc;
select b.name, c.field, c.curated_value, c.official_value, c.detail
  from catalog.conflicts c join catalog.buildings b on b.id = c.building_id where c.status = 'open';
select source, status, rows_added, rows_changed, rows_removed, finished_at from raw.loads order by id desc limit 10;
```

## Day to day

- **Review a conflict:** `select catalog.review_conflict(<id>, 'dismissed', 'jake', 'why');` Use `dismissed` when our value is right, `accepted` when the city's is right (then the record is fixed). Decisions stick across rebuilds.
- **Add a name merge:** add a line `spelling<TAB>canonical name` to `db/vocab/designer.tsv` (or `style.tsv`, and so on) in a PR.
- **Backups:** before big changes I copy `main` to a Neon branch (`before-...`). The free plan allows only one snapshot, so branch copies serve as backups.

## Still open

- A few open conflicts need the LPC designation report (for example the Trinity and Seligman Buildings) and 37 National Register matches are held for review (see PR #45).
- Standing buildings without a map point are being reviewed.
- Next data to load: a building-permit summary per building (first and last filing, new-building and demolition filings, counts; no applicant or contractor names).
- On hold until you say go: ranking buildings by significance, promoting more buildings into the catalog, and the agent pilot (stories, photos, announced projects).
