# Proposal: bridge records and housing-complex records

Review file for future database records. **Nothing in this file is applied.** No catalog row, context entity, `part_of` relationship, year, name, or identifier was written. The Neon database was read only. `play-map`, `shape-links.ts`, `catalog/*.jsonl`, and migrations were left unchanged.

This file turns two earlier review lists into proposed records:

- [bridges.md](bridges.md): the 35 major named crossings
- [complexes.md](complexes.md): Stuyvesant Town with Peter Cooper Village, Knickerbocker Village, and Vladeck with Vladeck II

Measured 28 Dec 2026 against `main` at `d16c3c9`, the live site, and Neon `catalog.buildings` (read-only). Opening years and member lists come from the two earlier proposal files, which used free public sources.

Adding any record below waits for Jake's OK.

## What Jake is being asked

1. Whether the 35 major crossings should later become catalog records, using the names and opening years in this file.
2. What to do with the existing Brooklyn Bridge catalog record `nyc-dfe3a196-f78c-46ea-8959-e8ea51a148dd`.
3. Whether the three housing groups should later become context-entity complex records, with `part_of` links from member buildings.

This file recommends answers. It does not apply them.

## Nothing here is applied

- No bridge records were added.
- No complex records were added.
- No `part_of` relationships were added.
- The Brooklyn Bridge warehouse record was not renamed, and its year `c. 1938` was not changed.
- Knickerbocker Village member years were not changed.
- No map code, shape links, catalog export files, or migrations were edited.

---

## 1. Proposed bridge records for the 35 major crossings

These 35 names are the first set in [bridges.md](bridges.md). Each row is a **proposal** for a later catalog record for the span itself. None of the 35 spans is a catalog record today.

Proposed records would receive a fresh `nyc-<uuid>` only after review. This file does not invent those ids.

Where free sources agree, the opening year is listed as the proposed year, still unapplied. Where sources disagree, both values stay visible and no year is chosen.

Related catalog footprints that already exist stay separate records. A new span record must not reuse those ids.

### Related catalog records already live

| Catalog id | Live name | What the footprint is | Live year | BIN |
| --- | --- | --- | --- | --- |
| `nyc-dfe3a196-f78c-46ea-8959-e8ea51a148dd` | Brooklyn Bridge | NYPD warehouse at 11 Front Street, Brooklyn, landmark lot LP-00098 | c. 1938 | 3000080 |
| `nyc-46d3b4fd-d1d6-4278-bd56-389fb7a00ea6` | High Bridge, Aqueduct and Pedestrian Walk | Manhattan footprint, 506 Edgecombe Avenue | c. 1949 | 1089159 |
| `nyc-1b3149e4-e77c-4ea9-8dd6-000e4768acd6` | High Bridge, Aqueduct and Pedestrian Walk | Bronx footprint, 1345 University Avenue | 1838–1848 (LPC) | 2120197 |
| `nyc-70402547-025b-4503-b0a2-27984d542627` | The Arch and Colonnade of the Manhattan Bridge Approach | Approach monument, Forsyth Street | c. 1915 | 1087221 |
| `nyc-0357945b-827d-4db6-923f-c0fe83a8c1a8` | Pershing Square Viaduct (Park Avenue Viaduct) | Viaduct already in the catalog | c. 1919 | — |

`catalog/buildings.jsonl` is an older export and still labels `nyc-1f914c67-e9e0-4759-8ef4-b894abcc6a94` as Brooklyn Bridge. The live record is **60 Water Street**.

### East River

| Proposed name | Opening year and source | Conflict to keep | Related catalog record |
| --- | --- | --- | --- |
| Brooklyn Bridge | 24 May 1883 (Wikipedia; NYC DOT; LPC LP-0098 completed 1883; OSM `start_date`; Wikidata Q125006) | Span 1883; warehouse catalog year c. 1938. See section 2. | `nyc-dfe3a196-…` warehouse |
| Manhattan Bridge | 31 Dec 1909 (Wikipedia; OSM; Wikidata Q125050) | none noted | Approach monument `nyc-70402547-…` |
| Williamsburg Bridge | 19 Dec 1903 (Wikipedia body) | Wikipedia infobox also says 20 Dec 1903 | none |
| Queensboro Bridge | 30 Mar 1909 (Wikipedia; Wikidata Q125157); OSM `start_date` 1909 | day vs year precision | none |

### Harlem River and nearby

| Proposed name | Opening year and source | Conflict to keep | Related catalog record |
| --- | --- | --- | --- |
| High Bridge | 30 May 1848 (Wikipedia aqueduct opening; Wikidata Q5754953 opening 1848) | Wikidata inception 2015 is the walkway reopening; Manhattan catalog footprint c. 1949; Bronx catalog footprint shows LPC 1838–1848 | `nyc-46d3b4fd-…` and `nyc-1b3149e4-…` |
| Washington Bridge | 1 Dec 1888 (Wikipedia) | none noted | none |
| Alexander Hamilton Bridge | 15 Jan 1963 (Wikidata Q621768 opening) | none noted | none |
| Macombs Dam Bridge | 1 May 1895 (Wikipedia; Wikidata Q6724821) | none noted | none |
| 145th Street Bridge | 4 Aug 1905 (Wikipedia infobox); Wikidata Q4549789 opening 1905 | Wikipedia article text also says 24 Aug 1905 | none |
| Madison Avenue Bridge | 18 Jul 1910 (Wikipedia; Wikidata Q3751430) | none noted | none |
| Third Avenue Bridge | 1 Aug 1898 (Wikipedia; Wikidata Q7784766); rebuilt 2004 | original opening vs rebuild | none |
| Willis Avenue Bridge | 22 Aug 1901 (Wikipedia; Wikidata Q2581529) | replacement opened 2 Oct 2010 | none |
| Robert F. Kennedy Bridge | 11 Jul 1936 (Wikidata Q125450) | none noted | none |
| Harlem River Lift Bridge | OSM `start_date` 1956 | OSM year only | none |
| Broadway Bridge | 26 Dec 1960 current span (Wikipedia; subway that day, highway Jan 1961) | Wikidata Q922869 opening 1 Jul 1962 | none |
| University Heights Bridge | 8 Jan 1908 (Wikipedia; Wikidata Q7894726); moved to University Heights | original Harlem Ship Canal span 1895 | none |
| Henry Hudson Bridge | 12 Dec 1936 original deck (Wikipedia) | Wikidata Q7718385 inception 7 May 1938 is the upper deck | none |
| Spuyten Duyvil Bridge | 1900 (OSM `start_date`; Wikidata Q7581637 opening) | year precision only | none |
| Wards Island Bridge | 18 May 1951 (Wikidata Q975801) | none noted | none |
| Roosevelt Island Bridge | 18 May 1955 (Wikidata Q282921) | none noted | none |

### Hudson, Narrows and Arthur Kill

| Proposed name | Opening year and source | Conflict to keep | Related catalog record |
| --- | --- | --- | --- |
| George Washington Bridge | 25 Oct 1931 upper level (Wikipedia); lower level 29 Aug 1962 | Wikidata Q125821 opening 24 Oct 1931 | none |
| Bayonne Bridge | 15 Nov 1931 (Wikipedia); Wikidata Q812580 opening 1931 | day vs year precision | none |
| Goethals Bridge | 10 Jun 2017 eastbound new span (Wikipedia); westbound 21 May 2018 | original opened 29 Jun 1928 | none |
| Outerbridge Crossing | 29 Jun 1928 (Wikipedia) | Wikidata Q2041955 inception 29 Jun 1929 | none |
| Arthur Kill Vertical Lift Bridge | 25 Aug 1959 (Wikipedia; Wikidata Q4799357); reopened 4 Oct 2006 | Wikidata inception 2006 is the reopening | none |
| Verrazzano–Narrows Bridge | 21 Nov 1964 upper level (Wikipedia; Wikidata Q125673); lower level 28 Jun 1969 | two opening dates | none |

### Other well-known crossings

| Proposed name | Opening year and source | Conflict to keep | Related catalog record |
| --- | --- | --- | --- |
| Hell Gate Bridge | 9 Mar 1917 (Wikipedia); OSM `start_date` 1917 | Wikidata Q1035131 inception 30 Sep 1916 | none |
| Bronx-Whitestone Bridge | 29 Apr 1939 (Wikidata Q125543) | none noted | none |
| Throgs Neck Bridge | 11 Jan 1961 (Wikidata Q125575) | none noted | none |
| Kosciuszko Bridge | 27 Apr 2017 current eastbound span (Wikipedia); westbound 29 Aug 2019 | original opened 23 Aug 1939; Wikidata Q6433023 opening 1939 | none |
| Pulaski Bridge | 10 Sep 1954 (Wikipedia; Wikidata Q606796 inception) | none noted | none |
| Marine Parkway Bridge | 3 Jul 1937 (Wikidata Q2487804) | none noted | none |
| Cross Bay Bridge | 28 May 1970 (Wikidata Q2487796) | none noted | none |
| Rikers Island Bridge | 22 Nov 1966 (Wikidata Q7334026) | none noted | none |
| City Island Bridge | 4 Jul 1901 (Wikidata Q284065) | none noted | none |

Count: **35** proposed span records. All 35 remain proposals.

A later map change that draws decks or links white 3D-tile towers is separate work and is not proposed as a database write here.

---

## 2. Brooklyn Bridge year and the warehouse record

The live catalog record `nyc-dfe3a196-f78c-46ea-8959-e8ea51a148dd` is named **Brooklyn Bridge**. Its footprint is the NYPD warehouse at **11 Front Street**, Brooklyn, **BIN 3000080**, BBL 3000350021. The live page shows year **c. 1938**, roof 36.54 ft, two floors, city building class E9. Those city facts belong to the warehouse.

LPC LP-00098 includes Brooklyn Tax Map Block 35 Lot 21 **in part**, "those parts of these lots which contain a portion of the Brooklyn Bridge." Promotion copied the landmark name onto the warehouse footprint.

Sources for the span agree on **1883**:

| Source | What it says |
| --- | --- |
| OSM way `375157262` | `start_date=1883-05-24`, Wikidata `Q125006` |
| Wikidata [Q125006](https://www.wikidata.org/wiki/Q125006) | official opening 24 May 1883; construction 1869–1883 |
| LPC designation report [LP-0098](https://s-media.nyc.gov/agencies/lpc/lp/0098.pdf) | begun 1867, completed 1883 |
| [NYC DOT Brooklyn Bridge](https://www.nyc.gov/html/dot/html/infrastructure/brooklyn-bridge.shtml) | completed in 1883 |
| [Wikipedia, Brooklyn Bridge](https://en.wikipedia.org/wiki/Brooklyn_Bridge) | opened 24 May 1883 |
| OTI footprints BIN 3000080 | construction year 1938 |
| PLUTO BBL 3000350021 | year built 1938 |

### Recommendation

**Keep** `nyc-dfe3a196-f78c-46ea-8959-e8ea51a148dd`. It is a real building record with a stable id, BIN 3000080, and the warehouse year c. 1938.

**Rename** it so the catalog name describes the warehouse at 11 Front Street. A later reviewed name could be `NYPD warehouse, 11 Front Street` or another warehouse label Jake prefers. The landmark number LP-00098 can stay as evidence on that lot.

Leave the warehouse year as **c. 1938**. That year is correct for BIN 3000080.

Do **not** leave this record as the landmark footprint of the span. The mapped shape is the 36.54 ft warehouse. The span, towers, and 1883 opening belong on a **new** Brooklyn Bridge record.

A new bridge record **must not silently replace** `nyc-dfe3a196-…`. The warehouse id stays. The span gets its own id. Search, the building page, and any later map link should keep the two identities distinct.

This recommendation is unapplied. The live name is still Brooklyn Bridge, and the live year is still c. 1938.

High Bridge has a similar split and is also left unchanged: the aqueduct opened in 1848; the Manhattan catalog footprint is c. 1949; the Bronx catalog footprint shows LPC 1838–1848. A later High Bridge span record would likewise sit beside those two footprint records.

---

## 3. Proposed complex records and `part_of` relationships

The catalog already uses context entities for groups: American Copper Buildings complex, World Trade Center campus, Hudson Terminal Buildings, and Waldorf-Astoria, original Fifth Avenue complex. Member buildings point at those entities with `part_of`. The same pattern is proposed here.

Proposed complex records would be context entities. They would receive fresh ids only after review. `apply_claim` currently refuses relationship edits, so any later `part_of` write needs a reviewed path. None of that is done here.

[complexes.md](complexes.md) left open whether Stuyvesant Town and Peter Cooper Village are one complex or two, and whether Vladeck and Vladeck II are one complex or two. This file proposes **one** Stuyvesant Town–Peter Cooper Village complex and **one** Vladeck complex that includes Vladeck II.

### 3.1 Stuyvesant Town with Peter Cooper Village — one complex

Proposed context-entity name: **Stuyvesant Town–Peter Cooper Village**.

Private Metropolitan Life development. Wikidata lists the pair as one neighborhood ([Q1588578](https://www.wikidata.org/wiki/Q1588578)). PLUTO keeps two tax lots.

| Fact | Value | Source |
| --- | --- | --- |
| Stuyvesant Town lot | BBL 1009720001, 240 First Avenue, 39 buildings | PLUTO; [complexes.md](complexes.md) |
| Stuyvesant Town city year | 1945 | PLUTO `yearbuilt`; OTI footprints |
| First occupancy | 1 August 1947 | [Wikipedia, Stuyvesant Town–Peter Cooper Village](https://en.wikipedia.org/wiki/Stuyvesant_Town%E2%80%93Peter_Cooper_Village) |
| Peter Cooper Village lot | BBL 1009780001, 342 First Avenue, 23 buildings | PLUTO |
| Peter Cooper Village city year | 1947 | PLUTO; OTI footprints |

**Year conflict to keep:** the Stuyvesant Town city lot year is **1945**; first occupancy is **1947**. Peter Cooper Village city year 1947 matches the opening period. This proposal does not pick one Stuyvesant Town year.

No live catalog record matches a BIN on either lot. `part_of` links therefore wait until member building records exist. Proposed later members are the 39 Stuyvesant Town BINs and 23 Peter Cooper Village BINs listed in [complexes.md](complexes.md). Neighboring lots stay outside the complex.

Building-count conflict to keep: Wikipedia's 55 buildings versus PLUTO's 39 + 23 tax-lot buildings.

### 3.2 Knickerbocker Village

Proposed context-entity name: **Knickerbocker Village**.

Private limited-dividend housing on BBL 1002530001, 100 Cherry Street. Twelve live catalog records, all c. 1935.

**Year conflict to keep:** city data and the catalog say **1935**; [Wikipedia](https://en.wikipedia.org/wiki/Knickerbocker_Village) and Wikidata [Q6422069](https://www.wikidata.org/wiki/Q6422069) say **1934** (Wikidata construction 1933–1934). This proposal does not pick one year, and it does not change the twelve member years.

Proposed `part_of` links, from each existing member to the new complex:

| Catalog id | Live name | BIN |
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

Low BINs 1090005 and 1090085 are 14 ft footprints on the same lot, with no catalog record. Whether they later join the complex is a mapping review, not a write in this file.

The twelve member records stay. A complex record groups them; it does not merge them.

### 3.3 Vladeck with Vladeck II — one complex

Proposed context-entity name: **Vladeck Houses**.

NYCHA lists Vladeck and Vladeck II as two developments. Wikipedia treats Vladeck II as the four-building companion across Cherry Street. This proposal groups them as one complex, with both NYCHA names kept as aliases.

| Development | Completed | Residential buildings | Source |
| --- | --- | --- | --- |
| VLADECK | 1940-11-25 | 20 | NYCHA Data Book `evjd-dqpz` |
| VLADECK II | 1940-10-25 | 4 | NYCHA Data Book |

Wikipedia: Vladeck construction finished 20 November 1940; Vladeck II finished 25 October 1940. Footprint and PLUTO years are **1940**. Wikidata [Q7938212](https://www.wikidata.org/wiki/Q7938212).

**Year:** sources agree on **1940**. Day-level completion dates differ by development and by source; those day differences stay visible. This proposal does not write 1940 onto any record.

Vladeck lots: 1002600001, 1002600075, 1002670024. Vladeck II lot: 1002630001. Member BINs are listed in [complexes.md](complexes.md): 20 Vladeck footprints and 4 Vladeck II footprints.

No live catalog record matches these BINs. `part_of` links wait until member building records exist.

---

## Decisions still with Jake

1. Approve, narrow, or widen the 35 proposed bridge records.
2. Approve the warehouse recommendation: keep `nyc-dfe3a196-…`, rename it to the warehouse, leave its year c. 1938, and add a separate Brooklyn Bridge span record dated 1883.
3. Approve the three complex records and the Knickerbocker `part_of` list.
4. Choose how a later complex year is stored while the conflicts above remain open.

Until those decisions, every name, year, and relationship in this file stays a proposal.

## What this PR does not do

- No database writes of any kind.
- No edits to `play-map`, `shape-links.ts`, `catalog/*.jsonl`, or migrations.
- No year correction on `nyc-dfe3a196-…`.
- No merge. PR #81 and drafts #87, #99, #100, #101, and #102 were left alone.
