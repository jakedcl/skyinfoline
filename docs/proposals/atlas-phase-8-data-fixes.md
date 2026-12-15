# Atlas Reference Phase 8 — data-fix proposals (review only)

**Status:** Proposals for Jake. Nothing in this document has been applied to Neon or to the live catalog.

**Data source for this pass:** Committed export `catalog/buildings.jsonl` on branch `lurk/atlas-reference-phase-1` (6,782 listed building rows after the same visibility rules as `src/lib/catalog.ts`: borough, significance, sourced evidence, no held LPC identity flags). No `.catalog/` build snapshot was present locally. **No database reads or writes** were performed (`CATALOG_DATABASE_URL` was not used).

**Supporting files** (same directory):

| File | Purpose |
| --- | --- |
| `atlas-phase-8-duplicate-summary.json` | Tier counts for duplicate pairs |
| `atlas-phase-8-duplicate-priority.csv` | 49 promoted↔researched pairs (highest priority) |
| `atlas-phase-8-architect-alias-proposals.json` | Machine-derived designer near-dup and uncertain lists |
| `atlas-phase-8-architect-alias-proposals.csv` | Human-review alias table + builder-credit raw strings |

---

## 1. Duplicate-record review list

### 1.1 Method

Pairs were generated offline from `catalog/buildings.jsonl` by:

1. **Normalized canonical name** equality (same as site search `normalize()`), with great-circle distance from `spatial.point` when both exist.
2. **Promoted vs researched** cross-match (`research.flags` contains `promoted_public_data`).
3. **Proximity + name similarity** within 30 m and ≥0.85 normalized name similarity.

**`hiddenRepeats`** (see `src/lib/catalog.ts`): 37 promoted records are already excluded from the public site because they share a normalized name with a non-promoted record within ~400 m. This proposal set flags which pairs include a hidden repeat (`hidden_repeat: true` on the promoted side). Hiding is not a merge and does not resolve catalog identity.

**Important:** Shared street address alone is never treated as proof of sameness. Pairs are listed so a human can decide; catalog IDs stay stable unless Jake approves a specific remediation path.

### 1.2 Summary counts

| Tier | Description | Pair count |
| --- | --- | ---: |
| **A** | Promoted vs researched, same normalized name, &lt;150 m | 33 |
| **B** | Promoted vs researched, same name, ≥150 m (often name collision) | 16 |
| **C** | Both researched, same name, &lt;80 m | 988 |
| **D** | Same name, &gt;500 m apart | 633 |
| **E** | Other combinations | 2,025 |
| | **Total undirected pairs** | **3,695** |

**Priority review:** see `atlas-phase-8-duplicate-priority.csv` (**49** rows = tiers A+B). **Hidden repeats involved in any pair:** 37 unique promoted building ids (matches `hiddenRepeats` size).

### 1.3 Known examples (required)

#### Bowery Savings Bank Building (42nd Street) — promoted shadow of researched record

| | Researched (site-visible) | Promoted (`hiddenRepeats`) |
| --- | --- | --- |
| **ID** | `nyc-93b2fb5d-4464-57dc-a5ba-1d0e923fbccd` | `nyc-0f92404b-e1b0-4ac6-8203-00a37205892a` |
| **Name** | Bowery Savings Bank Building | Bowery Savings Bank Building |
| **Address** | 120 East 42 Street (also 110 East 42 Street) | (no address on promoted profile) |
| **Borough** | Manhattan | Manhattan |
| **Distance** | ~35 m between map points | |
| **hiddenRepeats** | visible | **yes** — already hidden from atlas/public catalog |

**For sameness:** Same landmark name (LP-01912), same midtown block, footprint promotion duplicated an existing researched individual landmark. **Against sameness:** Promoted row lacks researched address richness; IDs must remain distinct until remediation.

**Separate building (not a pair above):** `nyc-29e2e318-e72f-5e7d-a0e1-8b519fd8484f` — **Bowery Savings Bank**, 130 Bowery (~6.4 km away). Different branch building; **do not merge** with the 42nd Street records.

#### 1005 Jerome Avenue (two researched footprints)

| | Record A | Record B |
| --- | --- | --- |
| **ID** | `nyc-0207c24d-662b-50dc-92a1-f2ec8ad55c55` | `nyc-e80a319c-f030-5a08-8cec-a823c865bece` |
| **Name** | 1005 Jerome Avenue | 1005 Jerome Avenue |
| **Address** | 1005 Jerome Avenue | 1005 Jerome Avenue |
| **Borough** | Bronx | Bronx |
| **Construction** | 1929–1931 (researched) | 1929–1931 (researched) |
| **Distance** | ~60 m | |
| **hiddenRepeats** | neither | |

**For sameness:** Identical name, address text, construction span, LPC individual landmark context; two OTI footprints on one lot/complex. **Against sameness:** Two stable IDs, two map points; may be legally separate LPC “buildings” on one campus — needs LPC designation scope review, not address merge.

#### 670 Bushwick Avenue — researched vs promoted

| | Researched | Promoted (`hiddenRepeats`) |
| --- | --- | --- |
| **ID** | `nyc-33e909e4-8aed-50ed-9424-d54a221340b5` | `nyc-6bde42b0-242a-42da-a2eb-c80129caca57` |
| **Name** | 670 Bushwick Avenue | 670 Bushwick Avenue |
| **Address** | 670 Bushwick Avenue (multi-address AKA string) | 674 Bushwick Avenue (tax-lot style) |
| **Borough** | Brooklyn | Brooklyn |
| **Construction** | 1889–1890 | ~1931 (approximate, footprint) |
| **Distance** | ~66 m | |
| **hiddenRepeats** | visible | **yes** |

**For sameness:** Same LPC individual landmark (LP-02549), same normalized name, close points. **Against sameness:** Conflicting construction years (researched row house vs promoted footprint year); different primary address strings — likely main house vs accessory footprint. Treat as identity review, not automatic merge.

#### Carnegie Hall — main campus vs promoted tower footprint

| | Researched | Promoted (`hiddenRepeats`) |
| --- | --- | --- |
| **ID** | `nyc-1fbe4143-b439-59d3-b080-e3432251ccac` | `nyc-d47388c4-fe15-43e9-b076-eac3382a9860` |
| **Name** | Carnegie Hall | Carnegie Hall |
| **Address** | 881 7 Avenue | 152 West 57 Street |
| **Borough** | Manhattan | Manhattan |
| **Construction** | 1889–1891 | ~1988 (approximate) |
| **Distance** | ~21 m | |
| **hiddenRepeats** | visible | **yes** |

**For sameness:** Same famous name, landmark LP-00278, adjacent points. **Against sameness:** Researched record documents the concert hall complex; promoted row is a tall later tower (753 ft roof in footprint data) with inconsistent construction year — almost certainly a **separate BIN** that should not share a catalog id with the hall. Prefer relating as complex/neighbor, not merge.

#### La Grange Terrace / Colonnade Row — four researched houses (intentional siblings)

Four records share the designation name but **distinct addresses** (428–434 Lafayette Street), ~9–25 m apart:

- `nyc-ad853772-ec2d-5df0-93cb-6c96bdc643c3` — 428 Lafayette  
- `nyc-6fda1225-2378-5f63-88cf-d427047243ba` — 430 Lafayette  
- `nyc-428082d6-5428-58f7-9c4d-1806a3064fd8` — 432 Lafayette  
- `nyc-653cfd8e-0772-5df0-93cb-6c96bdc643c3` — 434 Lafayette  

**For sameness:** Shared LPC ensemble name, contiguous row, same construction era. **Against sameness:** Four LPC individual house records with per-house aliases; merging would break address-level identity. **Proposal:** keep four records; optionally add `relationships` / shared alias text — **not** `merge`.

*(Six pair rows appear in tier C because each house pairs with every other house in the combinatorial list.)*

### 1.4 Tier B examples (same name, far apart — usually **not** duplicates)

These promoted↔researched pairs are visible on the site for **both** sides (`hiddenRepeats` = no) but names collide across distance:

| Researched / promoted names | Distance (m) | Proposal |
| --- | ---: | --- |
| Grace Episcopal Church | 16,496 | Different churches; keep both |
| St. James' Episcopal Church | 11,699 | Different churches; keep both |
| St. George's Church | 774 | Known homonym (AGENTS.md); keep both |
| Colony Club | 2,563 | Verify locations; likely homonym |
| 375 Pearl Street | 2,318 | FAR separated; do not merge on name |

Full list: `atlas-phase-8-duplicate-priority.csv` rows with tier `B_promoted_far_same_name`.

### 1.5 Database review paths (for later — not invoked in this phase)

When Jake approves a specific fix, use owner-role functions only (see `docs/DATABASE.md`):

| Situation | Suggested path |
| --- | --- |
| Duplicate **promoted** row for an existing researched building | Identify promotion batch via `catalog.promoted_buildings`; dry-run then `npm run db:promote -- --rollback <batch> --apply` if the promoted building has no downstream work. Re-attach public facts to the surviving id with `apply_claim` if needed. |
| Before adding or linking identity | `select * from catalog.match_building(...)` — BIN match is definitive; high name+location score needs human review. |
| Official-source disagreement | `catalog.review_conflict(id, 'accepted' \| 'dismissed', actor, reason)` then `apply_claim` if accepting city/museum value. |
| Rename only (same id) | `catalog.rename_building(building_id, new_name, source_id, locator, actor, reason)`. |
| Held promotion duplicate (never merged) | Listed in `catalog.promotion_candidates()` — counted, not promoted. |
| Complex / related buildings | `proposed_claims` on `/relationships` or aliases — **not** id merge. |

Agents must not merge rows in SQL; stable ids are invariant (`docs/METHODS.md`).

---

## 2. Architect alias proposals

Starting points: `catalog/architect-aliases.json` (17 reviewed entries, mirrored for atlas build) and `db/vocab/designer.tsv` (same 17 lines). **No new lines were added to those files in this PR.**

### 2.1 Counts

| Category | Count |
| --- | ---: |
| Reviewed aliases already in `designer.tsv` / `architect-aliases.json` | 17 |
| **New** merge proposals (`proposed_not_applied` in CSV) | 5 |
| Near-duplicate designer pairs (edit distance ≤2, from catalog scan) | 15 |
| Of those near-dups, already covered by `designer.tsv` | 10 |
| Near-dups needing a decision | 5 (incl. Berlenbach Jr/Sr) |
| Raw `people[].name` strings with builder/architect parentheses (top 50 in CSV) | 50 |
| Distinct raw designer strings (architect-role filter) | 648 |

### 2.2 Curated merges (proposed: land via PR to `designer.tsv`, then `npm run db:vocab`)

Already agreed in repo files — this phase only reaffirms they should flow through the normal PR + vocab rebuild:

Sanford White → Stanford White; Napoleon Le Brun & Son → Sons; Francis Kimball → Francis H. Kimball; William Kendall → William M. Kendall; Rudolphe → Rudolph L. Daus; Rene Chamellan → Rene Chambellan; Clarence F. True → Clarence True; Cass W. Gilbert → Cass Gilbert; Raymond M. Hood → Raymond Hood; Gordon Bunschaft → Gordon Bunshaft; Bradford Lee Gilbert → Bradford L. Gilbert; George Fuller Company → George A. Fuller Company; Alexander Stevens → Alexander H. Stevens; Charles Bunting → Charles T. Bunting; Richard Smyth → Richard P. Smyth; Hobart H. Walker → Hobart A. Walker; Thomas L. Smith → Thomas C. Smith.

### 2.3 New alias proposals (`proposed_not_applied`)

| Raw / alias | Proposed canonical | Mentions | Notes |
| --- | --- | ---: | --- |
| `McKim, Mead & White [Sanford White]` | Stanford White (member credit) | 1 | Typo in member bracket; parent firm unchanged |
| `McKim, Mead & White [William Kendall]` | William M. Kendall | 1 | Middle initial variant |
| `Skidmore, Owings & Merrill [Gordon Bunschaft]` | Gordon Bunshaft | 2 | Typo in member bracket |
| `Charles Bunting (builder)` | Charles T. Bunting | 2 | Same person as architect credit; keep builder role in parse |
| `Thomas L. Smith (builder)` | Thomas C. Smith | 1 | **Uncertain:** already a curated merge in `designer.tsv` — confirm same person vs homonym |

### 2.4 Builder-credit raw strings

116 distinct raw strings include `(builder)`, `(architect)`, `(landscape)`, etc. The vocab parser (`scripts/lib/vocab.mjs`) already splits roles; **proposal** is to leave these strings unchanged in profiles and rely on parsing for atlas grouping. The 50 most common are listed in `atlas-phase-8-architect-alias-proposals.csv` for manual spot-check (e.g. `Philo V. Beebe (builder)` ×12).

### 2.5 Keep separate (not aliases)

From catalog mention counts:

| Name | Uses | Note |
| --- | ---: | --- |
| Cass Gilbert | 8 | |
| C. P. H. Gilbert | 6 | Different architect |
| Bradford L. Gilbert | 1 | Different architect |
| Gilbert A. Schellenger | 3 | Different architect |
| Cass Gilbert, Jr. | 1 | **Decision for Jake** before any merge into Cass Gilbert |
| F. J. Berlenbach, Jr. vs Sr. | 1 each | Different people |

Full near-duplicate list: `atlas-phase-8-architect-alias-proposals.json` → `uncertain_cases`.

---

## 3. Neighborhood plan (NTA fill — proposal only)

**Current state:** `neighborhood` is `null` on **all 6,782** listed buildings in `catalog/buildings.jsonl`. The main site explore UI filters by borough, era, type, and status only (`src/app/explore/page.tsx`); building summaries expose borough but not neighborhood (`BuildingSummary` in `src/lib/types.ts`).

### 3.1 Dataset (free)

Use **NYC Department of City Planning — Neighborhood Tabulation Areas 2020**, published on NYC Open Data (Socrata):

- **Dataset:** *2020 Census Tracts (NTA)* / `nta-2020` (exact asset id to confirm at implementation time).
- **Geometry:** Multipolygon WGS84 (or NY State Plane with reprojection).
- **Fields to keep:** `nta2020` (code), `ntaname` (label), `boroname` or `borough` (cross-check against catalog borough), optionally `cdta2020` for community district context.

No paid data, no proprietary boundaries. Download via open API or quarterly dump; store in `city` schema staging similar to footprints (ingest role only).

### 3.2 Matching algorithm (proposal)

1. For each building with `spatial.point` (lat/lon), run point-in-polygon against NTA multipolygons (spatial index / PostGIS `ST_Contains` on ingest).
2. **Borough guard:** if NTA borough ≠ catalog `borough`, flag for manual review (do not auto-write).
3. **No point:** leave `neighborhood` null; surface in `task_gaps` as `no_neighborhood` if that gap is added.
4. **Waterfront / edge cases:** points falling outside all NTAs → review queue.
5. **Writes (future):** single `apply_claim` per building on `/neighborhood` with source id such as `DCP-NTA2020` and locator = NTA code (not BBL/BIN in free-text).

### 3.3 Human review

- Sample each borough (stratified by tier / landmark status).
- All borough mismatches and outside-NTA points.
- Historic districts spanning NTAs: prefer NTA containing the map point, not LPC district name.
- Do **not** backfill from Zillow, Google, or commercial geocoders.

### 3.4 UI until neighborhoods exist (Atlas Reference + main site)

| Area | Behavior |
| --- | --- |
| Building detail / atlas side panel | Show **borough** as today; show neighborhood line as **“Not yet recorded”** when `neighborhood` is null (do not hide the field). |
| Explore / atlas filters | **No neighborhood filter** until ≥95% reviewed fill or Jake enables it. |
| Search | Do not index neighborhood tokens yet. |
| Map | Optional faint NTA boundaries layer (future); out of scope for data-fix. |

---

## 4. Confirmation

- **Database writes:** none (no migrations, claims, promotion, vocab rebuild, or Neon branches).
- **Site code:** unchanged.
- **Secrets:** none added.

*Generated for Atlas Reference Phase 8 review, December 2026.*