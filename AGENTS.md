# AGENTS.md — SkyInfoLine

SkyInfoLine is a sourced architectural catalog of New York City. Live at https://skyinfoline.dcldev.com. The site and repo are public.

## Read first
1. This file.
2. [docs/DECISIONS.md](docs/DECISIONS.md): what the site is for, what was already decided or rejected, and what you may decide without Jake.
3. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): start with "Where new work goes" and "If you're changing X".

Then only what the task touches:

| Task | Read |
| --- | --- |
| Database, imports, agent proposals | [docs/DATABASE.md](docs/DATABASE.md) |
| Adding or verifying a building | [docs/METHODS.md](docs/METHODS.md) |
| Photos | [docs/PHOTOS.md](docs/PHOTOS.md), then the photo steps in METHODS |
| What to work on next | [docs/ROADMAP.md](docs/ROADMAP.md) (the plan), [docs/IDEAS.md](docs/IDEAS.md) (not committed to) |

[docs/GUIDE.md](docs/GUIDE.md) is Jake's plain-language summary. `docs/proposals/` holds findings for review, and `docs/archive/` holds old snapshots. Neither describes the current site.

If two docs disagree, trust the code first, then DECISIONS.md. Fix the wrong doc in the same PR.

## Stack
Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, MapLibre GL JS. Neon Postgres holds the catalog, Cloudflare R2 holds photos and 3D tiles, and Vercel hosts the site. Running it locally needs no keys or database.

## How data flows
Neon `main` → `scripts/pull-catalog.mjs` at build time → files → static pages. The running site never queries the database, so a data change shows after the next build. Without `CATALOG_DATABASE_URL`, builds read `catalog/*.jsonl`, an export that can lag behind Neon and has no public-record facts.

## Commands
Use the Node version in `.nvmrc`.
- `npm ci`, `npm run dev`
- `npm run check`: docs check, lint, types, atlas tests and build. Run it before you push.
- `node scripts/play-map-e2e.mjs`: browser tour of Map and Browse. Playwright is not a project dependency, so install it separately.

## Rules
- **Never merge without Jake's OK.** Work on a branch, open a draft PR, and check the Vercel preview. `main` is the live site.
- **No AI co-author lines** in commits or PRs.
- **No paid API, service or plan** without Jake's explicit OK and a stated cost.
- **Never edit `catalog/*.jsonl` by hand.** Change data through the database write functions.
- **Building IDs (`nyc-<uuid>`) and evidence paths are stable.** Never merge two buildings only because they share an address.
- **Every fact needs a source.** Check the source and its date before showing an approximate historical location, a reported status or a conflicting dimension. Keep both values when sources conflict.
- **The Skyscraper Museum's Ten & Taller index, CTBUH and the AIA Guide are normal citable sources.** Link them where cited. Don't copy their prose, captions or images wholesale.
- **`catalog/holds.json` lists records kept off the site,** with reasons. Don't re-add them without new evidence.
- **Licensed photos only.** No Google Images, Street View or real-estate sites. Never contact photographers.
- **Keep `unoptimized` on `next/image`.** Vercel's image quota is shared across Jake's team.
- **Never write `00` for an unknown month or day.** It breaks the build.

## Keep the docs true
`npm run docs:check` runs in CI. It fails when a source file or script is missing from ARCHITECTURE.md, or when a doc names a file that doesn't exist. When Jake makes a product decision, add it to DECISIONS.md in the same PR.
