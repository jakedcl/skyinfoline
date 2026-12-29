# Proposal: years for standing catalog buildings with no map year

P3 of the catalog-coverage plan. Review only. No catalog dates, database rows, map code, or shape links were changed.

Retrieved 28 Dec 2026 from free sources. Current `main` at `2e0e1a3`.

Machine-readable list: [missing-years.csv](missing-years.csv).

## Scope

Group B in the plan is a linked public catalog building with no map year. The map colors a shape by `mapYear` of that catalog point. No year, or status `projects`, stays white.

The working list has 60 group-B shapes. This file covers the **52 standing catalog buildings**. The other 8 are under construction and stay white by design:

- 2 World Trade Center
- 111 Washington Street
- 7 Platt Street
- 5 West 13th Street
- 343 Madison Avenue
- 740 Eighth Avenue
- 1710 Broadway
- 30-25 Queens Boulevard

Hidden repeats (group B2) are out of scope.

## Counts

| Result | Buildings |
| --- | ---: |
| Listed | 52 |
| Proposed year of some kind | 42 |
| Of those, city or LPC year with no conflict | 13 |
| Of those, year found but sources conflict | 23 |
| Of those, secondary-source year only | 3 |
| Of those, Parks acquisition date, not a construction year | 3 |
| Conflict flagged | 30 |
| None found | 5 |
| Held: conflict or identity, no year proposed | 5 |

A proposed year is a review suggestion. It is not a catalog claim.

## Method

For each of the 52 records:

1. Match the catalog id, BIN, and BBL in `catalog/buildings.jsonl`.
2. Read NYC Open Data building footprints (`5zhs-2jue`) `construction_year` and PLUTO (`64uk-42ks`) `yearbuilt`. Treat 0 and missing as unknown. For condo lots, also read the billing BBL (`…750x`).
3. Read LPC buildings (`gpmc-yuvp`) `date_combo`, `date_low`, `date_high`, and notes, plus the designation report PDF when one exists.
4. Search Wikidata for inception or opening year on the matched item.
5. Use other free sources when city and Wikidata years were missing: CTBUH, Commons, Wikipedia, Parks Properties, GreenThumb, NY SHPO, EIA.

Rules used while reviewing:

- Prefer a landmark or named-building source over a lot year when they disagree.
- Do not copy a neighboring building's year onto this BIN.
- Parks acquisition is labeled as acquisition, not construction.
- A plant or complex opening year is labeled as a complex year when the BIN is only one structure.
- Identity mismatches are flagged even when a year is available.

PLUTO years are lot facts. The catalog already treats them that way. Several of these records have a footprint or PLUTO year that was never merged into `dates`.

## How to read the status column

- `proposed`: a year was found and the sources used here agree, or only one usable source exists.
- `proposed_with_conflict`: a year is suggested, and another source disagrees.
- `proposed_secondary`: the only year is from a secondary source. Confirm before any claim.
- `proposed_as_parks_acquisition`: Parks date found. This is not a building year.
- `none_found`: no construction year in the sources checked.
- `hold_conflict`: sources conflict, or the BIN identity is unclear. No year is proposed.

## Review table

| Catalog id | Name | BIN | Proposed year | Status | Conflict |
| --- | --- | --- | --- | --- | --- |
| `nyc-3df97468-9bc9-5c14-b5db-5d47237753b2` | Firehouse, Engine Company 264 & 238, Hook and Ladder 134 | 4298240 | 1910-1912 | proposed_with_conflict | yes |
| `nyc-76bbd5c5-bf42-59ed-bbcc-ec9dd26dfbef` | 209 Flagg Place | 5022967 | c. 1984 | proposed_with_conflict | yes |
| `nyc-2b4cc9ab-75dc-5549-ba42-a085333007bc` | 209 Flagg Place | 5157902 | before 1909 | proposed_with_conflict | yes |
| `nyc-41363052-39e2-52b0-a6e3-2cb07417f013` | 209 Flagg Place | 5022962 | c. 1989 | proposed_with_conflict | yes |
| `nyc-6f846d01-8141-5672-a26b-f3d61d83069c` | 209 Flagg Place | 5022968 | c. 1989 | proposed_with_conflict | yes |
| `nyc-3ceaddea-b41b-5559-8ded-b79cef1b4431` | 209 Flagg Place | 5124879 | c. 1996 | proposed | no |
| `nyc-84d3eb91-7cfb-572a-9c8b-e94c2c9641ac` | 209 Flagg Place | 5022966 | c. 1989 | proposed_with_conflict | yes |
| `nyc-8995cf25-9c73-5268-9438-c050a8aa9862` | 209 Flagg Place | 5022965 | c. 1989 | proposed_with_conflict | yes |
| `nyc-89473511-263f-5c3b-be7d-aea38091c10f` | 4302 4 AVENUE | 3426350 | none proposed | hold_conflict | yes |
| `nyc-f46f22b7-6e4a-4c43-ae2e-b5bd69d5f667` | 102 Broad Street | 1000016 | 1919-1920 | proposed | no |
| `nyc-d19f1446-f579-5807-b783-5586673ff1e7` | 290 Henry Street | 1081962 | 1829 | proposed_with_conflict | yes |
| `nyc-b347c533-bd10-5743-943c-f3b23cab3d78` | 290 Henry Street | 1081965 | 1829 | proposed_with_conflict | yes |
| `nyc-634d114c-94f4-47f5-822b-9f55dab4adfd` | Classon/Fulgate Block Association Garden | 3414490 | none found | none_found | yes |
| `nyc-41c2970e-b538-40bb-96c9-63a38a9c4e09` | 321 Wythe Avenue | 3425680 | 2017 | proposed | no |
| `nyc-5f88fa0d-6b49-44a2-b4f3-3d307611d895` | Old Gravesend Cemetery | 3193423 | c. 1650-1658 | proposed_with_conflict | yes |
| `nyc-f1bb3c06-879c-5d95-a676-7ccba9344117` | Kings Highway at East 40th Street | 3339076 | ~1931 | proposed_with_conflict | yes |
| `nyc-1937895b-4726-5fc8-b3d5-1a5a28b2389d` | Flatlands Dutch Reformed Church Sunday School | 3339077 | ~1931 | proposed_with_conflict | yes |
| `nyc-eb988f53-91c0-4534-ae77-5c514f409a54` | Lincoln Avenue | 3343256 | 1971-1973 | proposed | no |
| `nyc-f3854e68-776e-4056-bd21-31a4c4187d0e` | 594 Powell Street | 3320012 | 1986 | proposed | no |
| `nyc-9d59622c-ee04-43a1-8afd-497b185fdd30` | Atkins Gardeners | 3256563 | 2002 (Parks acquisition) | proposed_as_parks_acquisition | no |
| `nyc-99676a3a-1f50-4705-a9bb-d9f864b75797` | 230 Avenue C | 1022553 | 1926 | proposed_with_conflict | yes |
| `nyc-ff55d5ee-e4af-456f-bfdd-9914a67f3173` | Los Amigos (Garden) | 1088347 | 2004 (Parks acquisition) | proposed_as_parks_acquisition | no |
| `nyc-59c3ea5f-ea18-5dab-af0d-f4e984864e4b` | Jones Building | 1001673 | 1897-1899 | proposed | no |
| `nyc-996573aa-4e26-5cb0-9b2e-0f33880a59d5` | Zion English Lutheran | 1079244 | 1801 | proposed_with_conflict | yes |
| `nyc-8cc5119a-9631-504f-9ba1-bd5514582f65` | 309 EAST 12 STREET | 1077709 | 1891-1892 | proposed_with_conflict | yes |
| `nyc-6a11ceb8-8f8d-5458-9f20-54befa8043c3` | New York House and School of Industry | 1083250 | 1878 | proposed_with_conflict | yes |
| `nyc-9a4be91c-fd1b-4f0b-ae59-713c9670be80` | 127 West 28th Street | 1015107 | 2008 | proposed | no |
| `nyc-4ac16b16-b906-43d9-b33b-0d8c8440fd29` | 237 East 55th Street | 1038579 | none found | none_found | no |
| `nyc-3c4277c5-2fed-5290-8c35-3a4eea589667` | Baumann Building | 1014436 | ~1907 | proposed_with_conflict | yes |
| `nyc-6c0e4524-1c59-4328-9029-cf8d66741b52` | 206 West 36th Street | 1083622 | 1917-1924 | proposed_secondary | yes |
| `nyc-b2e339d1-26ac-495f-80f0-3696a72b444c` | West 31st Street | 1089695 | 1969 | proposed | no |
| `nyc-48c20b9d-fde4-437f-9cac-477e1f07dada` | 444 10th Avenue | 1089382 | 2014 | proposed | no |
| `nyc-142e984c-7d48-4dd3-bbc6-12e81dec8aa0` | 11 Avenue | 1083785 | none proposed | hold_conflict | yes |
| `nyc-68efbcc6-96fd-55a5-a9fa-4de0073757fb` | 768 Fifth Avenue and 2 Central Park South | 1035254 | none proposed | hold_conflict | yes |
| `nyc-c652d7ed-aa8b-4df2-b8d0-a541a99b777d` | 208 East 79th Street | 1044182 | 1972 | proposed_secondary | no |
| `nyc-2ca67585-100a-5493-a416-e51ff12d339a` | 410 EAST 65 STREET | 1078417 | none proposed | hold_conflict | yes |
| `nyc-4679c37a-77e5-4a21-9598-ed071fa4bd3c` | Hunter Street | 4620265 | 2018 | proposed | no |
| `nyc-16ee1eb0-8122-4b0d-8337-e9dcfb1d3e2e` | 42-10 27th Street | 4617713 | 2017 | proposed | no |
| `nyc-d3944d44-4636-4958-bc09-905c0d799d9d` | 37-20 37th Avenue | 4458051 | 1963 | proposed_with_conflict | yes |
| `nyc-0ef9a1e7-e1a8-4899-bb4f-f5514b97994e` | Vernon Boulevard | 4542936 | 2009 | proposed_with_conflict | yes |
| `nyc-186af6fa-dcdb-46b3-b30c-bec10586d199` | Rev. Linnette C. Williamson Memorial Park | 1089069 | none found | none_found | no |
| `nyc-623e679c-c508-4c55-95b7-dd6466696d76` | Humacao Community Garden | 1089058 | 2002 (Parks acquisition) | proposed_as_parks_acquisition | no |
| `nyc-b3393197-c620-4a82-bd32-f1ec9d09c26b` | 193 Manhattan Avenue | 1055718 | 1916 | proposed_secondary | no |
| `nyc-ac007059-0bbb-427f-9021-1275d50d9a6c` | 1131 Ogden Avenue | 2088158 | 1947 | proposed | no |
| `nyc-b90c8c3f-dbee-4ccf-a26c-3980faf9f430` | Bronx Sunshine Garden | 2117995 | none found | none_found | no |
| `nyc-dfa7d0ab-b46e-4de2-ad7c-1155c9531efc` | Historic Street Lampposts | 2123955 | none found | none_found | no |
| `nyc-b66a04b3-bf2d-5ca7-a0cb-5fbab0137ca1` | St. John's Residence Hall (Fordham University) | 2102048 | 1845 | proposed_with_conflict | yes |
| `nyc-6be3d8f1-79c5-5193-9fde-47cbbfb8b3d2` | Eighth Coastal Artillery Armory | 2098783 | ~1913 | proposed_with_conflict | yes |
| `nyc-0bfd0048-7a6d-5f3b-81aa-1ed0a73dd3a4` | Eighth Coastal Artillery Armory | 2098782 | ~1913 | proposed_with_conflict | yes |
| `nyc-831735d4-56e2-5bd0-b823-3e4707ebde07` | 1771-1777 Andrews Avenue South | 2117903 | none proposed | hold_conflict | yes |
| `nyc-c85dc2fa-2801-42ab-9c0d-ecc72acad4ea` | West 14th Street | 1012223 | 1934 | proposed | no |
| `nyc-ecbbf043-f46e-43de-ac73-ce288d35ffcd` | Victory Boulevard | 5156898 | 1959 | proposed_with_conflict | yes |

Full ids, BBLs, tile bids, source URLs, and notes are in the CSV.

## Notes by building

### Firehouse, Engine Company 264 & 238, Hook and Ladder 134

Queens, BIN 4298240, LP-02609. LPC report: built 1910-12. Footprint year 1959. PLUTO year 2021. Propose 1910-1912 from LPC. Flag the city years.

Source: https://s-media.nyc.gov/agencies/lpc/lp/2609.pdf

### 209 Flagg Place, seven records

All seven share designation address 209 Flagg Place and LP-01400. They are not the 1898-99 Ernest Flagg House.

- BIN 5157902 is the water tower. LPC `date_combo` is Before 1909. The LP-1400 report says the tower and pre-1909 storage were enlarged in the early 1920s. Footprint and PLUTO year 1985 match the later Stern house on the same lot. Propose before 1909. Flag 1985.
- BIN 5022967, current address 16 Flagg Court. LPC notes: post-designation Stern house, c. 1984. City year 1985. Propose c. 1984. Flag the one-year difference.
- BINs 5022962, 5022968, 5022966, 5022965. LPC notes c. 1989. City year 1986. Propose c. 1989. Flag 1986.
- BIN 5124879. LPC notes c. 1996. City year 1996. Propose c. 1996.

Sources: LPC buildings dataset; https://s-media.nyc.gov/agencies/lpc/lp/1400.pdf

### 4302 4 AVENUE

Brooklyn, BIN 3426350, LP-01129. LPC: 68th Police Precinct Station House and Stable, built 1886. PLUTO year 2022, alteration 2020. Footprint year 2024. Hold. Do not apply 1886 or 2022-2024 until the standing fabric is confirmed.

Source: https://s-media.nyc.gov/agencies/lpc/lp/1129.pdf

### 102 Broad Street

Manhattan, BIN 1000016. Footprint year missing. PLUTO year 0. Wikidata Q130282147 opening 1920. CTBUH 24933: start 1919, completed 1920. Commons category ties the photographs to BIN 1000016. Other names: 104 Broad Street, Verizon Broad Street Building. Propose 1919-1920.

Sources: https://www.wikidata.org/wiki/Q130282147 ; CTBUH 24933

### 290 Henry Street, two records

Manhattan, BINs 1081962 and 1081965, LP-00088. LPC: St. Augustine's Chapel / All Saints' Free Church, completed 1829. Footprint and PLUTO year 1920 on the lot. The lot also has BIN 1081966. Propose 1829 from LPC. Flag 1920. Confirm which BIN is the chapel.

Source: https://s-media.nyc.gov/agencies/lpc/lp/0088.pdf

### Classon/Fulgate Block Association Garden

Brooklyn. Catalog BIN 3414490. Tile bid is `bin:3056874`, a different building at 67 Downing Street with city year 1955. Do not use 1955. Wikidata Q104665030 has no inception. No Parks acquisition date found. None found for the garden. Flag the tile/BIN mismatch. Shape-link review is another package.

### 321 Wythe Avenue

Brooklyn, BIN 3425680. Footprint year missing. PLUTO 2017, one building, 19 floors. Propose 2017.

### Old Gravesend Cemetery

Brooklyn, BIN 3193423, LP-00921. LPC: burial ground existed as early as 1658; earliest recorded burial 1650. PLUTO 1931. Parks acquisition 2003-03-04. Propose c. 1650-1658 as the cemetery origin. Flag 1931 and 2003.

Source: https://s-media.nyc.gov/agencies/lpc/lp/0921.pdf

### Flatlands church lot: garage and Sunday school

Brooklyn, BBL 3078120001. The church itself is BIN 3217044, LPC 1848. That BIN is not in this list of 52.

- BIN 3339076, LPC type Garage, date Not determined. Footprint and PLUTO 1931.
- BIN 3339077, Sunday school, LPC date Not determined. Footprint and PLUTO 1931. Wikidata Q5457932 inception 1660 describes the church, not this Sunday school.

Propose ~1931 as the city lot year, with the caveat that it is shared by three buildings. Do not use 1848 or 1660.

### Lincoln Avenue

Brooklyn, BIN 3343256. Catalog name is the street. This is one Linden Plaza tower on the Pitkin Yard air-rights lot. City years missing. NY SHPO draft nomination: Linden Plaza designed and constructed 1971-1973. Propose 1971-1973 as a complex year.

Source: https://parks.ny.gov/sites/default/files/2026-06/Linden%20Plaza%2C%20Brooklyn%2C%20Kings%20County.pdf

### 594 Powell Street

Brooklyn, BIN 3320012. Footprint year missing. PLUTO 1986, 3 floors. Propose 1986. Separate issue: footprint roof height 423 ft vs tile height 24 ft.

### Gardens with a Parks acquisition date

These are Parks dates, not construction years.

- Atkins Gardeners, BIN 3256563: 2002-11-20
- Los Amigos (Garden), BIN 1088347: 2004-09-27
- Humacao Community Garden, BIN 1089058: 2002-11-20

Source: NYC Parks Properties `enfh-gkve`

### 230 Avenue C

Manhattan, BIN 1022553. City years missing. Lot class U2, two buildings. Wikipedia: East River Generating Station commissioned 23 Nov 1926, later expanded. Propose 1926 as a plant year. Flag that this BIN may not be the original station building.

Source: https://en.wikipedia.org/wiki/East_River_Generating_Station

### Jones Building

Manhattan, BIN 1001673. LPC 1897-1899, architect Albert Wagner. Footprint and PLUTO 1899. Catalog evidence already notes 1899. Propose 1897-1899.

### Zion English Lutheran

Manhattan, BIN 1079244, LP-00085. LPC: completed 1801. Now Church of the Transfiguration. Footprint and PLUTO 1915. Propose 1801. Flag 1915.

Source: https://s-media.nyc.gov/agencies/lpc/lp/0085.pdf

### 309 EAST 12 STREET

Manhattan, BIN 1077709, LP-02274. LPC: Elizabeth Home for Girls, built 1891-2. Footprint and PLUTO 1920. Propose 1891-1892. Flag 1920.

Source: https://s-media.nyc.gov/agencies/lpc/lp/2274.pdf

### New York House and School of Industry

Manhattan, BIN 1083250, LP-01632. LPC: built 1878. Footprint and PLUTO 1931. Propose 1878. Flag 1931.

Source: https://s-media.nyc.gov/agencies/lpc/lp/1632.pdf

### 127 West 28th Street

Manhattan, BIN 1015107. Footprint year missing. PLUTO 2008, 18 floors. Propose 2008.

### 237 East 55th Street

Manhattan, BIN 1038579. City years missing. Class U4 telephone building. Museum photos dated 1928 and 1929 show a New York Telephone Building already standing. That is a latest-possible year, not a construction year. None found.

### Baumann Building

Manhattan, BIN 1014436. Footprint and PLUTO 1907. Catalog evidence cites PLUTO 1907. SKYDB and SkyscraperPage give 1908. Propose ~1907. Flag 1908.

### 206 West 36th Street

Manhattan, BIN 1083622. City years missing. Secondary sources: original 5-story building 1917; annex and added floors 1924. Propose 1917-1924 as unconfirmed. Flag the 1917 vs 1924 choice.

### West 31st Street

Manhattan, BIN 1089695. Catalog name is the street. Base lot PLUTO year 0, class U1. Condo BBL 1007297507, address 450 West 33rd Street, PLUTO 1969, 14 floors. Propose 1969 after confirming identity.

### 444 10th Avenue

Manhattan, BIN 1089382. Footprint year missing. PLUTO 2014, 14 floors. Propose 2014.

### 11 Avenue

Manhattan, BIN 1083785. Base lot PLUTO year 0, class U6. Condo lot 550 West 45th Street, PLUTO 2011, 31 floors. Footprint height about 306 ft. Hold. Do not apply 2011 without confirming this BIN is that condo building.

### 768 Fifth Avenue and 2 Central Park South

Manhattan, catalog BIN 1035254. The Plaza Hotel footprint is BIN 1035253, LPC 1905-1907, PLUTO 1907, height about 279 ft. This record is about 107 ft. LPC date for BIN 1035254 is Not determined. PLUTO condo year 1910 is address 22 Central Park South. Hold. Do not copy the Plaza Hotel year onto this BIN.

### 208 East 79th Street

Manhattan, BIN 1044182. City years missing. Class U4. A secondary contractor archive gives 1972 for the East 79th Street telephone central office. Propose 1972 as unconfirmed.

### 410 EAST 65 STREET

Manhattan, catalog BIN 1078417. Footprint year 1920. LPC has no row for this BIN. Sibling BIN 1078414, address 410 East 65th Street, LPC 1905-1906, footprint 1906. PLUTO lot year 1906. LPC LP-1692 dates the First Avenue Estate 1898-1915. Hold. Possible BIN mismatch.

### Hunter Street

Queens, BIN 4620265. Catalog name is the street. Footprint year missing. PLUTO 2018, 18 floors. Propose 2018.

### 42-10 27th Street

Queens, BIN 4617713. Footprint year missing. PLUTO 2017, 20 floors. Propose 2017.

### 37-20 37th Avenue

Queens, BIN 4458051. City years missing. Lot class U2, 40 buildings. Wikipedia: Ravenswood Generating Station commissioned 1963; later units 1965 and 2004. Tile height 499 ft matches the stacks. Catalog height about 205 ft. Propose 1963 as a plant year. Flag identity and later units.

Source: https://en.wikipedia.org/wiki/Ravenswood_Generating_Station

### Vernon Boulevard

Queens, BIN 4542936. Adjacent to the Ravenswood lot. Footprint year missing. PLUTO 2009. Wikipedia: Ravenswood Unit 40 first operated 2004. Propose 2009 from PLUTO. Flag 2004.

### Gardens with no year found

- Rev. Linnette C. Williamson Memorial Park, BIN 1089069. GreenThumb lists 65 West 128th Street. No construction year or Parks acquisition date found.
- Bronx Sunshine Garden, BIN 2117995. GreenThumb lists 1768 Bryant Avenue. No year found.

### 193 Manhattan Avenue

Manhattan, BIN 1055718. City years missing. Class U4. Secondary sources: Verizon Manhattan Avenue exchange built 1916 with six floors; seven floors added 1923. Propose 1916 as unconfirmed. If the present building is dated to completion of the addition, the finished year would be 1923.

### 1131 Ogden Avenue

Bronx, BIN 2088158. Footprint year missing. PLUTO 1947, alteration 2016, 26 floors. Propose 1947.

### Historic Street Lampposts

Bronx, BIN 2123955, LP-01961. LPC lists lampposts 70 and 71 on Kazimiroff Boulevard by the Haupt Conservatory. The report gives no installation year for those posts. PLUTO 1897 is the Botanical Garden lot. The 1997 designation date is not a construction year. None found.

Source: https://s-media.nyc.gov/agencies/lpc/lp/1961.pdf

### St. John's Residence Hall

Bronx, BIN 2102048, LP-00118. LPC: completed 1845, architect William Rodrigue. Footprint and PLUTO 1922. Footprint name: Fordham University Bishop's Hall. Propose 1845. Flag 1922 and the Bishop's Hall name.

Source: https://s-media.nyc.gov/agencies/lpc/lp/0118.pdf

### Eighth Coastal Artillery Armory, two utility records

Bronx, BINs 2098783 and 2098782, LP-00823. LPC armory: built 1912-1917. Footprint and PLUTO 1913. LPC notes: rear utility building, not discussed in the designation report. Propose ~1913 as the city year, with that caveat. Do not treat 1913 as a researched armory date.

Source: https://s-media.nyc.gov/agencies/lpc/lp/0823.pdf

### 1771-1777 Andrews Avenue South

Bronx, BIN 2117903, LP-01892. LPC: Messiah Home, built 1905-08. Footprint and PLUTO 1907. LPC notes for this BIN: non-contributing, non-historic addition. Hold. Do not apply 1905-08 or 1907 to the addition.

Source: https://s-media.nyc.gov/agencies/lpc/lp/1892.pdf

### West 14th Street

Manhattan, BIN 1012223. Catalog name is the street. Base lot PLUTO year 0, class U6. Condo BBL 1006467502, address 450 West 14th Street, PLUTO 1934, 15 floors. Propose 1934 after confirming identity.

### Victory Boulevard

Staten Island, BIN 5156898. Catalog name is the street. City years missing. Lot class Z7, 24 buildings. Arthur Kill Generating Station, 4401 Victory Boulevard. Con Edison: Unit 1 in 1948; Units 2 and 3 in 1959 and 1969. EIA: initial operation September 1959. Propose 1959 as a plant year. Flag the other unit years and confirm this BIN.

## Sources checked

- NYC Open Data building footprints, `5zhs-2jue`
- NYC PLUTO, `64uk-42ks`
- LPC individual landmark and historic district building database, `gpmc-yuvp`
- LPC designation reports at `https://s-media.nyc.gov/agencies/lpc/lp/`
- Wikidata
- NYC Parks Properties, `enfh-gkve`
- GreenThumb garden info, `p78i-pat6`
- CTBUH, for 102 Broad Street
- Wikimedia Commons, for BIN identity on 102 Broad Street
- Wikipedia, for East River and Ravenswood generating stations
- NY SHPO draft nomination, Linden Plaza
- EIA-860 / Con Edison, Arthur Kill Generating Station
- Secondary building lists, only where city and Wikidata years were missing

No paid APIs were used.

## What this PR does not do

- It does not write years into the catalog or the database.
- It does not promote buildings.
- It does not change map code, shape links, or catalog JSONL.
- It does not cover the 8 under-construction group-B towers or the hidden repeats.
