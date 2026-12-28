# Proposal: candidate housing complexes

Review file for package P5 of the catalog-coverage plan. This is a proposal only. It does not add complex records, `part_of` relationships, `complex-links.ts`, or map code. It does not write to the database.

Measured 28 Dec 2026 against `main` at `2e0e1a3`, the live site (`/data/points.json` and `/data/search.json`), the 3D tiles `nyc-buildings-3d.pmtiles` (last modified 21 Dec 2026), and free public data. Tiles were decoded with the y-flip described in the coverage plan. The Woolworth Building check passed: tile shapes land at about 40.7124, matching the catalog point.

## What Jake is asked to decide

The coverage plan leaves three decisions open. This file does not settle them.

1. **Whether complexes get their own pages.** Today the four context entities (`American Copper Buildings complex`, `World Trade Center campus`, `Hudson Terminal Buildings`, `Waldorf-Astoria, original Fifth Avenue complex`) have no public pages. A complex could stay a map grouping, or get a page like a building.
2. **Whether a complex color applies only to members with no year of their own.** Some members already have catalog years (Knickerbocker Village, First Houses, Hernandez Houses, Bracetti Plaza, Seward Park Extension, Two Bridges URA Site 7, Baruch Houses Addition / 288 Delancey Street). If the complex color always wins, those buildings would change color. If it applies only where the member has no year, already-dated members keep their own color.
3. **Which complexes come first.** The plan suggests Stuyvesant Town with Peter Cooper Village, then Knickerbocker Village, then Vladeck, then the other Lower East Side NYCHA developments. The measurements below support that order.

The plan's proposed map model keeps a member shape's own catalog id when it already has one, and falls back to the complex only when the shape has no catalog id. The open color decision is whether a complex year should also recolor members that already have a year of their own.

A later map PR, if the model in the plan is approved, would still wait for a reviewed mapping. Database records and `part_of` links wait for Jake's OK for that batch.

## How members were chosen

- **Stuyvesant Town and Peter Cooper Village** are not NYCHA. Members are the city footprints on PLUTO lots `1009720001` (Stuyvesant Town, 240 First Avenue) and `1009780001` (Peter Cooper Village, 342 First Avenue). Neighboring lots are outside those two BBLs and are not members.
- **Knickerbocker Village** members are the 14 footprints on PLUTO lot `1002530001` (100 Cherry Street).
- **NYCHA developments** use three free sources together: the Development Data Book (`evjd-dqpz`, working file `nycha.csv`), NYCHA Residential Addresses (`3ub5-4ph8`, BIN and BBL per address), and NYCHA Public Housing Developments polygons (`phvi-damg`). Footprints on those BBLs were kept when they sit on the development lot. Shared lots are split by the address-file BIN, not by lot alone.
- A tile shape is listed when its `bid` is `bin:<BIN>`, or when the city footprint overlaps an OSM shape that has no BIN. Grouped OSM shapes are marked.
- Catalog matches are by BIN from the building's footprint evidence. Live search and points were checked so promoted records on `main`'s snapshot are included. `catalog/buildings.jsonl` is an older export and is not the live catalog.

Low accessory footprints (about 9–25 ft) are listed with the residential members. Whether they take the complex color is part of the mapping review.

## Suggested order

| Order | Complex | Why it is ready | Catalog members today |
| --- | --- | --- | --- |
| 1 | Stuyvesant Town with Peter Cooper Village | Large white superblocks; no catalog records on either lot | None |
| 2 | Knickerbocker Village | The Lower East Side dot cluster; 12 catalog records, 2 OSM shapes | 12 records, all c. 1935 |
| 3 | Vladeck and Vladeck II | 24 six-story buildings, all white, none in the catalog | None |
| 4 | Other multi-building Lower East Side NYCHA | Smith, La Guardia, Rutgers, Baruch, Wald, Riis, Gompers, First Houses | First Houses already has 10 dated records |
| later | Single-building NYCHA and rehab groups | Weak as complexes; some already have pages | Several already catalogued |

Campos Plaza II and Lavanburg Homes are in the Data Book for Manhattan. The address file and the GIS polygon file used here have no Campos Plaza or Lavanburg Homes rows, so those two developments have no member list in this proposal.

## 1. Stuyvesant Town with Peter Cooper Village

Private development by Metropolitan Life, not NYCHA. Wikidata lists the pair as one neighborhood (`Q1588578`), with aliases Stuy Town and Peter Cooper Village. PLUTO keeps two tax lots and two years.

**Open question inside this item:** one complex, or two complexes that share a first-wave review.

### Years and sources

| Fact | Value | Source |
| --- | --- | --- |
| Stuyvesant Town lot | BBL 1009720001, 240 First Avenue, 39 buildings, 8,764 residential units, 13 floors | [PLUTO 64uk-42ks](https://data.cityofnewyork.us/d/64uk-42ks) |
| Stuyvesant Town PLUTO year | 1945 | PLUTO `yearbuilt` (city estimate; treat as approximate) |
| First occupancy | 1 August 1947 | [Wikipedia, Stuyvesant Town–Peter Cooper Village](https://en.wikipedia.org/wiki/Stuyvesant_Town%E2%80%93Peter_Cooper_Village), citing *The New York Times* |
| Peter Cooper Village lot | BBL 1009780001, 342 First Avenue, 23 buildings, 2,491 residential units, 15 floors | PLUTO |
| Peter Cooper Village PLUTO year | 1947 | PLUTO; matches the 1947 opening period |
| Bounds | First Avenue to Avenue C, 14th to 23rd Streets; 20th Street divides the two parts | Wikipedia |
| Street addresses | Wikipedia: 110 street addresses in 55 buildings. PLUTO: 39 + 23 buildings | Wikipedia; PLUTO |
| Wikidata | [Q1588578](https://www.wikidata.org/wiki/Q1588578) | Wikidata |
| Footprints | 39 + 23 BINs, years 1945 and 1947 | [OTI BUILDING 5zhs-2jue](https://data.cityofnewyork.us/d/5zhs-2jue) |

Year conflict to keep: PLUTO and the footprints say Stuyvesant Town 1945; Wikipedia says first tenants moved in on 1 August 1947. Building-count conflict to keep: Wikipedia's 110 street addresses and 55 buildings versus PLUTO's 39 + 23 tax-lot buildings. Do not pick one year or one building count in this proposal.

The plan's Stuyvesant Town / Peter Cooper Village box (−73.9820, 40.7280, −73.9700, 40.7380) had 432 shapes and 419 white. This pass counted 429 and 416 in the same box, within tile-edge effects. Live points inside the box are neighboring buildings (East 18th Street houses, Asser Levy Place Public Baths, 400 First Avenue, 25-00 FDR Drive, and others). None of those catalog records match a BIN on the two complex lots.

No catalog record matches a Stuyvesant Town or Peter Cooper Village BIN.

### Stuyvesant Town members

City footprints: 39. OSM tile shapes overlapping the lot: 38. Three East 20th Street footprints share OSM shape `bin:1082859`. BIN 1082883 is OSM `way:94175893`. Low BIN 1082872 overlaps OSM `bin:1082876`, which has no current city footprint.

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1082644` | 1082644 | 1009720001 | 271 AC | 1945 | 115 | — |
| `bin:1082726` | 1082726 | 1009720001 | 635 E14/ 645 E14/ 245 AC | 1945 | 115 | — |
| `bin:1082766` | 1082766 | 1009720001 | 647, 649, 651, 653, 655 E14 | 1945 | 113 | — |
| `bin:1082768` | 1082768 | 1009720001 | 6 SO/ 8 SO/ 10 SO | 1945 | 122 | — |
| `bin:1082769` | 1082769 | 1009720001 | 2 SO/ 4 SO | 1945 | 118 | — |
| `bin:1082771` | 1082771 | 1009720001 | 605 E14/ 615 E14/ 625 E14 | 1945 | 123 | — |
| `bin:1082848` | 1082848 | 1009720001 | 277 AC | 1945 | 112 | — |
| `bin:1082849` | 1082849 | 1009720001 | — | 1945 | 120 | — |
| `bin:1082850` | 1082850 | 1009720001 | 309 AC | 1945 | 110 | — |
| `bin:1082851` | 1082851 | 1009720001 | 321 AC/ 319 AC/ 315 AC | 1945 | 116 | — |
| `bin:1082859` (shared OSM shape) | 1082852 | 1009720001 | 610 E20/ 620 E20 | 1945 | 114 | — |
| `bin:1082853` | 1082853 | 1009720001 | 622 E20/ 624 E20/ 626 E20/ 628 E20 | 1945 | 114 | — |
| `bin:1082857` | 1082857 | 1009720001 | 12 SO/ 14 SO/ 16 SO | 1945 | 128 | — |
| `bin:1082858` | 1082858 | 1009720001 | 18 SO/ 20 SO | 1945 | 127 | — |
| `bin:1082859` | 1082859 | 1009720001 | 510 E20/ 520 E20 | 1945 | 118 | — |
| `bin:1082860` | 1082860 | 1009720001 | 522 E20/ 524 E20/ 526 E20 | 1945 | 122 | — |
| `bin:1082859` (shared OSM shape) | 1082862 | 1009720001 | 530 E20/ 540 E20 | 1945 | 118 | — |
| `bin:1082863` | 1082863 | 1009720001 | 310 FA | 1945 | 118 | — |
| `bin:1082864` | 1082864 | 1009720001 | — | 1945 | 10 | — |
| `bin:1082865` | 1082865 | 1009720001 | 330 FA/ 400 E20/ 410 E20 | 1945 | 112 | — |
| `bin:1082859` (shared OSM shape) | 1082866 | 1009720001 | 430 E20/ 440 E20 | 1945 | 114 | — |
| `bin:1082867` | 1082867 | 1009720001 | 442, 444, 446, 448, 450 E20 | 1945 | 112 | — |
| `bin:1082868` | 1082868 | 1009720001 | 17 SO/ 15 SO/ 11 SO | 1945 | 162 | — |
| `bin:1082869` | 1082869 | 1009720001 | 278 FA/ 276 FA/ 274 FA/ 272 FA | 1945 | 122 | — |
| `bin:1082870` | 1082870 | 1009720001 | 280 FA | 1945 | 114 | — |
| `bin:1082871` | 1082871 | 1009720001 | — | 1945 | 120 | — |
| `bin:1082876` (OSM BIN; no current city footprint for 1082876) | 1082872 | 1009720001 | — | 1945 | 14 | — |
| `bin:1082874` | 1082874 | 1009720001 | 21 SO/ 19 SO | 1945 | 127 | — |
| `bin:1082875` | 1082875 | 1009720001 | 250 FA/ 240 FA/ 405 E14 | 1945 | 119 | — |
| `bin:1082877` | 1082877 | 1009720001 | 270 FA | 1945 | 121 | — |
| `bin:1082878` | 1082878 | 1009720001 | — | 1945 | 13 | — |
| `bin:1082879` | 1082879 | 1009720001 | 435 E14/ 445 E14 | 1945 | 122 | — |
| `bin:1082880` | 1082880 | 1009720001 | 447. 449. 451. 453. 455 E14 | 1945 | 120 | — |
| `bin:1082881` | 1082881 | 1009720001 | 3 SO/ 1 SO | 1945 | 126 | — |
| `bin:1082882` | 1082882 | 1009720001 | 9 SO/ 7 SO/ 5 SO | 1945 | 122 | — |
| `way:94175893` | 1082883 | 1009720001 | 505 E14/ 515 E14 | 1945 | 113 | — |
| `bin:1082884` | 1082884 | 1009720001 | 535 E14/ 545 E14 | 1945 | 113 | — |
| `bin:1082885` | 1082885 | 1009720001 | 521 E14/ 523 E14/ 525 E14 | 1945 | 122 | — |
| `bin:1082886` | 1082886 | 1009720001 | — | 1945 | 12 | — |


Also overlapping the lot, with no matching city BIN: `way:886044254` and `way:886044255` (about 4 m). Review before mapping.

### Peter Cooper Village members

City footprints: 23. OSM tile shapes overlapping the lot: 23. Four residential buildings are OSM ways with no BIN.

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1083679` | 1083679 | 1009780001 | — | 1947 | 12 | — |
| `bin:1083680` | 1083680 | 1009780001 | 350 FA | 1947 | 141 | — |
| `bin:1083681` | 1083681 | 1009780001 | 360 FA | 1947 | 140 | — |
| `bin:1083682` | 1083682 | 1009780001 | 390 FA | 1947 | 140 | — |
| `bin:1083683` | 1083683 | 1009780001 | — | 1947 | 13 | — |
| `bin:1083684` | 1083684 | 1009780001 | 431 E20 | 1947 | 141 | — |
| `bin:1083685` | 1083685 | 1009780001 | 370 FA | 1947 | 141 | — |
| `bin:1083686` | 1083686 | 1009780001 | 420 E23 | 1947 | 141 | — |
| `bin:1083687` | 1083687 | 1009780001 | 2 PCR | 1947 | 140 | — |
| `bin:1083688` | 1083688 | 1009780001 | 441 E20 | 1947 | 140 | — |
| `way:146394812` | 1083689 | 1009780001 | 511 E20 | 1947 | 141 | — |
| `bin:1083690` | 1083690 | 1009780001 | 440 E23 | 1947 | 141 | — |
| `bin:1083691` | 1083691 | 1009780001 | 3 PCR | 1947 | 139 | — |
| `way:146394855` | 1083692 | 1009780001 | 510 E23 | 1947 | 142 | — |
| `way:146394873` | 1083693 | 1009780001 | 4 PCR | 1947 | 141 | — |
| `way:146394903` | 1083694 | 1009780001 | 5 PCR | 1947 | 141 | — |
| `bin:1083695` | 1083695 | 1009780001 | — | 1947 | 142 | — |
| `bin:1083696` | 1083696 | 1009780001 | 531 E20 | 1947 | 141 | — |
| `bin:1083697` | 1083697 | 1009780001 | 6 PCR | 1947 | 140 | — |
| `bin:1083698` | 1083698 | 1009780001 | 7 PCR | 1947 | 140 | — |
| `bin:1083699` | 1083699 | 1009780001 | 8 PCR | 1947 | 141 | — |
| `bin:1083700` | 1083700 | 1009780001 | 601 E20 | 1947 | 141 | — |
| `bin:1083701` | 1083701 | 1009780001 | 541 E20 | 1947 | 141 | — |


## 2. Knickerbocker Village

Private limited-dividend housing, not NYCHA. Wikipedia describes twelve 13-story buildings, 1,590 apartments, bounded by Catherine, Monroe, Market, and Cherry Streets. PLUTO: BBL 1002530001, 100 Cherry Street, 14 buildings, 1,590 residential units, year 1935, owner KVI Mezz Corp.

### Years and sources

| Fact | Value | Source |
| --- | --- | --- |
| PLUTO / footprint year | 1935 | PLUTO; OTI footprints |
| Catalog year | c. 1935 | Live catalog, 12 records |
| Opened | 1934 | [Wikipedia, Knickerbocker Village](https://en.wikipedia.org/wiki/Knickerbocker_Village) |
| Wikidata construction events | start 1933, end 1934 | [Q6422069](https://www.wikidata.org/wiki/Q6422069) |
| Wikidata BINs | 1077585 and 1077591 | Wikidata NYC building identification number; these are the two OSM shapes |
| PLUTO floors | 12.5 | PLUTO `numfloors`; Wikipedia says 13-story |

Year conflict to keep: city data and the catalog say 1935; Wikipedia and Wikidata say 1933–1934.

### Catalog records already on this lot

Twelve live records, all address 100 Cherry Street, all c. 1935, all lone dots (status other / unknown on the map points). The two OSM shapes carry BINs 1077585 and 1077591 but no tile `cid`, so the shapes stay white. Linking those two shapes to the two "Knickerbocker Village (100 Cherry Street)" records is a P1 map fix; coloring the whole complex is P5.

| Catalog id | Name | BIN |
| --- | --- | --- |
| `nyc-abc2975b-8f05-45bd-b9a1-9454b58f91ad` | Knickerbocker Village (100 Cherry Street) | 1077585 |
| `nyc-69357643-0ef7-4c5a-a634-50d52cf4569b` | Knickerbocker Village (100 Cherry Street) | 1077591 |
| `nyc-8a2cd9f1-7f2e-4ffc-b665-aeff934d275d` | 100 Cherry Street | 1091014 |
| `nyc-74dc2791-5ca2-4743-bd85-5b9ab84eb1e6` | 100 Cherry Street | 1091015 |
| `nyc-1f997e27-aa01-4149-ac9b-962481c17519` | 100 Cherry Street | 1091016 |
| `nyc-df9fbad8-8feb-4622-bb49-b98372613ef1` | 100 Cherry Street | 1091017 |
| `nyc-207d5996-5af9-4195-b1dd-969f5176aa93` | 100 Cherry Street | 1091018 |
| `nyc-a45ca197-1467-4f28-a6c9-96387bcbda76` | 100 Cherry Street | 1091019 |
| `nyc-73345404-4912-4f41-b7e8-6e01e050c258` | 100 Cherry Street | 1091020 |
| `nyc-5699a3e1-a9e5-4baf-9644-6094d33ed405` | 100 Cherry Street | 1091021 |
| `nyc-a9bdcf82-1758-4f6a-a275-2e76243e5820` | 100 Cherry Street | 1091022 |
| `nyc-e3a890f3-8d1d-44c9-b1c8-6a45a14dae16` | 100 Cherry Street | 1091023 |

BINs 1090005 and 1090085 are 14 ft footprints on the same lot, with no catalog record and no OSM shape found.

The 3D tiles draw the twelve residential wings as two shapes, one per courtyard block. A complex mapping would color those two shapes. The twelve catalog points would stay unless Jake wants lone dots of `part_of` members hidden.

### Members

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1077585` | 1077585 | 1002530001 | — | 1935 | 125 | Knickerbocker Village (100 Cherry Street) (`nyc-abc2975b-8f05-45bd-b9a1-9454b58f91ad`) |
| `bin:1077591` | 1077591 | 1002530001 | — | 1935 | 122 | Knickerbocker Village (100 Cherry Street) (`nyc-69357643-0ef7-4c5a-a634-50d52cf4569b`) |
| — | 1090005 | 1002530001 | — | 1935 | 14 | — |
| — | 1090085 | 1002530001 | — | 1935 | 14 | — |
| `bin:1077585` (grouped OSM shape) | 1091014 | 1002530001 | — | 1935 | 125 | 100 Cherry Street (`nyc-8a2cd9f1-7f2e-4ffc-b665-aeff934d275d`) |
| `bin:1077585` (grouped OSM shape) | 1091015 | 1002530001 | — | 1935 | 125 | 100 Cherry Street (`nyc-74dc2791-5ca2-4743-bd85-5b9ab84eb1e6`) |
| `bin:1077585` (grouped OSM shape) | 1091016 | 1002530001 | — | 1935 | 125 | 100 Cherry Street (`nyc-1f997e27-aa01-4149-ac9b-962481c17519`) |
| `bin:1077585` (grouped OSM shape) | 1091017 | 1002530001 | — | 1935 | 125 | 100 Cherry Street (`nyc-df9fbad8-8feb-4622-bb49-b98372613ef1`) |
| `bin:1077585` (grouped OSM shape) | 1091018 | 1002530001 | — | 1935 | 125 | 100 Cherry Street (`nyc-207d5996-5af9-4195-b1dd-969f5176aa93`) |
| `bin:1077591` (grouped OSM shape) | 1091019 | 1002530001 | — | 1935 | 122 | 100 Cherry Street (`nyc-a45ca197-1467-4f28-a6c9-96387bcbda76`) |
| `bin:1077591` (grouped OSM shape) | 1091020 | 1002530001 | — | 1935 | 122 | 100 Cherry Street (`nyc-73345404-4912-4f41-b7e8-6e01e050c258`) |
| `bin:1077591` (grouped OSM shape) | 1091021 | 1002530001 | — | 1935 | 122 | 100 Cherry Street (`nyc-5699a3e1-a9e5-4baf-9644-6094d33ed405`) |
| `bin:1077591` (grouped OSM shape) | 1091022 | 1002530001 | — | 1935 | 122 | 100 Cherry Street (`nyc-a9bdcf82-1758-4f6a-a275-2e76243e5820`) |
| `bin:1077591` (grouped OSM shape) | 1091023 | 1002530001 | — | 1935 | 122 | 100 Cherry Street (`nyc-e3a890f3-8d1d-44c9-b1c8-6a45a14dae16`) |


## 3. Vladeck and Vladeck II

NYCHA. The Data Book lists them as two developments. Wikipedia treats Vladeck II as the four-building companion across Cherry Street.

### Years and sources

| Development | Completed | Residential buildings | Stories | Bounding streets | Source |
| --- | --- | --- | --- | --- | --- |
| VLADECK | 1940-11-25 | 20 | 6 | Henry / Water / Gouverneur | Data Book `evjd-dqpz`; GIS `phvi-damg` TDS 006 |
| VLADECK II | 1940-10-25 | 4 | 6 | Madison / Cherry / Jackson | Data Book; GIS TDS 007 |

Wikipedia: Vladeck construction finished 20 November 1940; Vladeck II finished 25 October 1940. Wikipedia bounds Vladeck by Madison, Water, Gouverneur, and Jackson Streets; the Data Book lists Henry / Water / Gouverneur. Wikidata [Q7938212](https://www.wikidata.org/wiki/Q7938212). Footprint and PLUTO years are 1940.

Vladeck lots: 1002600001 (636 Water Street, 10 buildings), 1002600075 (668 Water Street, 8 buildings), 1002670024 (345 Madison Street, 2 buildings). Vladeck II lot: 1002630001 (14 Jackson Street, 4 buildings).

No catalog record matches these BINs. All listed tile shapes are white.

**Open question:** one Vladeck complex, or Vladeck and Vladeck II as two.

### Vladeck members

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1077520` | 1077520 | 1002600001 | — | 1940 | 56 | — |
| `bin:1077521` | 1077521 | 1002600001 | — | 1940 | 57 | — |
| `bin:1077522` | 1077522 | 1002600001 | — | 1940 | 55 | — |
| `bin:1077523` | 1077523 | 1002600001 | — | 1940 | 61 | — |
| `bin:1077524` | 1077524 | 1002600001 | — | 1940 | 58 | — |
| `bin:1077525` | 1077525 | 1002600001 | — | 1940 | 55 | — |
| `bin:1077526` | 1077526 | 1002600001 | — | 1940 | 58 | — |
| `bin:1077527` | 1077527 | 1002600001 | — | 1940 | 55 | — |
| `bin:1077528` | 1077528 | 1002600001 | — | 1940 | 56 | — |
| `bin:1077529` | 1077529 | 1002600001 | — | 1940 | 58 | — |
| `bin:1083388` | 1083388 | 1002600075 | — | 1940 | 54 | — |
| `bin:1083389` | 1083389 | 1002600075 | — | 1940 | 56 | — |
| `bin:1083390` | 1083390 | 1002600075 | — | 1940 | 55 | — |
| `bin:1083391` | 1083391 | 1002600075 | — | 1940 | 59 | — |
| `bin:1083392` | 1083392 | 1002600075 | — | 1940 | 60 | — |
| `bin:1083393` | 1083393 | 1002600075 | — | 1940 | 57 | — |
| `bin:1083394` | 1083394 | 1002600075 | — | 1940 | 57 | — |
| `bin:1083395` | 1083395 | 1002600075 | — | 1940 | 54 | — |
| `bin:1083404` | 1083404 | 1002670024 | — | 1940 | 54 | — |
| `bin:1083405` | 1083405 | 1002670024 | — | 1940 | 55 | — |


### Vladeck II members

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1083396` | 1083396 | 1002630001 | — | 1940 | 56 | — |
| `bin:1083397` | 1083397 | 1002630001 | — | 1940 | 57 | — |
| `bin:1083398` | 1083398 | 1002630001 | — | 1940 | 57 | — |
| `bin:1083399` | 1083399 | 1002630001 | — | 1940 | 58 | — |


## 4. Other Lower East Side NYCHA developments

These have address BINs, lot footprints, and (except Seward Park Extension) a GIS polygon. They are proposed after the first three.

### Smith Houses

Data Book: completed 1953-04-27, 12 residential buildings, 17 stories, Madison / Catherine / South Streets. GIS TDS 027. BBL 1001110100. Footprint years 1950. No catalog members. Twelve residential shapes are white. Low BIN 1089608 maps to `way:278230516`.

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1077410` | 1077410 | 1001110100 | — | 1950 | 152 | — |
| `bin:1077411` | 1077411 | 1001110100 | — | 1950 | 149 | — |
| `bin:1077412` | 1077412 | 1001110100 | — | 1950 | 149 | — |
| `bin:1077413` | 1077413 | 1001110100 | — | 1950 | 147 | — |
| `bin:1077414` | 1077414 | 1001110100 | — | 1950 | 149 | — |
| `bin:1077415` | 1077415 | 1001110100 | — | 1950 | 151 | — |
| `bin:1077416` | 1077416 | 1001110100 | — | 1950 | 150 | — |
| `bin:1077417` | 1077417 | 1001110100 | — | 1950 | 149 | — |
| `bin:1077418` | 1077418 | 1001110100 | — | 1950 | 149 | — |
| `bin:1077419` | 1077419 | 1001110100 | — | 1950 | 147 | — |
| `bin:1077420` | 1077420 | 1001110100 | — | 1950 | 146 | — |
| `bin:1077421` | 1077421 | 1001110100 | — | 1950 | 165 | — |
| `way:278230516` | 1089608 | 1001110100 | — | 1950 | 14 | — |


### La Guardia Houses and La Guardia Addition

| Development | Completed | Buildings | Stories | Streets | BBL |
| --- | --- | --- | --- | --- | --- |
| LA GUARDIA | 1957-08-08 | 9 | 16 | Rutgers / Madison / Montgomery | 1002560001, 1002580001 |
| LA GUARDIA ADDITION | 1965-08-31 | 1 | 16 | Cherry / Madison / Rutgers | 1002560014 |

GIS TDS 076 and 152. Footprint years 1954–1957 for La Guardia, 1965 for the addition. No catalog members. BIN 1090060 (2019, 25 ft) maps to `way:1536534936` and may be a later accessory; review before mapping.

Nearby catalog records named 265 Cherry Street (`nyc-a3130528-716e-43e3-a94f-d82322777a11`, `nyc-32b3ed9d-4a0a-4801-be1f-7947768e3852`, c. 1979) are not on these BBLs.

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1077514` | 1077514 | 1002560001 | — | 1954 | 141 | — |
| `bin:1077515` | 1077515 | 1002560001 | — | 1954 | 142 | — |
| `bin:1077516` | 1077516 | 1002560001 | — | 1954 | 166 | — |
| `bin:1077517` | 1077517 | 1002560001 | — | 1954 | 142 | — |
| `bin:1077518` | 1077518 | 1002560001 | — | 1954 | 141 | — |
| `bin:1083384` | 1083384 | 1002580001 | — | 1955 | 141 | — |
| `bin:1083385` | 1083385 | 1002580001 | — | 1955 | 145 | — |
| `bin:1083386` | 1083386 | 1002580001 | — | 1955 | 144 | — |
| `bin:1083387` | 1083387 | 1002580001 | — | 1955 | 142 | — |
| `bin:1088924` | 1088924 | 1002560001 | — | 1957 | 14 | — |
| `way:1536534936` | 1090060 | 1002560001 | — | 2019 | 25 | — |


La Guardia Addition: tile `bin:1003211`, BIN 1003211, BBL 1002560014, footprint year 1965, roof 142 ft, no catalog record.

### Rutgers Houses

Data Book: completed 1965-03-31, 5 buildings, 20 stories, Cherry / Pike / Madison. GIS TDS 099. BBL 1002550001. Footprint years 1963. No catalog members. All five shapes white.

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1077508` | 1077508 | 1002550001 | — | 1963 | 176 | — |
| `bin:1077509` | 1077509 | 1002550001 | — | 1963 | 176 | — |
| `bin:1077510` | 1077510 | 1002550001 | — | 1963 | 177 | — |
| `bin:1077511` | 1077511 | 1002550001 | — | 1963 | 176 | — |
| `bin:1077512` | 1077512 | 1002550001 | — | 1963 | 178 | — |


### Baruch Houses and Baruch Houses Addition

Baruch and the Addition share BBL 1003230001 (288 Delancey Street). The address file assigns BIN 1078043 (72 Columbia Street) to the Addition and the other residential BINs to Baruch.

| Development | Completed | Buildings | Stories | Streets |
| --- | --- | --- | --- | --- |
| BARUCH | 1959-08-06 | 17 | 7–13–14 | East Houston / FDR / Delancey |
| BARUCH HOUSES ADDITION | 1977-04-30 | 1 | 23 | Columbia / Delancey / East Houston |

GIS TDS 060 and 198. Most footprint years are 1962. BIN 1088001 is named Baruch Playground Public Restroom, footprint year 1940: exclude from the residential complex unless Jake wants campus accessories colored.

Catalog: `nyc-e5a58db2-c7dc-4f84-aeb2-da24c048686f`, **288 Delancey Street**, BIN 1078043, c. 1962, 203 ft, live map point. NYCHA lists that BIN as the Addition (1977). Year conflict: catalog and footprint 1962 vs Data Book 1977. If complex color applies only where a member has no year, this building keeps 1962.

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1078027` | 1078027 | 1003230001 | — | 1962 | 73 | — |
| `bin:1078028` | 1078028 | 1003230001 | — | 1962 | 121 | — |
| `bin:1078029` | 1078029 | 1003230001 | — | 1962 | 124 | — |
| `bin:1078030` | 1078030 | 1003230001 | — | 1962 | 123 | — |
| `bin:1078031` | 1078031 | 1003230001 | — | 1962 | 125 | — |
| `bin:1078032` | 1078032 | 1003230001 | — | 1962 | 124 | — |
| `bin:1078033` | 1078033 | 1003230001 | — | 1962 | 123 | — |
| `bin:1078034` | 1078034 | 1003230001 | — | 1962 | 124 | — |
| `bin:1078035` | 1078035 | 1003230001 | — | 1962 | 124 | — |
| `bin:1078036` | 1078036 | 1003230001 | — | 1962 | 139 | — |
| `bin:1078037` | 1078037 | 1003230001 | — | 1962 | 121 | — |
| `bin:1078038` | 1078038 | 1003230001 | — | 1962 | 124 | — |
| `bin:1078039` | 1078039 | 1003230001 | — | 1962 | 126 | — |
| `bin:1078040` | 1078040 | 1003230001 | — | 1962 | 126 | — |
| `bin:1078041` | 1078041 | 1003230001 | — | 1962 | 124 | — |
| `bin:1078042` | 1078042 | 1003230001 | — | 1962 | 124 | — |
| `bin:1078043` | 1078043 | 1003230001 | — | 1962 | 203 | 288 Delancey Street (`nyc-e5a58db2-c7dc-4f84-aeb2-da24c048686f`); NYCHA lists this BIN as Baruch Houses Addition |
| `bin:1083421` | 1083421 | 1003230001 | — | 1962 | 124 | — |
| `bin:1088938` | 1087112 | 1003230001 | — | 1962 | 14 | — |
| `bin:1088001` | 1088001 | 1003230001 | Baruch Playground Public Restroom | 1940 | 16 | — |


### Wald Houses

Data Book: completed 1949-10-14, 16 buildings, 11–14 stories, FDR / Avenue D / East 6th Street. GIS TDS 023. BBL 1003560001. Footprint years 1950. No catalog members. Low BINs 1082815 and 1085575 share OSM shape `bin:1078050`.

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1077896` | 1077896 | 1003560001 | — | 1950 | 124 | — |
| `bin:1078045` | 1078045 | 1003560001 | — | 1950 | 106 | — |
| `bin:1078046` | 1078046 | 1003560001 | — | 1950 | 100 | — |
| `bin:1078047` | 1078047 | 1003560001 | — | 1950 | 134 | — |
| `bin:1078048` | 1078048 | 1003560001 | — | 1950 | 132 | — |
| `bin:1078049` | 1078049 | 1003560001 | — | 1950 | 131 | — |
| `bin:1078050` | 1078050 | 1003560001 | — | 1950 | 96 | — |
| `bin:1078051` | 1078051 | 1003560001 | — | 1950 | 121 | — |
| `bin:1078052` | 1078052 | 1003560001 | — | 1950 | 124 | — |
| `bin:1078053` | 1078053 | 1003560001 | — | 1950 | 96 | — |
| `bin:1078054` | 1078054 | 1003560001 | — | 1950 | 124 | — |
| `bin:1078055` | 1078055 | 1003560001 | — | 1950 | 122 | — |
| `bin:1078056` | 1078056 | 1003560001 | — | 1950 | 123 | — |
| `bin:1078057` | 1078057 | 1003560001 | — | 1950 | 122 | — |
| `bin:1078058` | 1078058 | 1003560001 | — | 1950 | 125 | — |
| `bin:1078059` | 1078059 | 1003560001 | — | 1950 | 126 | — |
| `bin:1078050` (shared OSM shape) | 1082815 | 1003560001 | — | 1950 | 20 | — |
| `bin:1078050` (shared OSM shape) | 1085575 | 1003560001 | — | 1950 | 23 | — |


### Riis Houses and Riis II

| Development | Completed | Buildings | Stories | Streets | BBLs |
| --- | --- | --- | --- | --- | --- |
| RIIS | 1949-01-17 | 13 | 6–13–14 | FDR / Avenue D / East 8th | 1003620010, 1003670001 |
| RIIS II | 1949-01-31 | 6 | 6–13–14 | FDR / Avenue D / East 6th | 1003620001 |

GIS TDS 018 and 019. Footprint years 1950 and 1948. No catalog members. All listed shapes white. BIN 1088942 is 9 ft.

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1077504` | 1077504 | 1003620010 | — | 1950 | 61 | — |
| `bin:1077538` | 1077538 | 1003620010 | — | 1950 | 171 | — |
| `bin:1077539` | 1077539 | 1003620010 | — | 1950 | 63 | — |
| `bin:1077540` | 1077540 | 1003620010 | — | 1950 | 123 | — |
| `bin:1077541` | 1077541 | 1003620010 | — | 1950 | 121 | — |
| `bin:1077543` | 1077543 | 1003670001 | — | 1950 | 61 | — |
| `bin:1077544` | 1077544 | 1003670001 | — | 1950 | 121 | — |
| `bin:1077545` | 1077545 | 1003670001 | — | 1950 | 121 | — |
| `bin:1077546` | 1077546 | 1003670001 | — | 1950 | 63 | — |
| `bin:1077547` | 1077547 | 1003670001 | — | 1950 | 123 | — |
| `bin:1077548` | 1077548 | 1003670001 | — | 1950 | 121 | — |
| `bin:1077549` | 1077549 | 1003670001 | — | 1950 | 63 | — |
| `bin:1077550` | 1077550 | 1003670001 | — | 1950 | 121 | — |
| `bin:1088942` | 1088942 | 1003620010 | — | 1950 | 9 | — |


Riis II:

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1077507` | 1077507 | 1003620001 | — | 1948 | 121 | — |
| `bin:1077551` | 1077551 | 1003620001 | — | 1948 | 119 | — |
| `bin:1077552` | 1077552 | 1003620001 | — | 1948 | 62 | — |
| `bin:1077553` | 1077553 | 1003620001 | — | 1948 | 62 | — |
| `bin:1077554` | 1077554 | 1003620001 | — | 1948 | 123 | — |
| `bin:1077555` | 1077555 | 1003620001 | — | 1948 | 122 | — |


### Gompers Houses

Data Book: completed 1964-04-30, 2 buildings, 20 stories, Delancey / Pitt / Stanton (Data Book spells Delancey as DELANCY). GIS TDS 100. BBL 1003380001. Footprint years 1962. No catalog members. BIN 1084357 is 28 ft.

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1082686` | 1082686 | 1003380001 | — | 1962 | 179 | — |
| `bin:1082687` | 1082687 | 1003380001 | — | 1962 | 179 | — |
| `bin:1084357` | 1084357 | 1003380001 | — | 1962 | 28 | — |


### First Houses

Already in the catalog as ten landmark buildings, construction 1935–1936. NYC Landmark and National Register. GIS TDS 001. BBL 1004300010. Data Book completed 1936-05-31, 8 residential buildings. Wikipedia: opened 3 December 1935, completed 1936, architect Frederick L. Ackerman.

Footprint construction years say 1920, which conflicts with the landmark dates; keep both.

All ten catalog shapes already have years, so they are colored today. A complex would mainly replace ten dots with one entry, and would change color only if the complex year overrides member years.

The GIS polygon also contains tile BINs 1077951, 1077954, and 1077957. Those BINs are not in the current footprint extract; review before mapping.

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1077944` | 1077944 | 1004300010 | — | 1920 | 50 | 112-114 East 3rd Street (`nyc-592123a5-14ef-5416-82d9-467caaa40156`) |
| `bin:1077945` | 1077945 | 1004300010 | — | 1920 | 50 | 118-120 East 3rd Street (`nyc-af398314-99e6-5d24-b306-c3701dc2f199`) |
| `bin:1077948` | 1077948 | 1004300010 | — | 1920 | 49 | 124-126 East 3rd Street (`nyc-77869a4d-73d4-5bc6-b9ca-70b3dff837b8`) |
| `bin:1077949` | 1077949 | 1004300010 | — | 1920 | 49 | 130-132 East 3rd Street (`nyc-07c97934-3820-575e-9d6c-49b77d274e6e`) |
| `bin:1077952` | 1077952 | 1004300010 | — | 1920 | 50 | 136-138 East 3rd Street (`nyc-9133c2ea-631c-5dcf-8353-6707ace71da2`) |
| `bin:1077953` | 1077953 | 1004300010 | — | 1920 | 39 | 41 Avenue A (`nyc-13d6cc84-8d38-5864-8e68-f658f06f0e1e`) |
| `bin:1077955` | 1077955 | 1004300010 | — | 1920 | 9 | 37 Avenue A (`nyc-0714d14d-26cb-5d75-ba34-ee9eadbf9289`) |
| `bin:1077956` | 1077956 | 1004300010 | — | 1920 | 40 | 35 Avenue A (`nyc-f12542ba-2886-5208-984f-1d1fd15d15d4`) |
| `bin:1077958` | 1077958 | 1004300010 | — | 1920 | 10 | 31 Avenue A (`nyc-5c8dae6a-e52c-5f74-ad36-e30e3225d1a9`) |
| `bin:1077959` | 1077959 | 1004300010 | — | 1920 | 39 | 29 Avenue A (`nyc-3cea4ede-4cab-56cf-a3a8-7b314e2ed3ad`) |


### Seward Park Extension

Data Book: completed 1973-10-31, 2 buildings, 23 stories, Broome / Norfolk / Grand. No GIS polygon in `phvi-damg`. BBLs 1003470080 and 1003510001.

Both towers are already catalog records with years, so they are colored:

- `nyc-5a72d726-378c-46de-b779-612d9d1c0b54` 150 Broome Street, BIN 1004158, c. 1971
- `nyc-14527198-d4e6-43ee-b420-b68b541d0f4c` 62 Essex Street, BIN 1083428, c. 1972

Low accessory shapes remain white.

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1004158` | 1004158 | 1003470080 | — | 1971 | 225 | 150 Broome Street (`nyc-5a72d726-378c-46de-b779-612d9d1c0b54`) |
| `bin:1083428` | 1083428 | 1003510001 | — | 1972 | 202 | 62 Essex Street (`nyc-14527198-d4e6-43ee-b420-b68b541d0f4c`) |
| `bin:1083429` | 1083429 | 1003510001 | — | 1972 | 17 | — |
| — | 1087106 | 1003510001 | — | 1972 | 11 | — |
| `bin:1088939` | 1088939 | 1003470080 | — | 1971 | 18 | — |


## 5. Single-building and small NYCHA groups

These are in the Lower East Side Data Book. Most are one residential building. They are listed so Jake can say whether they belong in a later complex wave or should stay ordinary buildings.

| Development | Completed | BIN / tile | Catalog today | Notes |
| --- | --- | --- | --- | --- |
| TWO BRIDGES URA (SITE 7) | 1975-04-30 | 1003142 / `bin:1003142` | 286 South Street `nyc-d4b3ec5b-866e-4b3b-b41b-001158a9927d`, c. 1975 | Already colored |
| HERNANDEZ | 1971-08-31 | 1005537 / `bin:1005537` | Hernandez Houses `nyc-2e62ea5c-0492-4b4c-87fa-1522b3c35c27`, c. 1970 | Year conflict: catalog/footprint 1970 vs Data Book 1971 |
| BRACETTI PLAZA | 1974-05-31 | 1004617 / `bin:1004617` | Bracetti Plaza `nyc-219811af-ef07-4d90-a81b-047fd98f1350`, c. 1973 | Year conflict: 1973 vs 1974 |
| MELTZER TOWER | 1971-08-31 | 1005743 / `bin:1005743` | none | White; one tower |
| 45 ALLEN STREET | 1974-07-31 | 1075792 / `bin:1075792` | none | White; plus 13 ft BIN 1084872 |
| STANTON STREET | 2003-12-01 | 1087345 / `bin:1087345` | none | White; one building |
| LOWER EAST SIDE I INFILL | 1988-06-01 | six BINs on three lots | none | Scattered infill, not one superblock |
| LOWER EAST SIDE II | 1988-11-01 | see table | 5th Street Slope Garden Club on BIN 1075625 | Name does not match NYCHA; review |
| LOWER EAST SIDE III | 1997-04-30 | 1084876, 1085092, 1088342; 1088343 has no tile | none | Small group |
| LOWER EAST SIDE REHAB (GROUP 5) | 1986-12-01 | 1004687, 1004688 | none | Footprint years 1907 and 1935; rehab of older buildings |

### Lower East Side II members

BIN 1075625 is catalogued as **5th Street Slope Garden Club**, `nyc-ec99f17c-7b65-4001-a5c8-275b87d350c9`, address 620 East 5th Street, c. 1988. NYCHA lists that BIN as Lower East Side II. The garden-club name is a review flag, not the complex identity.

BIN 1087354 is in the NYCHA address file (644 East 5th Street, BBL 1003870020) and appears as tile `bin:1087354`. It was not in the footprint extract used here.

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1075621` | 1075621 | 1003750045 | — | 1989 | 35 | — |
| `bin:1075623` (shared OSM shape) | 1075622 | 1003750063 | — | 1989 | 34 | — |
| `bin:1075623` | 1075623 | 1003750001 | — | 1988 | 33 | — |
| `bin:1075625` | 1075625 | 1003870020 | — | 1988 | 35 | 5th Street Slope Garden Club (`nyc-ec99f17c-7b65-4001-a5c8-275b87d350c9`) |
| `bin:1075627` | 1075627 | 1003870144 | — | 1989 | 35 | — |
| `bin:1087354` | 1087354 | 1003870020 | — | — | — | — |


### Other small-group tables

Lower East Side I Infill:

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1005602` | 1005602 | 1004200062 | — | 1988 | 85 | — |
| `bin:1077628` | 1077628 | 1004210052 | — | 1986 | 36 | — |
| `bin:1077629` | 1077629 | 1004210052 | — | 1986 | 37 | — |
| `bin:1077630` | 1077630 | 1004210052 | — | 1986 | 66 | — |
| `bin:1077637` | 1077637 | 1004160001 | — | 1986 | 37 | — |
| `bin:1077638` | 1077638 | 1004160001 | — | 1986 | 37 | — |


Lower East Side III:

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1084876` | 1084876 | 1003780017 | — | 1994 | 37 | — |
| `bin:1085092` | 1085092 | 1003780017 | — | 1994 | 37 | — |
| `bin:1088342` | 1088342 | 1003780017 | — | 1994 | 20 | — |
| — | 1088343 | 1003780017 | — | 1994 | 19 | — |


Lower East Side Rehab (Group 5):

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1004687` | 1004687 | 1003890032 | — | 1907 | 67 | — |
| `bin:1004688` | 1004688 | 1003890036 | — | 1935 | 68 | — |


Meltzer Tower:

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1005743` | 1005743 | 1004290021 | — | 1971 | 175 | — |

45 Allen Street:

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1075792` | 1075792 | 1003070001 | — | 1973 | 146 | — |
| `bin:1084872` | 1084872 | 1003070001 | — | 1973 | 13 | — |

Hernandez:

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1005537` | 1005537 | 1004170001 | — | 1970 | 149 | Hernandez Houses (`nyc-2e62ea5c-0492-4b4c-87fa-1522b3c35c27`) |

Bracetti Plaza:

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1004617` | 1004617 | 1003860033 | Mariana Bracetti Plaza | 1973 | 71 | Bracetti Plaza (`nyc-219811af-ef07-4d90-a81b-047fd98f1350`) |

Two Bridges URA Site 7:

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1003142` | 1003142 | 1002450001 | — | 1975 | 232 | 286 South Street (`nyc-d4b3ec5b-866e-4b3b-b41b-001158a9927d`) |

Stanton Street:

| Tile `bid` | BIN | BBL | Footprint name | Footprint year | Roof ft | Catalog record |
| --- | --- | --- | --- | --- | --- | --- |
| `bin:1087345` | 1087345 | 1003440010 | — | 2001 | 77 | — |

## Existing catalog model, unchanged

- No complex record type is in use on the map. Context entities are loaded only to keep ids unique.
- `relationships` of type `part_of` already point some buildings at the World Trade Center campus and the American Copper Buildings complex. The site reads `replaced_by` only. `apply_claim` refuses relationship edits.
- Housing Complex records already in the catalog stay as they are: "Scholes to Maujer Streets, Bushwick Avenue to Leonard Street", "151st to 153rd Streets, Macombs Place to Harlem River Drive", and the ten East 3rd Street / Avenue A buildings. First Houses is that East 3rd Street / Avenue A group.

## Sources used

- NYC Open Data, NYCHA Development Data Book, `evjd-dqpz`: https://data.cityofnewyork.us/d/evjd-dqpz
- NYC Open Data, NYCHA Residential Addresses, `3ub5-4ph8`: https://data.cityofnewyork.us/d/3ub5-4ph8
- NYC Open Data, NYCHA Public Housing Developments, `phvi-damg`: https://data.cityofnewyork.us/d/phvi-damg
- NYC Open Data, PLUTO, `64uk-42ks`: https://data.cityofnewyork.us/d/64uk-42ks
- NYC Open Data, Building footprints, `5zhs-2jue`: https://data.cityofnewyork.us/d/5zhs-2jue
- Wikidata: Q1588578, Q6422069, Q7938212
- Wikipedia: Stuyvesant Town–Peter Cooper Village; Knickerbocker Village; Vladeck Houses; First Houses
- Live SkyInfoline catalog snapshot, 28 Dec 2026
- Coverage plan measurements for the area boxes

Working CSVs attached to this task (`nycha.csv`, `pluto_complex.csv`) were used as the Data Book extract and as a lead list. `pluto_complex.csv` is a street-name search and includes unrelated lots (Staten Island La Guardia Avenue, Queens Gouverneur Avenue). Membership in this proposal follows BBL, BIN, and NYCHA polygons, not that street-name extract.

## What this PR does not do

- No `src/lib/complex-links.ts`, no change to `shape-links.ts`, `play-map`, or tile decoding.
- No new catalog or context-entity rows, no `part_of` links, no database writes.
- No promotion of missing member buildings.
