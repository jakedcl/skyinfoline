# Architecture

How the live site on `main` is wired. Every diagram node is a file in this repo. Every arrow is an import, a dynamic import, or a `fetch` of a named route.

The running site reads catalog files. It does not query Neon. `scripts/pull-catalog.mjs` runs before `next build` (`prebuild` in `package.json`). When `CATALOG_DATABASE_URL` is set, that script writes a snapshot to `.catalog/`. Local builds without that variable read `catalog/*.jsonl`. `src/lib/catalog-files.ts` picks `.catalog` when `.catalog/buildings.jsonl` exists, otherwise `catalog`.

## Where new work goes

**Active** areas are where features go. **Maintained** areas get fixes, not features. **Legacy** areas get only breaking-bug fixes, and nothing new should import them. These labels are proposed until Jake confirms them. The open questions are in [DECISIONS.md](DECISIONS.md).

| Area | Status | Main files |
| --- | --- | --- |
| Map home (`/`) | Active | `src/components/play/play-map.tsx`, `src/lib/play-map.ts`. The little street person and "Where can I see it?" are under "How the street person and the light work", and the far zooms under "How the zoomed-out toy city works" |
| Browse (`/styles`, `/architects`, `/eras`, `/types`, `/buildings`) | Active | `src/components/play/browse.tsx`, `src/lib/browse.ts`, `src/lib/buildings-index.ts` |
| Building page (`/buildings/[id]`) | Active | `src/lib/building-reference.ts`, `src/components/building-reference/` |
| Viewing spots (`/views`) | Active | `src/app/views/view-finder.tsx` (the page), `src/lib/sightlines.ts` (the math). See "How viewing spots work" |
| Skyline View (`/skyline-view`) | Active | `src/app/skyline-view/page.tsx`, `src/components/skyline-explorer.tsx` (drag, zoom, quiz and camera), `src/components/skyline-map.tsx` (the "where you stand" map), `src/lib/skyline-view.ts` (viewpoint math, starting spots, shared URL, which way to face and how far to zoom, label placement), `src/lib/skyline-massing.ts` (which buildings show from the ground, retries, and drawing them), `src/lib/skyline-bridges.ts` (decks, towers and sketched cables). The time slider is the home map's `src/components/play/time-bar.tsx`. The home map shows the same explorer in a panel through its `street` prop |
| Skyline, Lower Manhattan 3D, Sources, legal pages | Maintained | see Routes below |
| Explore (`/explore`) | Legacy | `src/app/explore/page.tsx`, `src/components/map-panel.tsx`, `searchBuildings` in `src/lib/catalog.ts` |

Shared styles are in `src/app/globals.css`. The current look is in `src/app/playful.css`, which loads after it, so new UI builds on `playful.css`. The names `atlas-*` and `play-*` come from two redesigns. Both are live: `atlas-*` is mostly data and URLs, and `play-*` is the map and Browse UI.

## If you're changing X

**A new page**
1. Add `src/app/<route>/page.tsx` and use `pageMetadata` from `src/lib/site-metadata.ts`.
2. Add the route to `src/app/sitemap.ts`.
3. Link it from `src/components/site-header.tsx` (`BROWSE_ROUTES` if it belongs to Browse) or `src/components/site-footer.tsx`.
4. Add it to the Routes table below.

**A public-record fact on building pages**
1. The fact must exist in `catalog.official_facts` (built in the database, see [DATABASE.md](DATABASE.md)).
2. Add its field name to `fields` in `scripts/pull-catalog.mjs`. Without this, the site never receives it.
3. Format it in `publicRecordRows` in `src/lib/official-facts.ts`. `src/lib/building-reference.ts` picks it up from there.
4. Check it on a Vercel preview. Local builds without `CATALOG_DATABASE_URL` have no public-record facts.

**A researched fact** (date, architect, height): that's data, not code. Use a claim in the database. The page model is `src/lib/building-reference.ts`, and the record's shape is `src/lib/types.ts`.

**A filter**
1. The map and shared links use `src/lib/atlas-filters.ts`: the type, the empty value, reading, writing and matching.
2. If it needs a new field on map points, add it in `src/lib/atlas.ts`. Then update both `src/lib/atlas-public.ts` (packs) and `src/lib/atlas-client-data.ts` (unpacks), or the browser won't see it.
3. The shared filter vocabulary and URL codec behind the map, `/buildings` and `/explore` live in `src/lib/catalog-filter-url.ts`. Each route keeps its own URL dialect. `src/lib/filter-query.ts` encodes the fields into a query string in order and leaves out empty values.
4. `/buildings` has its own version in `src/lib/buildings-index-url.ts` and `src/lib/buildings-index.ts`. Its controls are in `src/components/atlas-reference/`. Keep `mapHomePathFromBuildingsFilters` in step so "show on map" carries the filter over.
5. Don't add it to `/explore`.

**A map layer or color on the home map**
1. Layers, sources and paint are in `src/lib/play-map.ts`. Camera, clicks and page state are in `src/components/play/play-map.tsx`. It hands parts of that work to `src/components/play/play-map-geometry.ts` (padding, distances, building camera, roof position, fit bounds), `src/components/play/use-play-map-url.ts` (address bar and Back/Forward history), `src/components/play/use-play-selection.ts` (picking, closing and the selection detail fetch) and `src/components/play/play-flat-map.ts` (starting the Leaflet fallback).
2. Things on the map with no building page (bridges, complexes) resolve through `src/lib/map-places.ts` and open `src/components/play/place-card.tsx`.
3. Check the no-WebGL fallback, `src/lib/atlas-raster.ts`.
4. Run `scripts/play-map-e2e.mjs`.

**A building whose 3D shape is wrong or unlinked:** add a reviewed link in `src/lib/shape-links.ts`, then run `npm run toy-shapes`. Special cases are in `src/lib/tower-shapes.ts`. `scripts/map-coverage.mjs` shows what's still unlinked.

**Search results or spelling:** ranking is in `src/lib/atlas-search.ts` and text matching is in `src/lib/search-text.ts`. Tests are in `src/lib/atlas.search.check.ts`.

**An architect or style that appears twice:** fix the name in `db/vocab/`, not in code. For architects, add the same pair to `catalog/architect-aliases.json`, which the architect pages read. See "Normalized names" in [DATABASE.md](DATABASE.md).

**The database's structure:** add the next numbered file in `db/migrations/`, and never edit one that has been applied. Check open PRs first so two don't use the same number.

## Diagrams

### Pages, data routes, and loaders

```mermaid
flowchart TB
  subgraph pages["Pages"]
    homePage["src/app/page.tsx<br/>/"]
    stylesPage["src/app/styles/page.tsx<br/>/styles"]
    stylesSlug["src/app/styles/[slug]/page.tsx<br/>/styles/[slug]"]
    architectsPage["src/app/architects/page.tsx<br/>/architects"]
    architectsSlug["src/app/architects/[slug]/page.tsx<br/>/architects/[slug]"]
    erasPage["src/app/eras/page.tsx<br/>/eras"]
    erasSlug["src/app/eras/[slug]/page.tsx<br/>/eras/[slug]"]
    typesPage["src/app/types/page.tsx<br/>/types"]
    buildingsPage["src/app/buildings/page.tsx<br/>/buildings"]
    buildingIdPage["src/app/buildings/[id]/page.tsx<br/>/buildings/[id]"]
    explorePage["src/app/explore/page.tsx<br/>/explore"]
    viewsPage["src/app/views/page.tsx<br/>/views"]
    districtPage["src/app/lower-manhattan-3d/page.tsx<br/>/lower-manhattan-3d"]
    skylinePage["src/app/skyline/page.tsx<br/>/skyline"]
    skylineViewPage["src/app/skyline-view/page.tsx<br/>/skyline-view"]
    sourcesPage["src/app/sources/page.tsx<br/>/sources"]
    privacyPage["src/app/privacy/page.tsx<br/>/privacy"]
    accessibilityPage["src/app/accessibility/page.tsx<br/>/accessibility"]
  end

  subgraph dataRoutes["Data routes"]
    pointsRoute["src/app/data/points.json/route.ts<br/>/data/points.json"]
    searchRoute["src/app/data/search.json/route.ts<br/>/data/search.json"]
    outlinesRoute["src/app/data/outlines.json/route.ts<br/>/data/outlines.json"]
    selectionRoute["src/app/data/selection/route.ts<br/>/data/selection"]
  end

  subgraph loaders["Data loaders"]
    catalogTs["src/lib/catalog.ts"]
    catalogFiles["src/lib/catalog-files.ts"]
    atlasPublic["src/lib/atlas-public.ts"]
    atlasTs["src/lib/atlas.ts"]
    officialFacts["src/lib/official-facts.ts"]
    atlasOutlines["src/lib/atlas-outlines.ts"]
    atlasReference["src/lib/atlas-reference.ts"]
    browseTs["src/lib/browse.ts"]
    buildingsIndex["src/lib/buildings-index.ts"]
    buildingReference["src/lib/building-reference.ts"]
    selectionDetail["src/lib/atlas-selection-detail.ts"]
    districtTs["src/lib/district.ts"]
    atlasHomeData["src/lib/atlas-home-data.ts"]
    vocabNormalize["src/lib/vocab-normalize.ts"]
    atlasVocabulary["src/lib/atlas-vocabulary.ts"]
    atlasSlugs["src/lib/atlas-slugs.ts"]
    atlasFilters["src/lib/atlas-filters.ts"]
  end

  homePage --> atlasTs
  homePage --> atlasHomeData
  atlasHomeData --> atlasTs
  atlasHomeData --> catalogTs

  stylesPage --> browseTs
  architectsPage --> browseTs
  erasPage --> browseTs
  typesPage --> browseTs
  stylesSlug --> atlasReference
  stylesSlug --> browseTs
  architectsSlug --> atlasReference
  architectsSlug --> browseTs
  erasSlug --> atlasReference
  erasSlug --> browseTs
  buildingsPage --> buildingsIndex
  buildingsPage --> atlasReference
  buildingIdPage --> catalogTs
  buildingIdPage --> buildingReference

  explorePage --> catalogTs
  districtPage --> districtTs
  skylinePage --> catalogTs
  sourcesPage --> catalogTs
  sourcesPage --> catalogFiles

  pointsRoute --> atlasPublic
  searchRoute --> atlasPublic
  atlasPublic --> atlasTs
  outlinesRoute --> atlasOutlines
  selectionRoute --> selectionDetail

  atlasTs --> catalogTs
  atlasTs --> atlasVocabulary
  catalogTs --> catalogFiles
  officialFacts --> catalogFiles
  buildingReference --> atlasVocabulary
  catalogFiles --> vocabNormalize
  atlasVocabulary --> catalogFiles
  atlasVocabulary --> officialFacts
  atlasVocabulary --> vocabNormalize
  atlasReference --> atlasSlugs
  atlasFilters --> atlasSlugs
  buildingReference --> atlasSlugs
  buildingsIndex --> atlasSlugs
  selectionDetail --> atlasSlugs
  selectionDetail --> atlasVocabulary
  homePage --> atlasSlugs
  atlasTs --> officialFacts
  atlasTs --> vocabNormalize
  catalogTs --> officialFacts
  atlasOutlines --> catalogTs
  atlasOutlines --> atlasTs
  atlasReference --> atlasTs
  atlasReference --> catalogTs
  atlasReference --> officialFacts
  atlasReference --> vocabNormalize
  browseTs --> atlasReference
  browseTs --> catalogTs
  buildingsIndex --> catalogTs
  buildingsIndex --> atlasReference
  buildingsIndex --> atlasTs
  buildingsIndex --> officialFacts
  buildingsIndex --> vocabNormalize
  buildingReference --> catalogTs
  buildingReference --> atlasTs
  buildingReference --> officialFacts
  buildingReference --> vocabNormalize
  selectionDetail --> catalogTs
  selectionDetail --> atlasTs
  selectionDetail --> officialFacts
  selectionDetail --> atlasReference
  selectionDetail --> atlasOutlines
  selectionDetail --> vocabNormalize
  districtTs --> catalogTs
```

`src/app/layout.tsx` wraps every page. It imports `src/components/atlas-search-provider.tsx`, `src/components/site-header.tsx`, and `src/components/site-footer.tsx`. `src/components/dcl-dev-mark.tsx` is the linked DCL Dev agency image used in `src/components/site-footer.tsx`. `src/app/privacy/page.tsx` imports `src/lib/site-metadata.ts`. `src/app/accessibility/page.tsx` imports that helper and `next/link`.

`src/app/explore/page.tsx` still imports `src/components/map-panel.tsx`. A request with `view=map` redirects to `/` before that map can render, so the explore list is what `/explore` currently shows.

### Browser fetches

```mermaid
flowchart LR
  homePage["src/app/page.tsx<br/>/"]
  preload["src/components/atlas-home-preload.tsx"]
  warmup["src/lib/atlas-home-warmup.ts"]
  playMap["src/components/play/play-map.tsx"]
  clientData["src/lib/atlas-client-data.ts"]
  palette["src/components/search-palette.tsx"]
  provider["src/components/atlas-search-provider.tsx"]
  layoutTs["src/app/layout.tsx"]
  pointsRoute["src/app/data/points.json/route.ts<br/>/data/points.json"]
  searchRoute["src/app/data/search.json/route.ts<br/>/data/search.json"]
  outlinesRoute["src/app/data/outlines.json/route.ts<br/>/data/outlines.json"]
  selectionRoute["src/app/data/selection/route.ts<br/>/data/selection"]
  atlasSearch["src/lib/atlas-search.ts"]
  selectionUrl["src/lib/atlas-selection-url.ts"]

  homePage --> preload
  homePage --> playMap
  preload --> warmup
  warmup --> clientData
  playMap --> clientData
  playMap -->|"fetch /data/selection"| selectionRoute
  clientData -->|"fetch /data/points.json"| pointsRoute
  layoutTs --> provider
  provider --> palette
  palette -->|"fetch /data/search.json"| searchRoute
  palette --> atlasSearch
  palette --> selectionUrl
  playMap --> selectionUrl
```

`src/app/page.tsx` also preloads `/data/points.json` with a `<link rel="preload">`. `/data/outlines.json` remains available, but the old browser loader was removed in #95; no live client currently fetches it. The selection route is fetched by `src/components/play/play-map.tsx`. `src/components/play/building-card.tsx` and `src/components/play/then-now.tsx` import types from `src/lib/atlas-selection-detail.ts`.

Search hits use `src/lib/atlas-selection-url.ts` to build a `/` URL. When the home map is on screen, `play-map.tsx` registers a map target on the search provider so a hit can select the building without a navigation.

### Six maps

```mermaid
flowchart TB
  subgraph homeMaps["Home maps"]
    homePage["src/app/page.tsx<br/>/"]
    playMap["src/components/play/play-map.tsx"]
    playMapStyle["src/lib/play-map.ts"]
    playCallouts["src/lib/play-callouts.ts"]
    playTime["src/lib/play-time.ts"]
    towerShapes["src/lib/tower-shapes.ts"]
    shapeLinks["src/lib/shape-links.ts"]
    nycTiles["src/lib/nyc-buildings-tiles.ts"]
    atlasRaster["src/lib/atlas-raster.ts"]
    buildingCard["src/components/play/building-card.tsx"]
    thenNow["src/components/play/then-now.tsx"]
    timeBar["src/components/play/time-bar.tsx"]
    warmup["src/lib/atlas-home-warmup.ts"]
    mapStyle["src/lib/map-style.ts"]
  end

  subgraph otherMaps["Other maps"]
    explorePage["src/app/explore/page.tsx<br/>/explore"]
    mapPanel["src/components/map-panel.tsx"]
    buildingIdPage["src/app/buildings/[id]/page.tsx<br/>/buildings/[id]"]
    article["src/components/building-reference/building-reference-article.tsx"]
    infobox["src/components/building-reference/building-infobox.tsx"]
    miniMap["src/components/building-reference/building-mini-map.tsx"]
    districtPage["src/app/lower-manhattan-3d/page.tsx<br/>/lower-manhattan-3d"]
    district3d["src/components/district-3d.tsx"]
    mapBasemap3d["src/lib/map-basemap-3d.ts"]
    mapPins["src/lib/map-pins.ts"]
    mapBootstrap["src/lib/map-bootstrap.ts"]
  end

  homePage --> playMap
  playMap --> playMapStyle
  playMap --> playCallouts
  playMap --> playTime
  playMap --> towerShapes
  towerShapes --> shapeLinks
  playMap --> nycTiles
  playMap --> warmup
  playMap --> buildingCard
  playMap --> timeBar
  playMap -.->|"dynamic import"| atlasRaster
  playMapStyle --> nycTiles
  playMapStyle --> towerShapes
  playMapStyle --> playTime
  buildingCard --> thenNow
  timeBar --> playTime
  warmup --> mapStyle

  explorePage --> mapPanel
  mapPanel --> mapBasemap3d
  mapPanel --> mapPins
  mapPanel --> mapStyle

  buildingIdPage --> article
  article --> infobox
  infobox --> miniMap
  miniMap --> mapBasemap3d
  miniMap --> mapPins
  miniMap --> mapStyle

  districtPage --> district3d
  district3d --> mapStyle
  district3d --> mapPins

  mapBasemap3d --> nycTiles
  mapBasemap3d --> mapPins
```

The six map implementations:

| Map | File | Where it is used |
| --- | --- | --- |
| Home 3D | `src/components/play/play-map.tsx` | `/` |
| Leaflet fallback | `src/lib/atlas-raster.ts` | `/` when WebGL is missing; `play-map.tsx` loads it with a dynamic import |
| Explore MapLibre | `src/components/map-panel.tsx` | imported by `/explore`; `view=map` currently redirects to `/` |
| Building mini-map | `src/components/building-reference/building-mini-map.tsx` | `/buildings/[id]` |
| Lower Manhattan 3D | `src/components/district-3d.tsx` | `/lower-manhattan-3d` |
| Viewing spots | `src/app/views/view-map.tsx` | `/views`; MapLibre, loaded with a dynamic import. Not in the diagram above |

`play-map.tsx` starts MapLibre through `src/lib/atlas-home-warmup.ts`, applies `playMapStyle` from `src/lib/play-map.ts`, and registers the PMTiles protocol from `src/lib/nyc-buildings-tiles.ts`. The home map draws NYC building tiles from R2. `map-panel.tsx`, `building-mini-map.tsx`, and `district-3d.tsx` share their MapLibre startup through `src/lib/map-bootstrap.ts`: it lazy-loads MapLibre, sets the worker, creates the map on `blankStyle` from `src/lib/map-style.ts`, fetches `baseStyle` (OpenFreeMap positron) with a 3.5-second abort, and handles fallback and disposal. Cameras, layers, controls and selection stay in each caller. `district-3d.tsx` extrudes OpenFreeMap `render_height` values. `map-panel.tsx` and `building-mini-map.tsx` call `withExploreBasemapBuildings` without `{ nycBuildings: true }`, so those two maps also extrude OpenFreeMap buildings unless a caller opts into the NYC tiles.

### How the street person and the light work

The home map does what `/skyline-view` and `/views` do, without leaving the map. Neither part loads until someone uses it.

- **Street person.** `src/components/play/street-guy.tsx` is the Fly button you drag or tap (the home map puts it in the Map tab's place through `MainTabs` in `src/components/site-header.tsx`), and the person on the map with a fan for what they see. `src/components/play/use-street.ts` holds where they stand and handles dropping, walking and leaving. `src/components/play/street-panel.tsx` shows `src/components/skyline-explorer.tsx` in a panel. The worker finds the nearest public place to stand (`standAt` in `src/lib/sightlines-study.ts`) and how far the way is clear in each direction, which decides where the person faces and how a step follows the street. New Jersey is allowed here, because this only asks what a person sees, not which spots are best.
- **Light.** `src/components/play/light-layer.tsx` paints the light for the selected building or bridge, with the same worker and math as `/views`. `src/components/play/light-show.ts` draws the beams and spreading glow for both maps, `src/components/play/night.ts` turns the home map dark and back, and `src/components/play/light-subject.ts` finds the building or bridge.
- **Together.** With both on, the panel says how much of the lit building the person can see.
- **Address.** `stand=lng,lat,bearing` is the person and `light=whole`, `close` or `far` is the light (`src/lib/atlas-selection-url.ts`). Escape closes the street panel, then the light, then the card.

### How the zoomed-out toy city works

The 3D tiles start at zoom 13. Below that the home map draws a cartoon of the city instead of thousands of dots.

- **Who stands.** `src/lib/toy-city.ts` gives each patch of ground to its tallest or best-known building. There are eight sets of toys, one for every half zoom from 9 to 13, and closer sets have smaller patches. In a past year a patch goes to whatever led it then. A filter chooses again from the matching buildings only.
- **What they look like.** The outlines are the real ones, simplified, from `public/toy-shapes.json`. The browser fetches that file the first time someone zooms out past 14. A building with no shape is a plain block. Projects, and buildings that may be gone, are flat slabs.
- **How tall.** `STRETCH` and `LIFT` in the same file exaggerate heights when far out. The real buildings and bridges share the stretch, which ends at zoom 15. At night it is off, because the light is worked out from true heights.
- **Swapping sets.** `showToys` in `src/lib/play-map.ts` fades between them. The unused ones are still on the map but see-through, so clicks and hovers skip them.

Rewrite the shapes with `npm run toy-shapes` after changing the tiles, `src/lib/shape-links.ts` or `src/lib/tower-shapes.ts`.

### How viewing spots work

Everything on `/views` is worked out in the visitor's browser, so there is no server cost. The MCP server can't run it per request, so its four landmarks come from `src/lib/viewing-spots.json`. Rewrite that file with `npm run viewing-spots` after changing the math or the building tiles.

1. `src/lib/sightlines-study.ts` loads the z13 building tiles and z14 OpenFreeMap tiles around the building, out to 7 times its height (350 m to 2.6 km). A building with no shape, or a shape far shorter than its recorded height, gets a message instead of spots (`shapeFits`).
2. `src/lib/public-ground.ts` marks streets, paths, plazas and parks. It leaves out bridges, tunnels, private paths, locked parks, closed islands, and anywhere outside `src/lib/city-limits.ts`. Our building tiles stop at the city line, so every view from New Jersey would wrongly look clear.
3. `traceSightlines` in `src/lib/sightlines.ts` sends rays out from about 34 points on the building's walls. Each place gets the percent of the building it can see, compared with the same view if nothing else were built. This paints the map. It rounds walls to a grid cell, so it only suggests spots.
4. `scoreGrid` multiplies that by how well the distance suits the chosen kind of view. `bestPlaces` takes the best candidates in each direction.
5. `checkSight` in `src/lib/true-outlines.ts` measures those candidates again against the real wall outlines. Every named spot, compass slice, hover label and percentage on the page comes from this check. A named spot also has to hold up 4 m to each side.

In December 2026 the map colors were compared with the true-outline check at 4,680 places around 39 buildings, 36 of them picked at random. The average gap was 5 points, and about 1 place in 100 was off by more than 30.

### Browse and building reference

```mermaid
flowchart TB
  stylesPage["src/app/styles/page.tsx<br/>/styles"]
  stylesSlug["src/app/styles/[slug]/page.tsx<br/>/styles/[slug]"]
  architectsPage["src/app/architects/page.tsx<br/>/architects"]
  architectsSlug["src/app/architects/[slug]/page.tsx<br/>/architects/[slug]"]
  erasPage["src/app/eras/page.tsx<br/>/eras"]
  erasSlug["src/app/eras/[slug]/page.tsx<br/>/eras/[slug]"]
  typesPage["src/app/types/page.tsx<br/>/types"]
  buildingsPage["src/app/buildings/page.tsx<br/>/buildings"]
  buildingIdPage["src/app/buildings/[id]/page.tsx<br/>/buildings/[id]"]

  browseUi["src/components/play/browse.tsx"]
  nameList["src/components/play/name-list.tsx"]
  browseTs["src/lib/browse.ts"]
  indexFilters["src/components/atlas-reference/buildings-index-filters.tsx"]
  indexPagination["src/components/atlas-reference/buildings-index-pagination.tsx"]
  indexSort["src/components/atlas-reference/buildings-sort.tsx"]
  filterTokens["src/components/atlas-reference/filter-tokens.tsx"]
  buildingsIndex["src/lib/buildings-index.ts"]
  buildingsIndexUrl["src/lib/buildings-index-url.ts"]

  article["src/components/building-reference/building-reference-article.tsx"]
  infobox["src/components/building-reference/building-infobox.tsx"]
  gallery["src/components/building-photo-gallery.tsx"]
  photos["src/components/building-photos.tsx"]
  buildingReference["src/lib/building-reference.ts"]

  stylesPage --> browseUi
  stylesPage --> nameList
  stylesPage --> browseTs
  architectsPage --> browseUi
  architectsPage --> nameList
  architectsPage --> browseTs
  erasPage --> browseUi
  erasPage --> browseTs
  typesPage --> browseUi
  typesPage --> browseTs
  stylesSlug --> browseUi
  stylesSlug --> browseTs
  architectsSlug --> browseUi
  architectsSlug --> browseTs
  erasSlug --> browseUi
  erasSlug --> browseTs
  buildingsPage --> browseUi
  buildingsPage --> indexFilters
  buildingsPage --> indexPagination
  buildingsPage --> indexSort
  buildingsPage --> filterTokens
  buildingsPage --> buildingsIndex
  browseUi --> browseTs
  nameList --> browseTs
  indexFilters --> buildingsIndex
  indexPagination --> buildingsIndex
  indexSort --> buildingsIndexUrl
  filterTokens --> buildingsIndexUrl
  buildingsIndex --> buildingsIndexUrl

  buildingIdPage --> article
  buildingIdPage --> buildingReference
  article --> infobox
  article --> gallery
  article --> buildingReference
  gallery --> photos
```

`src/components/play/browse.tsx` is the shared Browse layout. The Browse index and slug pages import it. `src/app/buildings/[id]/page.tsx` does not.

## Where things live

### Routes

| Route | File | Role |
| --- | --- | --- |
| `/` | `src/app/page.tsx` | Map home: 3D map, time slider, building card, search |
| `/styles` | `src/app/styles/page.tsx` | Style index |
| `/styles/[slug]` | `src/app/styles/[slug]/page.tsx` | One style and its buildings |
| `/architects` | `src/app/architects/page.tsx` | Architect index |
| `/architects/[slug]` | `src/app/architects/[slug]/page.tsx` | One architect and its buildings |
| `/eras` | `src/app/eras/page.tsx` | Era index |
| `/eras/[slug]` | `src/app/eras/[slug]/page.tsx` | One era and its buildings |
| `/types` | `src/app/types/page.tsx` | Building-type collections |
| `/buildings` | `src/app/buildings/page.tsx` | All-buildings index with filters and sorting |
| `/buildings/[id]` | `src/app/buildings/[id]/page.tsx` | Building reference page |
| `/explore` | `src/app/explore/page.tsx` | Older list search; `view=map` redirects to `/` |
| `/lower-manhattan-3d` | `src/app/lower-manhattan-3d/page.tsx` | Lower Manhattan 3D district view |
| `/views` | `src/app/views/page.tsx` | Where any building or bridge can be seen from. `b` is a building ID or `bridge:<key>`, `look` is `close` or `far`, and `at` is a chosen spot |
| `/skyline` | `src/app/skyline/page.tsx` | Historic skyline photo |
| `/skyline-view` | `src/app/skyline-view/page.tsx` | Look around the skyline from the ground, with a quiz and camera overlay; client reads `/data/points.json`, `/data/selection`, `public/nyc-bridge-decks.geojson` and the building tiles on R2 |
| `/sources` | `src/app/sources/page.tsx` | Source list and refresh dates |
| `/privacy` | `src/app/privacy/page.tsx` | Privacy |
| `/accessibility` | `src/app/accessibility/page.tsx` | Accessibility |
| `/data/points.json` | `src/app/data/points.json/route.ts` | Map points for the browser |
| `/data/search.json` | `src/app/data/search.json/route.ts` | Search index for the palette |
| `/data/outlines.json` | `src/app/data/outlines.json/route.ts` | Catalog outlines |
| `/data/selection` | `src/app/data/selection/route.ts` | Selection detail for the home card |
| `/mcp` | `src/app/mcp/page.tsx` | How to connect AI tools to the MCP server at `/api/mcp` |

### Maps

| File | Library | Used by |
| --- | --- | --- |
| `src/components/play/play-map.tsx` | MapLibre GL JS, NYC PMTiles | `/` |
| `src/lib/atlas-raster.ts` | Leaflet, OpenStreetMap raster tiles | `/` fallback |
| `src/components/map-panel.tsx` | MapLibre GL JS | `/explore` (see note above) |
| `src/components/building-reference/building-mini-map.tsx` | MapLibre GL JS | `/buildings/[id]` |
| `src/components/district-3d.tsx` | MapLibre GL JS | `/lower-manhattan-3d` |
| `src/app/views/view-map.tsx` | MapLibre GL JS, NYC PMTiles | `/views` |

Play helpers used by the home map: `src/lib/play-map.ts`, `src/lib/play-callouts.ts`, `src/lib/play-time.ts`, `src/lib/tower-shapes.ts`, `src/lib/nyc-buildings-tiles.ts`, `src/components/play/building-card.tsx`, `src/components/play/then-now.tsx`, `src/components/play/time-bar.tsx`, `src/components/play/street-guy.tsx`, `src/components/play/light-layer.tsx`.

### Data loaders

| File | Role |
| --- | --- |
| `src/lib/catalog-files.ts` | Resolves and reads JSONL tables, alias files and optional snapshot JSON |
| `src/lib/catalog.ts` | Reads the catalog tables and decides which buildings are public |
| `src/lib/atlas.ts` | Builds map points and the search index |
| `src/lib/atlas-public.ts` | Compacts points/search payloads without changing search behavior |
| `src/lib/official-facts.ts` | Reads optional `.catalog/official-facts.json` via the shared file reader |
| `src/lib/atlas-outlines.ts` | Builds `/data/outlines.json` |
| `src/lib/atlas-selection-detail.ts` | Builds `/data/selection` |
| `src/lib/atlas-reference.ts` | Architect, style, and era indexes |
| `src/lib/browse.ts` | Browse tiles and hero photos |
| `src/lib/buildings-index.ts` | `/buildings` filters, sort, and paging |
| `src/lib/building-reference.ts` | Building page model |
| `src/lib/atlas-home-data.ts` | Home camera and the no-JavaScript fallback list |
| `src/lib/atlas-client-data.ts` | Browser fetch and hydration of `/data/points.json` |
| `src/lib/district.ts` | Lower Manhattan district buildings and shapes |
| `src/lib/vocab-normalize.ts` | Shared name keys and credit parsers |
| `src/lib/atlas-vocabulary.ts` | Server-side alias resolution and style keys, including the catalog-only chronology mode |
| `src/lib/atlas-slugs.ts` | Shared URL slug conversion, retaining the article-specific trim mode |
| `src/lib/mcp-catalog.ts` | Read-only queries behind the MCP server (`/api/mcp`): search, building detail with photo credits, nearby, viewing spots, catalog gaps |

### Map helpers

| File | Role |
| --- | --- |
| `src/lib/atlas-camera.ts` | Default camera, and the camera in the URL |
| `src/lib/atlas-device.ts` | Detects missing WebGL |
| `src/lib/atlas-home-map-data.ts` | Turns a map point into a home list row |
| `src/lib/bridge-links.ts` | Reviewed bridge records and tower links. Deck shapes are in `public/nyc-bridge-decks.geojson` |
| `src/lib/toy-city.ts` | The zoomed-out home map: which buildings stand, their shapes and exaggerated heights. Tested in `src/lib/toy-city.check.ts` |
| `src/lib/complex-links.ts` | Reviewed housing-complex member links |
| `src/lib/map-places.ts` | Resolves clicks on bridges and complexes |
| `src/lib/sightlines.ts` | How much of a building each place can see, scoring, best spots and compass directions. Pure math, tested in `src/lib/sightlines.check.ts` |
| `src/lib/public-ground.ts` | Which places are public, and their names, from OpenFreeMap tiles |
| `src/lib/true-outlines.ts` | Measures what one place can see against the real wall outlines, with no grid |
| `src/lib/city-limits.ts` | Outline of New York City, from the Department of City Planning |
| `src/lib/sightlines-study.ts`, `src/lib/sightlines.worker.ts` | Load the tiles and run the math for one building, inside a web worker |

### Shared helpers

| File | Role |
| --- | --- |
| `src/lib/types.ts` | Shape of a building record, photo, source and date |
| `src/lib/presentation.ts` | Borough, era and status names, dates, addresses and building links |
| `src/lib/building-types.ts` | Groups source building types into the short filter list |
| `src/lib/search-text.ts` | Normalizes names, addresses and queries |
| `src/lib/structured-data.ts` | schema.org data for building pages |
| `src/lib/data-sources.ts` | Public datasets listed on `/sources` |
| `src/lib/fonts.ts` | Nunito and Lilita One |

### Other components

| File | Used by |
| --- | --- |
| `src/app/views/view-finder.tsx` | `/views` page state, picker, spot list and shared URL |
| `src/app/views/view-map.tsx`, `src/app/views/night-style.ts` | `/views` map: light on the streets, beams from the roof, clicks; and its dark basemap |
| `src/app/views/eye-level.tsx` | `/views` picture of the building from the chosen spot, drawn by `src/lib/skyline-massing.ts` |
| `src/app/views/light-rose.tsx`, `src/components/play/light.ts` | `/views` compass chart; the light colors shared by the chart and both maps |
| `src/components/play/use-study.ts` | Starts the viewing-spot worker for `/views` and the home map, and keeps the last few results |
| `src/components/play/place-card.tsx` | Home map card for a bridge or complex |
| `src/components/atlas-home-list-row.tsx` | `/` list |
| `src/components/building-row.tsx` | `/explore`, `map-panel.tsx`, and the status label in the home list |
| `src/components/skyline-photo.tsx` | `/skyline` |
| `src/components/building-reference/check-fact.tsx` | Building page: note on a fact that needs checking |
| `src/components/building-reference/nearby-table.tsx` | Building page: nearby buildings |
| `src/components/building-reference/peer-cards.tsx` | Building page: related buildings |
| `src/components/building-reference/source-refs.tsx` | Building page: numbered source links |

### Scripts

| File | Role |
| --- | --- |
| `scripts/pull-catalog.mjs` | `prebuild`: snapshot Neon into `.catalog/`, or leave local builds on `catalog/` |
| `scripts/prepare-catalog.mjs` | Regenerates catalog tables from the research release; leaves `building-photos.jsonl` alone |
| `scripts/play-map-e2e.mjs` | Browser tour of Map, the street person and Browse |
| `scripts/map-coverage.mjs` | Read-only z15 tile coverage counts: white/colored shapes, groups, and areas |
| `scripts/db-migrate.mjs`, `scripts/load-catalog-db.mjs`, `scripts/check-db.mjs`, `scripts/db-status.mjs`, `scripts/db-export.mjs` | Database migrate, load, check, status, export |
| `scripts/ingest-sources.mjs` | List of approved public datasets that `scripts/ingest.mjs` loads |
| `scripts/build-vocab.mjs`, `scripts/build-facts.mjs` | Rebuild normalized names; rebuild official facts and conflicts |
| `scripts/promote-buildings.mjs` | Add public-data buildings by rule (dry run by default). On hold |
| `scripts/suggest-locations.mjs` | Suggest map points for buildings without one |
| `scripts/db-roundtrip.mjs` | Compare the database export with the files |
| `scripts/wikidata-photos.py` | Publish Commons photos linked from Wikidata |
| `scripts/map-3d-screenshots.mjs`, `scripts/map-pin-screenshots.mjs`, `scripts/profile-atlas-home.mjs` | Manual map screenshots and load timings |
| `scripts/check-docs.mjs` | Fails when this file or another doc is out of step with the code |
| `scripts/ingest.mjs` | Monthly public-data ingest, called from `.github/workflows/monthly-data-refresh.yml` |

### MCP server

Read-only MCP endpoint for AI tools at `/api/mcp` (Streamable HTTP, stateless, no Redis). Human docs are at `/mcp`. It serves the same build-time snapshot as the pages and never queries the database.

| File | Role |
| --- | --- |
| `src/app/api/mcp/route.ts` | Endpoint: body-size guard, rate limit, then `mcp-handler` |
| `src/lib/mcp-server.ts` | Tool and resource registration, input schemas, JSON output |
| `src/lib/mcp-rate-limit.ts` | Best-effort per-instance rate limit by IP |
| `scripts/toy-shapes.mts` | Rewrites `public/toy-shapes.json`, the outlines for the zoomed-out home map (`npm run toy-shapes`) |
| `scripts/viewing-spots.mts` | Rewrites the MCP server's viewing spots (`npm run viewing-spots`) |
| `scripts/mcp-smoke.mjs` | End-to-end check against local, preview or production (`npm run mcp:smoke -- <url>`) |

## Test-only helpers

`src/lib/atlas-filter-map.ts` and `src/lib/atlas-filter-facets.ts` are exercised by `atlas.check.ts` but have no current live page or component callers. PR #95 removed the old atlas footprint, columns, and map-selection modules. The two client payloads were compacted in #94; the Leaflet CSS is loaded with the fallback.
