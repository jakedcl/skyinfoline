# Bridge deck outlines for a later 3D map layer

Static GeoJSON for the 35 major crossings in [bridges.md](bridges.md). The home map does not draw this file yet. `play-map.ts`, `play-map.tsx`, `shape-links.ts`, and `tower-shapes.ts` were not edited. Nothing was written to the database.

File: [`public/nyc-bridge-decks.geojson`](../../public/nyc-bridge-decks.geojson)

Outlines are OpenStreetMap `man_made=bridge` areas, retrieved 28 Dec 2026. © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). George Washington Bridge pylons are OSM ways `741784699` and `741784700`.

## Counts

| Item | Count |
| --- | --- |
| Bridges | 35 |
| Deck outlines | 39 |
| Tower outlines | 2 |
| Features in the file | 41 |

Robert F. Kennedy Bridge keeps three outlines under one key. Goethals Bridge and Kosciuszko Bridge each keep two span outlines under one key. George Washington Bridge has one deck and two pylons.

Each feature has `key`, `name`, `year`, `osm_id`, `wikidata`, `height`, `min_height`, `height_source`, and `kind` (`deck` or `tower`). `height` is the extrusion top in meters. `min_height` is the base. Deck features use a stated default thickness of **3 m**. That 3 m is a drawing default, not a measured slab.

## Height rule

1. Use OSM `height` when the outline has it. Brooklyn Bridge, Manhattan Bridge, Williamsburg Bridge, Queensboro Bridge, and Roosevelt Island Bridge do. Those OSM values match published deck or clearance figures, so they are used as `min_height`.
2. Otherwise use a free sourced clearance or deck elevation, converted from feet at 0.3048 m.
3. Add the 3 m default thickness to get `height`.
4. Movable bridges use the closed or normal clearance, so the static deck matches the usual position.

Pylons use OSM height 184 m and base 0.

No deck outline was left on thickness alone. Every deck has a sourced elevation or clearance.

## Dropped outlines

The proposal OSM ids all matched. These nearby `man_made=bridge` outlines were left out because they are not those ids:

- Different named bridges: `way:1384182837` Chaplain Washington Bridge (New Jersey), `way:988384680` Pulaski Skyway, `way:1119674820` Hamilton Avenue Bridge, `way:230757260` Brooklyn Heights Promenade.
- Unnamed outlines that overlap a kept deck, treated as extra pieces or approaches: `way:1016498840` (Wards Island), `way:1109088050` (Washington Bridge), `way:1112829239` (High Bridge), `way:1256786997` and `way:1256786998` (Harlem River Lift Bridge), `way:1256787043` and `way:1256787105` (Macombs Dam Bridge), `way:1300664653` and `way:1300664654` (Alexander Hamilton Bridge), `way:1302583940` (Henry Hudson Bridge).
- Highway, footway, and cycleway lines tagged `bridge=yes` with the same names. Those are road centerlines, not deck outlines.

Other unnamed `man_made=bridge` areas within about 250 m of a kept center did not overlap the kept decks and were left out as separate structures.

## Year and height conflicts kept visible

Map `year` is the original opening year.

- Brooklyn Bridge: 1883. OSM height 41; Wikipedia clearance 127 ft (38.7 m); Wikidata clearance 41 m. Catalog warehouse year c. 1938 is unchanged.
- Williamsburg Bridge: 1903. Wikipedia body 19 Dec; infobox 20 Dec.
- High Bridge: 1848. Wikidata inception 2015 is the walkway reopening.
- 145th Street Bridge: 1905. Wikipedia infobox 4 Aug; NYC DOT 24 Aug.
- Willis Avenue Bridge: 1901. Replacement opened 2010.
- Third Avenue Bridge: 1898. Later rebuilds in 1956 and 2004.
- Broadway Bridge: 1895 first Harlem Ship Canal span. Current span 1960/1961; Wikidata 1 Jul 1962.
- University Heights Bridge: 1895 original opening; moved to University Heights in 1908.
- Henry Hudson Bridge: 1936 original deck. Upper deck 1938; Wikidata inception 7 May 1938.
- George Washington Bridge: 1931. Dedicated 24 Oct; opened to traffic 25 Oct. Wikidata opening 24 Oct.
- Goethals Bridge: 1928 original. Current spans 2017 and 2018.
- Outerbridge Crossing: 1928. Wikidata inception 29 Jun 1929.
- Hell Gate Bridge: 1917 opening. Wikidata inception 30 Sep 1916; OSM `start_date` 1917.
- Kosciuszko Bridge: 1939 original. Current spans 2017 and 2019. Wikidata clearance 38 m is the 1939 bridge; current clearance 90 ft is used.
- Cross Bay Bridge: 1925 original. Current span 1970.
- City Island Bridge: 1901 original. Current span 2017. Clearance 8 ft is from the 1901 infobox.
- Arthur Kill Vertical Lift Bridge: 1959. Wikidata inception 2006 is the reopening.
- Verrazzano-Narrows Bridge: 1964 upper level. Wikipedia clearance 228 ft; Wikidata 66 m.
- Washington Bridge: Wikipedia clearance 134 ft; Wikidata height 30 m unused.
- Throgs Neck Bridge: Wikipedia clearance 142 ft; Wikidata height 41 m unused.
- Macombs Dam Bridge: Coast Guard closed clearance 27 ft; Wikipedia 25 ft.
- Harlem River Lift Bridge: OSM Wikidata tag `Q7137662` is a footballer. The file uses `Q7137622`. Year 1956 is the current lift bridge; earlier bridges stood here in 1841 and 1897.
- Robert F. Kennedy Bridge relation `5891266` is one outline over several spans. The file uses the Queens span clearance 143 ft for that outline. The Manhattan piece uses closed clearance 54 ft.

## What this does not do

- No map drawing, tower-to-deck color links, or catalog records.
- No merge. PR #81 and drafts #87, #99, #100, #101, and #102 were left alone.
