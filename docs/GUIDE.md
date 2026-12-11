# Guide: what's built and how to use it

Plain-language version, for Jake. Details are in `docs/DATABASE.md` and the plan is in `docs/ROADMAP.md`.

## The short version

- **Live now:** the website builds from the Neon database (Phase 3, merged in #39). The site looks the same; the data now comes from the database.
- **Built but not live (Phase 4, "the data foundation"):** the database can load NYC's public datasets, give one name to each architect, style and building type, attach official facts to our buildings, and list where official data disagrees with ours. All of it is tested on the Neon **`staging`** branch only. Neon `main` and the website are untouched.
- **Nothing was merged or spent overnight.** The Phase 4 work is a stack of draft PRs that wait for your OK.

## The pull requests (merge in this order, only when you're happy)

| PR | What it is |
| --- | --- |
| #40 | The updated plan (`docs/ROADMAP.md`) and your product ideas (`docs/IDEAS.md`). Docs only. |
| #41 | The raw layer: public datasets are copied into the database whole, and each monthly load records what changed. A bad load is refused. |
| #42 | Normalized names: "McKim, Mead & White [Stanford White]" and its variants become one firm, with Stanford White as the member. Same for styles, types and uses. |
| #43 | Building footprints and PLUTO (tax lots) as sources; a cleanup function for old history. |
| #44 | Official facts, the conflict list, LPC designation report links, the monthly refresh job, its limited login, location suggestions, and this guide. |

Each PR builds on the one before. Merging changes nothing in the database by itself: after merging, the migrations and the first loads are run on Neon `main` (I can do that when you say so).

## What Phase 4 found (on staging)

- **Official facts:** about 28,600 facts attached to researched buildings: roof heights and map points from footprints; floors, year built, zoning and lot size from PLUTO (labeled as *lot* facts); architect, style, material and dates from the LPC database; landmark designation and a link to the LPC designation report PDF for about 1,650 buildings.
- **Conflicts:** 47 places where the city's data disagrees with ours (mostly year built and floors). Examples: Henry Miller's Theater, 1917 (ours) vs 2005 in PLUTO, because the theater was rebuilt behind its facade; AT&T Building, 1978 vs 1984. These are a review list. Nothing is overwritten.
- **Names:** 1,386 architect mentions become 674 people and firms. 12 known spellings were merged by hand (for example "Sanford White" → Stanford White). 7 pairs are still uncertain (for example Berlenbach Jr. vs Sr.) and are left separate until you decide.
- **Missing map points:** 38 standing buildings have no map point. The location suggester found a safe match for 6 of them. The others need a person to check them: most have no address recorded, or the city's building ID already belongs to another of our records (for example the old and new building on one site). Never merge those automatically.
- **City data is noisy:** PLUTO says "year built 0" or exactly "1900" for 16% of Manhattan lots. Those values are ignored, not trusted.

## How to test it yourself

You need a Neon connection string in your terminal. Get it from the Neon console (project → branch **staging** → Connect). Never paste it into chat.

```bash
export NEON_DATABASE_URL='<staging connection string from the Neon console>'
```

```bash
npm run db:check
```
All checks should pass.

```bash
npm run db:facts -- --list
```
This prints the open conflicts with their ids.

```bash
npm run db:locations -- locations.tsv
```
This writes the map-point suggestions to `locations.tsv`. Open it in a spreadsheet.

```bash
npm run db:vocab -- --dry-run --report review.txt
```
This writes the names review list to `review.txt` (merges, uncertain pairs, unreadable strings).

```bash
npm run db:ingest -- lpc_historic_districts
```
Re-runs a small load. It should report 0 added, 0 changed, 0 removed, which proves a repeat load is safe.

In the Neon SQL editor (staging), some quick looks:

```sql
select field, count(*) from catalog.official_facts group by 1 order by 2 desc;
select b.name, c.field, c.curated_value, c.official_value, c.detail
  from catalog.conflicts c join catalog.buildings b on b.id = c.building_id where c.status = 'open';
select source, status, rows_added, rows_changed, rows_removed, finished_at from raw.loads order by id desc limit 10;
```

## How to use it day to day (after merging)

- **Review a conflict:** `select catalog.review_conflict(<id>, 'dismissed', 'jake', 'why');` Use `dismissed` when our value is right, or `accepted` when the city's value is right (then fix the record). Your decision sticks through every monthly refresh.
- **Monthly refresh:** runs by itself on the 3rd of each month once the secret below is set. You can also run it from GitHub → Actions → "Monthly data refresh" → Run workflow. Its summary page shows what changed.
- **Add a name merge:** add a line `spelling<TAB>canonical name` to `db/vocab/designer.tsv` (or `style.tsv` and so on) in a PR.

## What only you can decide

1. **Merge #40 → #44** (in order). Then I apply the migrations and loads to Neon `main`.
2. **Storage:** the whole city (footprints and PLUTO) is about 1.1 GB, above Neon's free 1 GiB. The options are to stay Manhattan-only for now (free; this is the current setting), to keep fewer columns, or to move to a paid Neon plan (I'd quote the exact monthly cost first).
3. **Monthly job login:** after the merge, create the login in the Neon console on `main` and add it as the GitHub secret `INGEST_DATABASE_URL`. Steps are in `docs/DATABASE.md` → "The monthly refresh".
4. **The 7 uncertain name pairs** and the **curated style list** (best done together).
5. **The 47 conflicts** and the **32 location "check" rows** (any time; nothing breaks while they wait).
6. **Neon `staging` branch:** keep it (recommended; it's free and is where every change is tested first) or delete it. It also holds a test login, `ingest_test`, that can be removed.

## What's next after that

The agent pilot (Phase 6 in the roadmap): agents fill what the datasets can't, such as stories from the LPC reports, photos, and announced projects. They only make proposals, which you approve.
