# Proposal: named NYC bridges (P6 list only)

Review file for Jake. This is a candidate list for later catalog and map work.

Measured against `main` at `2e0e1a3`, the live site, Neon `catalog.buildings` (read-only), the 25 Dec 2026 working files `osm_bridge_areas.json` and `wd_nyc_bridges.csv`, NYC DOT Bridge Ratings (`4yue-vjfc`, retrieved 28 Dec 2026), NYC borough boundaries, and free pages from Wikidata, Wikipedia, NYC DOT, LPC, OTI footprints and PLUTO.

Nothing in this file was written to the database. No bridge records were added. No bridge layer was drawn. `shape-links.ts` and `play-map` were not edited.

## What Jake is being asked

1. Which named bridges belong in the catalog. The first set below is the short list. The longer OSM list is there so the cut can be wider or narrower.
2. Whether a later draft PR should draw OSM deck outlines and link the white 3D-tile towers to those records.
3. Whether the Brooklyn Bridge catalog year `c. 1938` should later be corrected. This file only reports what the sources say.

Adding records, correcting years, and drawing a layer all wait for Jake's OK.

## Counts

| Set | Count |
| --- | --- |
| OSM `man_made=bridge` outlines in the working box | 1,624 (1,594 ways, 30 relations) |
| Named OSM outlines | 184 outlines, **177** distinct names |
| Named OSM outlines in or beside the five boroughs, including interstate crossings that touch NYC | 121 names |
| Of those, park arches, promenades, boardwalks, the High Line and similar | 17 names, listed separately |
| **Named NYC bridge candidates from OSM outlines** | **104** |
| Suggested first set of major crossings | **35** |
| Wikidata bridge items in the working CSV | 140 unique items (includes New Jersey and minor spans) |
| NYC DOT Bridge Ratings | 3,204 rows, **830** distinct bridge BINs |
| DOT rows whose carried feature contains BRIDGE, BRG or VIADUCT | 311 rows, 130 BINs |

The **104** is the candidate count for this proposal: named NYC bridges taken from the OSM outlines after dropping the 17 park-arch / promenade / boardwalk / High Line names. Two of the 104, Atlantic Beach Bridge and Hook Creek Bridge, sit on the Nassau line and need a yes or no. Wikidata and DOT add names that OSM did not outline; those extras are listed after the OSM tables.

No span in the first set is a catalog record. The catalog has related footprints only.

## What is already in the catalog

Live search and Neon `main` agree. `catalog/buildings.jsonl` is an older export and still shows a second "Brooklyn Bridge"; the live record `nyc-1f914c67-…` is **60 Water Street**.

| Catalog id | Live name | What the footprint is | Catalog year | BIN |
| --- | --- | --- | --- | --- |
| `nyc-dfe3a196-f78c-46ea-8959-e8ea51a148dd` | Brooklyn Bridge | 36.54 ft building at 11 Front Street, Brooklyn, on landmark lot LP-00098 | c. 1938 | 3000080 |
| `nyc-46d3b4fd-d1d6-4278-bd56-389fb7a00ea6` | High Bridge, Aqueduct and Pedestrian Walk | 26 ft Manhattan footprint, 506 Edgecombe Avenue | c. 1949 | 1089159 |
| `nyc-1b3149e4-e77c-4ea9-8dd6-000e4768acd6` | High Bridge, Aqueduct and Pedestrian Walk | 14.13 ft Bronx footprint, 1345 University Avenue | none | 2120197 |
| `nyc-70402547-025b-4503-b0a2-27984d542627` | The Arch and Colonnade of the Manhattan Bridge Approach | Approach monument, Forsyth Street | c. 1915 | 1087221 |
| `nyc-0357945b-827d-4db6-923f-c0fe83a8c1a8` | Pershing Square Viaduct (Park Avenue Viaduct) | Viaduct already in the catalog | c. 1919 | — |

Nearby catalog names that belong to other structures: Highbridge Play Center, High Bridge Park water tower, Highbridge Community Church, Croton aqueduct gatehouses.

The 3D tiles already color the Brooklyn Bridge catalog shape: `bin:3000080` carries `cid` `nyc-dfe3a196-…` and height 11.1 m. That shape is the warehouse footprint.

## Brooklyn Bridge year: catalog `c. 1938` against the sources

The live page for `nyc-dfe3a196-…` shows **c. 1938**. That year is the OTI footprint construction year for BIN 3000080. PLUTO gives the same year for BBL 3000350021, address 11 Front Street, owner NYC Police Department, building class E9, two floors, year built 1938, year altered 2018.

That lot is the NYPD Brooklyn Property Clerk warehouse under the Brooklyn approach. LPC LP-0098 includes Brooklyn Tax Map Block 35 Lot 21 **in part**, "those parts of these lots which contain a portion of the Brooklyn Bridge." Promotion copied the landmark name onto the warehouse footprint.

Sources for the bridge itself:

| Source | What it says |
| --- | --- |
| OSM way `375157262` | `start_date=1883-05-24`, Wikidata `Q125006` |
| Wikidata [Q125006](https://www.wikidata.org/wiki/Q125006) | date of official opening **24 May 1883**; construction start 1869, end 1883; NYC landmark LP-0098 from 24 Aug 1967 |
| LPC designation report [LP-0098](https://s-media.nyc.gov/agencies/lpc/lp/0098.pdf) | begun 1867, **completed 1883** |
| [NYC DOT Brooklyn Bridge](https://www.nyc.gov/html/dot/html/infrastructure/brooklyn-bridge.shtml) | construction began 1869 and was **completed in 1883**; reconstruction 1944–1954 |
| [Wikipedia, Brooklyn Bridge](https://en.wikipedia.org/wiki/Brooklyn_Bridge) | **opened 24 May 1883**; built 1869–1883 |
| OTI footprints BIN 3000080 | `construction_year` **1938**, roof 36.54 ft |
| PLUTO BBL 3000350021 | `yearbuilt` **1938** |

The free sources for the span agree on 1883. The catalog year 1938 is the city year of the warehouse on the landmark lot. Correcting the catalog is a database change and was not done.

High Bridge has a similar split, also left unchanged: Wikipedia says the aqueduct opened 30 May 1848; Wikidata opening is 1848 and inception is June 2015 (reopening); the Manhattan catalog footprint is c. 1949 (OTI year 1949); the Bronx catalog footprint has no year.

## Bridge towers already in the 3D tiles

Tiles: `https://skyinfoline-photos.dcldev.com/tiles/nyc-buildings-3d.pmtiles`, layer `buildings`, last modified 21 Dec 2026. Decoded with the y flip. Check: Woolworth Building shapes land at about 40.71245, matching the catalog point.

OSM tags these towers as buildings (`bridge:support=pylon`, `building=yes`). The tiles contain them as white shapes with no BIN and no catalog id. Decks are not in the tiles. George Washington Bridge pylons are tagged `bridge:support=pylon` without `building=yes` and are **not** in the tiles.

| Bridge | Tile `bid` | Tile height | OSM height | In tiles? |
| --- | --- | --- | --- | --- |
| Brooklyn Bridge, Manhattan tower | `way:1255363983` | 82.9 m | 82.9 m | yes, white, no cid |
| Brooklyn Bridge, Brooklyn tower | `way:317352708` | 82.9 m | 82.9 m | yes, white, no cid |
| Manhattan Bridge tower | `way:1255353996` | 102 m | 102 m | yes, white, no cid |
| Manhattan Bridge tower | `way:317352033` | 102 m | 102 m | yes, white, no cid |
| Williamsburg Bridge tower | `way:1016434034` | 94 m | 94 m | yes, white, no cid |
| Williamsburg Bridge tower | `way:1016434035` | 94 m | 94 m | yes, white, no cid |
| Queensboro Bridge pylons | `way:1016487154`, `way:1016487155`, `way:1016487157`, `way:1016487159` | 110 m | 110 m | yes, white, no cid |
| Queensboro `building=bridge` | `way:266199260` | 10 m | — | yes, white, no cid |
| Hell Gate Bridge pylons | `way:1016642595`, `way:1016642596` | 96 m | 96 m | yes, white, no cid |
| RFK / Triborough pylons | `way:1016646456`, `way:1016646459` | 10 m | no OSM height | yes, white, no cid |
| Verrazzano-Narrows pylons | `way:1016642058`, `way:1016642060` | 211 m | 211 m | yes, white, no cid |
| George Washington Bridge pylons | `way:741784699`, `way:741784700` | — | 184 m | **no** (not tagged as buildings) |

A later map PR could link the white tower `bid`s through `shape-links.ts` so towers and deck share a color. That work is not in this PR.

## Suggested first set: major named crossings

These are the spans Jake named in spirit: East River, Harlem River, Hudson / Narrows / Arthur Kill, and a few other well-known crossings. None of the spans themselves is a catalog record.

### East River

| Name | OSM outline | Wikidata | Opening / year and source | In catalog? |
| --- | --- | --- | --- | --- |
| Brooklyn Bridge | way:375157262 | Q125006 | 1883-05-24 (Wikipedia; NYC DOT; LPC LP-0098 completed 1883); OSM start_date 1883-05-24; Wikidata opening 1883-05-24 | partial: nyc-dfe3a196 (BIN 3000080 warehouse, year c. 1938) |
| Manhattan Bridge | relation:17233746 | Q125050 | 1909-12-31 (Wikipedia); OSM start_date 1909-12-31; Wikidata opening 1909-12-31 | related: nyc-70402547 Arch and Colonnade of the approach |
| Williamsburg Bridge | way:533212910 | Q125068 | 1903-12-19 (Wikipedia; opened 19 Dec 1903; infobox also says 20 Dec) | no |
| Queensboro Bridge | way:500906008 | Q125157 | 1909-03-30 (Wikipedia); OSM start_date 1909; Wikidata opening 1909-03-30 | no |

DOT BINs: Brooklyn Bridge 2240019; Manhattan Bridge 2240027 lower / 2240028 upper; Williamsburg Bridge 2240039; Queensboro Bridge 2240047 lower / 2240048 upper. DOT has no opening year.

### Harlem River and nearby

| Name | OSM outline | Wikidata | Opening / year and source | In catalog? |
| --- | --- | --- | --- | --- |
| High Bridge | way:393767161 | Q5754953 | 1848-05-30 (Wikipedia; aqueduct opened 30 May 1848; walkway 1864; reopened 2015); Wikidata opening 1848 | partial: nyc-46d3b4fd (Manhattan, c. 1949) and nyc-1b3149e4 (Bronx, no year) |
| Washington Bridge | way:393737880 | Q2550421 | 1888-12-01 (Wikipedia) | no |
| Alexander Hamilton Bridge | way:848668096 | Q621768 | 1963-01-15 (Wikidata opening) | no |
| Macombs Dam Bridge | way:395345273 | Q6724821 | 1895-05-01 (Wikipedia); Wikidata opening 1895-05-01 | no |
| 145th Street Bridge | way:395349673 | Q4549789 | 1905-08-04 (Wikipedia infobox; article text also says 24 Aug 1905); Wikidata opening 1905 | no |
| Madison Avenue Bridge | way:576006514 | Q3751430 | 1910-07-18 (Wikipedia); Wikidata opening 1910-07-18 | no |
| Third Avenue Bridge | way:576005611 | Q7784766 | 1898-08-01 (Wikipedia; rebuilt 2004); Wikidata opening 1898-08-01 | no |
| Willis Avenue Bridge | way:576005107 | Q2581529 | 1901-08-22 (Wikipedia; replacement opened 2010-10-02); Wikidata opening 1901-08-22 | no |
| Robert F. Kennedy Bridge | way:576000507, way:576003316, relation:5891266 | Q125450 | 1936-07-11 (Wikidata) | no |
| Harlem River Lift Bridge | way:576006513 | Q7137662 | OSM start_date 1956 | no |
| Broadway Bridge | way:393475098 | Q922869 | 1960-12-26 (Wikipedia current span; subway 26 Dec 1960, highway Jan 1961). Wikidata opening 1962-07-01 | no |
| University Heights Bridge | way:393646027 | Q7894726 | 1908-01-08 (Wikipedia; moved to University Heights; original Harlem Ship Canal span 1895); Wikidata opening 1908-01-08 | no |
| Henry Hudson Bridge | way:393475101 | Q7718385 | 1936-12-12 (Wikipedia original deck; upper deck 1938-05-07). Wikidata inception is 1938-05-07 | no |
| Spuyten Duyvil Bridge | way:393475105 | Q7581637 | OSM start_date 1900; Wikidata opening 1900 | no |
| Wards Island Bridge | way:859118861 | Q975801 | Wikidata opening 1951-05-18 | no |
| Roosevelt Island Bridge | way:395985758 | Q282921 | Wikidata opening 1955-05-18 | no |

DOT BINs include High Bridge 2246580, Macombs Dam Bridge 1240090, Madison Avenue Bridge 2240079, Third Avenue Bridge 2240069, Willis Avenue Bridge 2240059, Washington Bridge 2066919, Wards Island Bridge 2240620, Roosevelt Island Bridge 2240640.

### Hudson, Narrows and Arthur Kill

| Name | OSM outline | Wikidata | Opening / year and source | In catalog? |
| --- | --- | --- | --- | --- |
| George Washington Bridge | way:392759062 | Q125821 | 1931-10-25 (Wikipedia upper level; lower level 1962-08-29). Wikidata opening is 1931-10-24 | no |
| Bayonne Bridge | relation:13365299 | Q812580 | 1931-11-15 (Wikipedia); Wikidata opening 1931 | no |
| Goethals Bridge | relation:9815722 | Q1534090 | 2017-06-10 (Wikipedia eastbound new span; westbound 2018-05-21). Original opened 1928-06-29 | no |
| Outerbridge Crossing | way:393391585 | Q2041955 | 1928-06-29 (Wikipedia). Wikidata inception 1929-06-29 | no |
| Arthur Kill Vertical Lift Bridge | way:393402696 | Q4799357 | 1959-08-25 (Wikipedia; reopened 2006-10-04). Wikidata opening 1959-08-25 | no |
| Verrazzano–Narrows Bridge | way:375153091 | Q125673 | 1964-11-21 (Wikipedia upper level; lower level 1969-06-28); Wikidata opening 1964-11-21 and 1969-06-28 | no |

These Port Authority and MTA crossings are mostly absent from NYC DOT Bridge Ratings, so DOT is used here as a checklist.

### Other well-known crossings

| Name | OSM outline | Wikidata | Opening / year and source | In catalog? |
| --- | --- | --- | --- | --- |
| Hell Gate Bridge | way:394608567 | Q1035131 | 1917-03-09 (Wikipedia). Wikidata inception 1916-09-30; OSM start_date 1917 | no |
| Bronx-Whitestone Bridge | way:392614465 | Q125543 | 1939-04-29 (Wikidata) | no |
| Throgs Neck Bridge | way:392791505 | Q125575 | 1961-01-11 (Wikidata) | no |
| Kosciuszko Bridge | relation:14974754 | Q6433023 | 2017-04-27 (Wikipedia current eastbound span; original opened 1939-08-23; westbound 2019-08-29). Wikidata opening 1939 | no |
| Pulaski Bridge | way:371935773 | Q606796 | 1954-09-10 (Wikipedia); Wikidata inception 1954-09-10 | no |
| Marine Parkway Bridge | way:614126776 | Q2487804 | Wikidata opening 1937-07-03 | no |
| Cross Bay Bridge | way:614125643 | Q2487796 | Wikidata opening 1970-05-28 | no |
| Rikers Island Bridge | way:1084505352 | Q7334026 | Wikidata opening 1966-11-22 | no |
| City Island Bridge | way:1091150977 | Q284065 | Wikidata opening 1901-07-04 | no |

## Other named NYC bridges from OSM outlines

These are named `man_made=bridge` outlines in or beside the five boroughs that are not in the first set. Many are canal, creek, park, or pedestrian bridges. Years are filled only where OSM or Wikidata has them.

| Name | Borough / location | OSM outline | Wikidata | Year and source | In catalog? |
| --- | --- | --- | --- | --- | --- |
| 102nd Street Bridge | Queens | way:730276753 | — | — | no |
| 110th Street Bridge | Manhattan | way:388243124 | — | — | no |
| 155th Street Viaduct | Manhattan | way:1256787086 | — | — | no |
| 54th Street Pedestrian Bridge | Manhattan | way:1183761755 | — | — | no |
| Atlantic Beach Bridge | likely Nassau, review | way:404300023 | Q4816302 | Wikidata opening 1952-05-10 | no |
| Balcony Bridge | Manhattan | way:689009141 | — | — | no |
| Binnen Bridge | Brooklyn | way:1446184623 | — | — | no |
| Boathouse Bridge | Queens | way:992280667 | — | — | no |
| Borden Avenue Bridge | Queens | way:707062549 | Q48743392 | Wikidata opening 1908-03-25 | no |
| Botanical Garden Bridge | Queens | way:1263626096 | — | — | no |
| Boulder Bridge | Brooklyn | way:1446184620 | — | — | no |
| Bow Bridge | Manhattan | way:580516390 | Q4950616 | OSM start_date 1859 | no |
| Burke Avenue Bridge | Bronx | way:1136607093 | — | — | no |
| Carroll Street Bridge | Brooklyn | way:1119674818 | Q55316933 | Wikidata inception 1889 | no |
| Cleft Ridge Span | Brooklyn | way:1481639637 | — | — | no |
| Culver Viaduct | Brooklyn | way:1119670186 | — | — | no |
| Eaglevale Bridge | Manhattan | way:760514886 | — | OSM start_date 1890 | no |
| East 25th Street Pedestrian Bridge | Manhattan | way:1188951902 | — | — | no |
| East 51st Street Pedestrian Crossing | Manhattan | way:1183958443 | — | — | no |
| Eastchester Bridge | Bronx | way:1263630229 | — | — | no |
| Eastern Boulevard Bridge | Bronx | relation:14768863 | — | — | no |
| Ellis Island Bridge | water / edge | way:515955199 | Q142223478 | — | no |
| Esdale Bridge | Brooklyn | way:1446184622 | — | — | no |
| Fallkill Bridge | Brooklyn | way:1421024357 | — | — | no |
| Flushing Bridge | Queens | relation:13332119 | — | — | no |
| Fresh Creek Bridge | water / edge | way:1062243674 | — | — | no |
| Gapstow Bridge | Manhattan | way:546663191 | Q5521797 | — | no |
| Gerritsen Inlet Bridge | water / edge | way:1062243680 | — | — | no |
| Grand Street Bridge | water / edge | way:1090647334 | Q15222027 | Wikidata opening 1902-12-26 | no |
| Greenpoint Avenue Bridge | water / edge | way:371929851 | Q1028093 | Wikidata opening 1987 | no |
| Hamilton Avenue Bridge | Brooklyn | way:1119674820 | — | — | no |
| Hawtree Basin Bridge | water / edge | way:1070098916 | — | — | no |
| Hendrix Creek Bridge | water / edge | way:1062240400 | — | — | no |
| Hook Creek Bridge | likely Nassau, review | way:1121504664 | Q29468801 | — | no |
| Hunters Point Avenue Bridge | water / edge | way:1090646748 | — | — | no |
| Hutchinson River Drawbridge | Bronx | way:1084309894 | — | — | no |
| Joseph P. Addabbo Memorial Bridge | water / edge | way:561338527 | Q1101595 | — | no |
| Liberty Street Bridge | Manhattan | way:684939453 | Q14707762 | — | no |
| Little Neck Bridge | water / edge | way:993523870 | — | — | no |
| Lullwater Bridge | Brooklyn | way:1420960683 | — | — | no |
| Metropolitan Avenue Bridge | water / edge | way:1090647333 | — | — | no |
| Mill Basin Bridge | water / edge | way:1062243677 | — | — | no |
| Morris Street Pedestrian Bridge | Manhattan | way:888758822 | — | — | no |
| Music Grove Bridge | Brooklyn | way:1421024347 | — | — | no |
| Nethermead Arches | Brooklyn | way:701666676 | — | — | no |
| Ninth Street Bridge | Brooklyn | way:1119670187 | — | — | no |
| Oak Bridge | Manhattan | way:580520662 | — | — | no |
| Officer Arthur Lopez Memorial Bridge | Queens | relation:8549506 | — | — | no |
| Old Mill Creek Bridge | water / edge | way:1062240395 | — | — | no |
| Paerdegat Basin Bridge | water / edge | relation:14165222 | — | — | no |
| Park Avenue Viaduct | Manhattan | way:1238700036, way:1550848527 | — | catalog year c. 1919 | yes: nyc-0357945b Pershing Square Viaduct (Park Avenue Viaduct) |
| Pelham Bay Bridge | Bronx | way:522569231 | Q20880724 | Wikidata opening 1907 | no |
| Pelham Bridge | water / edge | way:705753295 | Q7161349 | Wikidata opening 1908-10-15 | no |
| Port Authority Police Officer Pavlos D Pallas Memorial Bridge | Queens | way:702910698 | — | — | no |
| Purple Heart Memorial Bridge | Staten Island | way:1114954439 | — | — | no |
| Ramblersville-Hawtree Memorial Bridge | water / edge | way:1070098907 | — | — | no |
| Robert R. Douglass Bridge | Manhattan | way:1230733681 | — | — | no |
| Rock Arch Bridge | Brooklyn | way:1446184621 | — | — | no |
| Roosevelt Avenue Bridge | Queens | way:993196589 | — | — | no |
| South Front Street Bridge | water / edge | way:1341546567 | Q48744093 | — | no |
| South Fulton Avenue Bridge | water / edge | way:1277647949 | — | — | no |
| Squibb Park Bridge | Brooklyn | way:1256929304 | Q85802785 | — | no |
| Terrace Bridge | Brooklyn | way:1420960680 | — | — | no |
| Third Street Bridge | Brooklyn | way:1119674817 | — | — | no |
| Town Bridge | Staten Island | way:1113769520 | — | OSM start_date 1845 | no |
| Tribeca Bridge | Manhattan | way:891134389 | — | — | no |
| Triple Cantilever | Brooklyn | way:1119519666 | — | — | no |
| Union Street Bridge | Brooklyn | way:1119674819 | Q87491062 | — | no |
| Unionport Bridge | water / edge | way:1502451161 | — | — | no |

Count of other named OSM bridges in this table: **69**. First-set unique names: **35**. Together **104**.

## Named OSM outlines set aside as not bridges for this list

Park arches, promenades, boardwalks and the High Line are tagged `man_made=bridge` in OSM. They are listed so they can be added back if Jake wants them.

BMT Myrtle Avenue Line; Brooklyn Heights Promenade; Dalehead Arch; Denesmouth Arch; Eastwood Arch; Franklin D Roosevelt Boardwalk; Glen Span Arch (OSM start_date 1865); Green Gap Arch; Greyshot Arch; Huddlestone Arch (OSM start_date 1866); Hudson Balcony; Pier 26 Tide Deck; Springbanks Arch (OSM start_date 1863); The High Line; Trefoil Arch; Willowdell Arch; Winterdale Arch.

## Wikidata names in NYC that the OSM outline list did not already cover

These Wikidata items sit in or beside NYC and are not already represented by an OSM outline name above. Pipeline bridges, buried watercourses, boardwalks and skyways are marked.

| Wikidata | Name | Note |
| --- | --- | --- |
| Q115628893 | 8th St Footbridge | footbridge |
| Q18618934 | Arthur Kill Bridge | railway; predecessor of the lift bridge |
| Q86968666 | Bridge No. 27 | Manhattan footbridge |
| Q100879403 | Claremont Arch | stone arch |
| Q124903323 | Detective Anastasios Tsakos Memorial Bridge | Queens |
| Q125458569 | Glade Arch (Central Park) | stone arch |
| Q906463 | Harlem River Bridge | railway; likely the lift bridge under another name |
| Q21042831 | Little Hell Gate Bridge | also in DOT as BIN 2271630 |
| Q15032023 | New York Central Railroad 69th Street Transfer Bridge | car float / railway |
| Q112974083 | Old Goethals Bridge | demolished predecessor, Wikidata inception 1928-06-29 |
| Q117802052 | Penny bridge | Brooklyn |
| Q117802067 | Plank Road | Queens |
| Q22329593 | Port Morris Ferry Bridges | |
| Q7262317 | Putnam Bridge | destroyed railway bridge |
| Q7338482 | Riverside Drive Viaduct | elevated way, Wikidata inception 1901 |
| Q114158105 | Robert F. Kennedy Bridge (Harlem River Crossing) | part of RFK |
| Q7352747 | Robin Road Trestle | Staten Island railway |
| Q124900228 | William Prince Bridge | Queens |
| Q14707762 | West Street pedestrian bridges | same Wikidata as OSM Liberty Street Bridge |
| Q134704133 | Staple Street Skybridge | skyway |
| Q134704168 | West 15th Street Skybridge | skyway |
| Q135873438 | pipeline bridge in Old Place | pipeline |
| Q136229696 | pipeline bridge over the Bronx Kill | pipeline |
| Q137178050 / Q137178093 | pipeline bridges, Hell's Kitchen | pipeline |
| Q137177981 | pipeline bridge, Manhattanville | pipeline |
| Q4380603 | Riegelmann Boardwalk | boardwalk, 1923 |
| Q7566272 | South Beach–Franklin D. Roosevelt Boardwalk | boardwalk, 1937 |
| Q23091789 | Horse Brook | buried watercourse |
| Q96406789 | Sunswick Creek | buried watercourse |

## NYC DOT as a checklist

DOT Bridge Ratings has 830 BINs and no geometry beyond a point, and no opening year. It is useful for confirming DOT-owned spans and for listing small named bridges OSM did not outline.

DOT-owned first-set names confirmed in the 28 Dec 2026 download: Brooklyn Bridge, Manhattan Bridge, Williamsburg Bridge, Queensboro Bridge, High Bridge, Macombs Dam Bridge, Madison Avenue Bridge, Third Avenue Bridge, Willis Avenue Bridge, Washington Bridge, Wards Island Bridge, Roosevelt Island Bridge, Rikers Island Bridge, Pulaski Bridge, Grand Street Bridge, Greenpoint Avenue Bridge.

MTA and Port Authority crossings (George Washington, Verrazzano, Whitestone, Throgs Neck, RFK, Henry Hudson, Marine Parkway, Cross Bay, Bayonne, Goethals, Outerbridge) are mostly missing from this DOT table, matching DOT's own note that some NYC bridges are operated by other agencies.

DOT also names many small pedestrian bridges (East River park overpasses, Central Park and Prospect Park paths, Staten Island Railway footbridges). Those can be a later cut if Jake wants every DOT-named footbridge.

## Named OSM outlines outside NYC

The working box includes New Jersey and nearby places. These 56 names were left off the 104. Interstate crossings that touch NYC stayed on the NYC list.

9-11 Memorial Bridge; Avondale Bridge; B&O Bridge; Berkeley Avenue Bridge; Bridge 3.08/3.10; Bridge 3.82; Bridge 6.28; Bridge 6.59; Bridge 6.86; Bridge 7.03; Bridge 8.10; Bridge 9.39; Bridge 9.64; Bridge 9.84; Bridge 12.12; Bridge 12.37; Bridge 12.98; Bridge 13.36; Bridge 14.59; Bridge 14.71; Bridge 17.26; Bridge 17.65; Bridge No. 7.80; Bridge No. 7.96; Bridge Street Bridge; Central Avenue Bridge; Chaplain Washington Bridge; Clay Street Bridge; CNJRR Bridge; DB Draw; Dock Bridge (A8.50); Dock Bridge (C8.50); Dock Bridge (PATH); Duck-Under Structure; Former NJ Route 58; Harsimus Branch Lift Bridge; HX Draw; Jones Memorial Bridge; Lincoln Highway Hackensack River Bridge; Lower Hack Lift; Lyndhurst Draw; Manhasset Viaduct; Newark Draw Bridge; PATH Lift Bridge; Point-No-Point Bridge; Portal Bridge; Portal North Bridge; Pulaski Skyway; Red Bridge; Ship Lift; Upper Bay Bridge; Upper Hack Lift; Vincent R. Casciano Memorial Bridge; William A. Stickel Memorial Bridge; Willow Avenue Viaduct; Wittpenn Bridge.

## Year conflicts worth keeping visible

Where two free sources disagree, both values are in the tables. Nothing was overwritten.

- Brooklyn Bridge: span 1883; catalog footprint c. 1938.
- High Bridge: opened 1848; Wikidata inception 2015; Manhattan catalog footprint c. 1949.
- Williamsburg Bridge: Wikipedia body 19 Dec 1903; infobox 20 Dec 1903.
- George Washington Bridge: Wikipedia 25 Oct 1931; Wikidata 24 Oct 1931.
- Hell Gate Bridge: Wikipedia opened 9 Mar 1917; Wikidata inception 30 Sep 1916; OSM 1917.
- Henry Hudson Bridge: Wikipedia original deck 12 Dec 1936; Wikidata inception 7 May 1938 (upper deck).
- Outerbridge Crossing: Wikipedia 29 Jun 1928; Wikidata inception 29 Jun 1929.
- Kosciuszko Bridge: Wikidata 1939 (original); Wikipedia current eastbound span 27 Apr 2017.
- Goethals Bridge: current spans 2017/2018; original 1928.
- Broadway Bridge: Wikipedia current span Dec 1960 / Jan 1961; Wikidata 1 Jul 1962.
- 145th Street Bridge: Wikipedia infobox 4 Aug 1905; article text 24 Aug 1905.
- Arthur Kill Vertical Lift Bridge: opened 25 Aug 1959; Wikidata inception 4 Oct 2006 is the reopening.

## Sources used

- OSM working file, timestamp 2026-12-25T20:18:26Z, ODbL. Outline names, `start_date`, Wikidata tags.
- Wikidata working CSV plus Wikidata entity JSON for opening (P1619) and inception (P571), retrieved 28 Dec 2026. CC0.
- NYC Open Data Bridge Ratings `4yue-vjfc`, Building Footprints `5zhs-2jue`, PLUTO `64uk-42ks`, borough boundaries `gthc-hcne`.
- LPC LP-0098 PDF; NYC DOT bridge pages; Wikipedia articles named in the year column.
- Live SkyInfoline pages and Neon `catalog.buildings` read on 28 Dec 2026.
- OSM API way and map extracts for tower tags and coordinates; 3D tiles as above.

No paid API was used.

## What this PR does not do

- No bridge records, year corrections, or other database writes.
- No GeoJSON deck layer and no change to `play-map` or `shape-links.ts`.
- No merge. PR #81 was left alone.

## Decisions for Jake

1. Approve the first set of 35, a smaller famous-span subset, or the wider 104.
2. Say whether park bridges, canal bridges, and pedestrian bridges belong in the first catalog batch.
3. Say whether Atlantic Beach Bridge and Hook Creek Bridge count as NYC.
4. After the name list is chosen, a later draft PR can add OSM outlines and tower links. Records and the Brooklyn Bridge year correction wait for a separate OK.
