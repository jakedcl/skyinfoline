# Architecture

How the live site on `main` is wired. Every diagram node is a file in this repo. Every arrow is an import, a dynamic import, or a `fetch` of a named route.

The running site reads catalog files. It does not query Neon. `scripts/pull-catalog.mjs` runs before `next build` (`prebuild` in `package.json`). When `CATALOG_DATABASE_URL` is set, that script writes a snapshot to `.catalog/`. Local builds without that variable read `catalog/*.jsonl`. `src/lib/catalog-files.ts` picks `.catalog` when `.catalog/buildings.jsonl` exists, otherwise `catalog`.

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

`src/app/layout.tsx` wraps every page. It imports `src/components/atlas-search-provider.tsx`, `src/components/site-header.tsx`, and `src/components/site-footer.tsx`. `src/app/privacy/page.tsx` imports `src/lib/site-metadata.ts`. `src/app/accessibility/page.tsx` imports that helper and `next/link`.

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

### Five maps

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

The five map implementations:

| Map | File | Where it is used |
| --- | --- | --- |
| Home 3D | `src/components/play/play-map.tsx` | `/` |
| Leaflet fallback | `src/lib/atlas-raster.ts` | `/` when WebGL is missing; `play-map.tsx` loads it with a dynamic import |
| Explore MapLibre | `src/components/map-panel.tsx` | imported by `/explore`; `view=map` currently redirects to `/` |
| Building mini-map | `src/components/building-reference/building-mini-map.tsx` | `/buildings/[id]` |
| Lower Manhattan 3D | `src/components/district-3d.tsx` | `/lower-manhattan-3d` |

`play-map.tsx` starts MapLibre through `src/lib/atlas-home-warmup.ts`, applies `playMapStyle` from `src/lib/play-map.ts`, and registers the PMTiles protocol from `src/lib/nyc-buildings-tiles.ts`. The home map draws NYC building tiles from R2. `map-panel.tsx`, `building-mini-map.tsx`, and `district-3d.tsx` each start MapLibre on `blankStyle` from `src/lib/map-style.ts` and fetch `baseStyle` (OpenFreeMap positron). `district-3d.tsx` extrudes OpenFreeMap `render_height` values. `map-panel.tsx` and `building-mini-map.tsx` call `withExploreBasemapBuildings` without `{ nycBuildings: true }`, so those two maps also extrude OpenFreeMap buildings unless a caller opts into the NYC tiles.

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
| `/skyline` | `src/app/skyline/page.tsx` | Historic skyline photo |
| `/skyline-view` | `src/app/skyline-view/page.tsx` | Ground viewpoint and camera alignment; client reads `/data/points.json` |
| `/sources` | `src/app/sources/page.tsx` | Source list and refresh dates |
| `/privacy` | `src/app/privacy/page.tsx` | Privacy |
| `/accessibility` | `src/app/accessibility/page.tsx` | Accessibility |
| `/data/points.json` | `src/app/data/points.json/route.ts` | Map points for the browser |
| `/data/search.json` | `src/app/data/search.json/route.ts` | Search index for the palette |
| `/data/outlines.json` | `src/app/data/outlines.json/route.ts` | Catalog outlines |
| `/data/selection` | `src/app/data/selection/route.ts` | Selection detail for the home card |

### Maps

| File | Library | Used by |
| --- | --- | --- |
| `src/components/play/play-map.tsx` | MapLibre GL JS, NYC PMTiles | `/` |
| `src/lib/atlas-raster.ts` | Leaflet, OpenStreetMap raster tiles | `/` fallback |
| `src/components/map-panel.tsx` | MapLibre GL JS | `/explore` (see note above) |
| `src/components/building-reference/building-mini-map.tsx` | MapLibre GL JS | `/buildings/[id]` |
| `src/components/district-3d.tsx` | MapLibre GL JS | `/lower-manhattan-3d` |

Play helpers used by the home map: `src/lib/play-map.ts`, `src/lib/play-callouts.ts`, `src/lib/play-time.ts`, `src/lib/tower-shapes.ts`, `src/lib/nyc-buildings-tiles.ts`, `src/components/play/building-card.tsx`, `src/components/play/then-now.tsx`, `src/components/play/time-bar.tsx`.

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

### Scripts

| File | Role |
| --- | --- |
| `scripts/pull-catalog.mjs` | `prebuild`: snapshot Neon into `.catalog/`, or leave local builds on `catalog/` |
| `scripts/prepare-catalog.mjs` | Regenerates catalog tables from the research release; leaves `building-photos.jsonl` alone |
| `scripts/play-map-e2e.mjs` | Browser tour of Map and Browse |
| `scripts/db-migrate.mjs`, `scripts/load-catalog-db.mjs`, `scripts/check-db.mjs`, `scripts/db-status.mjs`, `scripts/db-export.mjs` | Database migrate, load, check, status, export |
| `scripts/ingest.mjs` | Monthly public-data ingest, called from `.github/workflows/monthly-data-refresh.yml` |

## Test-only helpers

`src/lib/atlas-filter-map.ts` and `src/lib/atlas-filter-facets.ts` are exercised by `atlas.check.ts` but have no current live page or component callers. PR #95 removed the old atlas footprint, columns, and map-selection modules. The two client payloads were compacted in #94; the Leaflet CSS is loaded with the fallback.
