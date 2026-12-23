# AGENTS.md — SkyInfoLine

SkyInfoLine is a sourced architectural catalog of New York City. Live at https://skyinfoline.dcldev.com.

## Stack
- Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, MapLibre GL JS.
- The local site needs no Sanity, hosted database, keys, or external image service.

## Layout
- **Routes:** `/` is the map home (3D map, time slider, building card). `/styles`, `/architects`, `/eras` (plus `[slug]` pages) and `/buildings` are the Browse section; `/buildings/[id]` is the building reference page. `/explore` (list/map search) and `/lower-manhattan-3d` remain available; `/skyline`, `/sources`, and legal pages are unchanged.
- `src/app/` holds the App Router pages; `src/components/` holds map, reference, and legacy explore UI. The playful look lives in `src/components/play/` and `src/app/playful.css` (loaded after `globals.css`); new pages should build on those. `scripts/play-map-e2e.mjs` clicks through Map and Browse in a real browser.
- `src/lib/` reads the catalog, atlas data, search, and presentation helpers.
- `catalog/` contains inputs from the versioned catalog research release.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) maps routes, the five maps, data loaders, and scripts to the files that implement them.

## Commands
- `npm ci`, `npm run dev`, `npm run check`. Use the Node version in `.nvmrc`.
- **The Neon database is the source of truth** (Phase 3). Vercel Production and Preview builds pull a snapshot of it when `CATALOG_DATABASE_URL` (a read-only login) is set; local builds without it read `catalog/*.jsonl`, which is an export (`npm run db:export`) and must not be edited by hand. Change data through the database write functions. See docs/DATABASE.md.

## Methods
- [docs/METHODS.md](docs/METHODS.md): how to add or verify a building and how to find, check and publish photos.
- [docs/DATABASE.md](docs/DATABASE.md): the Neon Postgres copy of the catalog, its tables, and how agents propose new buildings and facts (tasks, candidates, claims). Commands: `npm run db:migrate`, `db:load`, `db:check`, `db:status`.
- [docs/GUIDE.md](docs/GUIDE.md): plain-language summary of what is built, how to test it, and what Jake decides.
- [docs/ROADMAP.md](docs/ROADMAP.md): the plan to make the database the source of truth and run agents against it, in phases. Pick up work from there.

## Gotchas
- Treat the catalog IDs and evidence paths as stable. Never merge two buildings solely because they share an address.
- Review the source and vintage before showing an approximate historical location, reported status or conflicting dimension.
- The Skyscraper Museum's Ten & Taller index, CTBUH and the AIA Guide are normal citable sources (Jake's decision: the site is non-commercial, for him and friends, though public). Use their facts as evidence and link the source wherever it is cited. Don't copy their prose, captions or images wholesale. `catalog/holds.json` lists records kept out of the site, with reasons.
- Vercel is connected to `jakedcl/skyinfoline`. Review changes on branch previews. The `main` branch serves the public site.

## Building photos

### Data model
- `catalog/buildings.jsonl`: 1,952 buildings, keyed by `id` (`nyc-<uuid>`). IDs are stable; never merge two buildings only because they share an address.
- `catalog/building-photos.jsonl`: one row per published photo, joined to a building by `entity_id`. **The first row for a building is its lead photo**; later rows fill the gallery in file order. `src/lib/catalog.ts` groups rows by `entity_id` and keeps file order, and `src/app/buildings/[id]/page.tsx` splits them into `[leadPhoto, ...galleryPhotos]`. Current order within a building: modern photo(s) first, then the 1940s tax photo, then the 1980s tax photo.
- Row fields (all rows have all of them): `entity_id, url, title, creator, credit, rights, license_url, depicted_date, path, width, height, alt, caption, changes`.
  - `url` is the source page (Commons file page or photos.1940s.nyc item). `path` is the absolute public R2 URL of the published copy.
  - Tax-photo `credit` reads like `<address>, <borough> (1940s tax photo), 1940s Tax Photographs, Courtesy of the Municipal Archives, City of New York`. Commons rows use `credit: "Wikimedia Commons"`, with the author in `creator`.
  - `depicted_date` is `{start, end, precision, approximate}` with `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. **Never write `00` for an unknown month or day** (for example `2020-00-00`): `showDate` in `src/lib/presentation.ts` passes it to `Intl.DateTimeFormat`, which throws "Invalid time value", and the build fails. Use `precision: "year"` with `YYYY`, or `null`.
- Images render with `next/image` `unoptimized` (`src/components/building-photos.tsx`, `building-photo-gallery.tsx`), so they come straight from R2 and don't use Vercel Image Optimization. That quota (5,000 transformations a month) is shared across Jake's Vercel team. Keep `unoptimized`.
- `scripts/prepare-catalog.mjs` regenerates the other catalog tables from the research release and leaves `building-photos.jsonl` alone.

### Photo storage (Cloudflare R2)
- Bucket `skyinfoline-photos` in the Cloudflare account **"jakedcl"**, ID `a166171f653a3f2047edddf97c7fa655` (moved there from the old "skyinfoline" account `8fae207e5b4a1719e19dea4700e7d9f1` on Dec 21, 2026).
- Public base: `https://skyinfoline-photos.dcldev.com` (custom domain on the bucket; the old `r2.dev` URL is being retired). Key format: `building-photos/<building id>/<file>.webp`.
- Published copies: WebP, at most 1200 px on the long side, quality 80, metadata stripped (apply EXIF orientation first). Object `Cache-Control: public, max-age=31536000, immutable`, so never overwrite a key; upload a new file name instead.
- Uploading: the earlier passes uploaded through a temporary secret-protected upload Worker (direct `wrangler` uploads had returned 403). Those Workers are deleted. For future uploads, Jake will create an R2 API token (S3-compatible access key and secret) limited to this bucket in the `jakedcl` account. Use it with an S3 client such as boto3, endpoint `https://a166171f653a3f2047edddf97c7fa655.r2.cloudflarestorage.com`. Keep the keys in environment variables, never in the repo.
- Keep HEAD checks at concurrency 8 or less, with retries and backoff. A 429 means throttling, not a missing file.
- Removing a photo row from the repo doesn't delete the R2 object. Leave R2 objects in place unless Jake says otherwise.

### Rules
- Licensed sources only: Wikimedia Commons, Wikidata, Openverse/Flickr Creative Commons, and NYC Municipal Archives tax photos (non-commercial use with credit).
- No Google Images, Street View or real-estate sites.
- Never contact photographers.
- The site and repo are public.
- Work on a branch, open a PR, and check the Vercel preview. **Never merge without Jake's OK.** No AI co-author lines.
- No paid API or service spend (for example OpenAI vision) without Jake's explicit OK and a stated cost.

### Lessons from the photo passes
- Decide which building a photo shows from Commons/Wikidata metadata: the address or name in the file title, the building's own Commons category, Wikidata P18/P373, and the photo's coordinates against the building's address.
- gpt-4o-mini got building identity wrong about 40% of the time, even when shown the tax photo or the file metadata. Use it only to check that a photo is an exterior view, not a close-up, shows the whole building, and is good quality.
- Watch for different buildings with the same name: Childs restaurants (Coney Island vs Woodside), St. George's churches, Lord & Taylor stores, two Churches of the Transfiguration, P.S. 166 in Manhattan vs Queens, and neighboring mansions (Trevor vs Hammond).
- Tax photos are matched by tax lot (BBL), so they can show a predecessor building on the same lot.
- A metadata audit of PR #26's 315 photos found 35 suspects. A free follow-up sorted them into 33 definitely wrong (removed in #27) and 2 correct under another name (kept: Regina Angelorum = Cristo Rey HS, St. Paul RC in East Harlem).

### Status after PR #27 (merged Dec 8, 2026, 2fdcf9b)
- 1,625 of 1,952 buildings have at least one photo (the database check on Dec 10 counted 327 without one, 193 of them standing; the 152 broken down below are from the earlier run, before the museum-index records were added). 864 lead with a modern photo and 761 lead with a tax photo.
- 152 buildings have no photo. From the earlier tax-photo run: 67 had no Archives photo for the lot, 35 had no BBL to look up, 27 had a lot photo whose address didn't match, 22 had a lot photo showing a predecessor, and 1 (175 Belden Street House) had a Commons photo showing a mailbox reading 173, so it may be 173 Belden.
- No licensed exterior photo tied by metadata has been found yet for those 152 or for the 761 tax-lead buildings. About 480 of the tax-lead buildings have unreviewed "maybe" candidates from vision checks.
- The 47 "plausible" PR #26 photos (nearby coordinates, no contradiction, or a known alias) stay, as Jake decided.
- Dec 9 review pass: the ~480 "maybe" tax-lead candidates (1,029 files, 482 buildings) were reviewed with free metadata checks plus looking at each image, no paid vision. 73 buildings got a modern lead photo (now 937 modern-lead, 688 tax-lead, still 152 with no photo). Most rejects were records that are one of many buildings in a complex or row, where a group photo cannot identify one building; those are left on their tax photo on purpose. Rule used: a photo may lead a building only if the metadata ties it to that building's own address or name, never on looks alone.
- Open ideas: move the photo list to a database later; the Openverse/Flickr CC search stalled and wasn't finished.

Working data, review decisions and scripts from the photo passes are outside the repo, in the handoff package `skyinfoline-handoff-v2` (see its README). Building research data is in Jake's `skyinfoline-research` zip.
