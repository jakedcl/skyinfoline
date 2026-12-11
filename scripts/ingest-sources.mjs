// One entry per public dataset loaded into the raw layer. Approving a source means approving its entry:
// which dataset, which columns are kept, and what makes a row unique. Add sources here, not in the loader.
//   key:   how a row is identified. If several rows share a key (this happens: one building number can have
//          several records), the loader numbers them `#1`, `#2`... in a fixed order (by content), so a re-run
//          gives the same keys. A load is refused only if the source itself reports a different row count.
//   drop:  columns not stored (geometry we keep elsewhere, or columns we never use)
//   keep:  alternatively, the only columns stored (for very wide datasets such as PLUTO)
//   where: optional Socrata filter (used to load one borough while testing)
//   transform: optional function(row) -> stored row (used to keep a centroid instead of a polygon)
//   fetch: instead of `dataset`, an async generator that yields pages (arrays) of rows from a source that is not
//          Socrata; it also needs `title`, `origin` (where the data comes from) and `license`. Such a source has
//          no published row count, so only the 90% shrink check in raw.apply_load guards the load.
import { fetchWikidataNyc } from "./lib/wikidata.mjs";

// Centre of a footprint (area-weighted over its polygons' outer rings), so the polygon itself need not be stored.
function centroid(geometry) {
  const polygons = geometry?.type === "Polygon" ? [geometry.coordinates] : geometry?.coordinates ?? [];
  let area = 0, x = 0, y = 0;
  for (const polygon of polygons) {
    const ring = polygon[0];
    for (let i = 0; i < ring.length - 1; i++) {
      const [x1, y1] = ring[i], [x2, y2] = ring[i + 1];
      const cross = x1 * y2 - x2 * y1;
      area += cross; x += (x1 + x2) * cross; y += (y1 + y2) * cross;
    }
  }
  if (!area) return null;
  return { lon: +(x / (3 * area)).toFixed(7), lat: +(y / (3 * area)).toFixed(7) };
}

export const sources = {
  lpc_buildings: {
    dataset: "gpmc-yuvp",
    title: "Individual Landmark and Historic District Building Database (LPC)",
    key: (r) => [r.bin, r.bbl, r.des_addres, r.use_orig, r.build_type].join("|"),
    drop: ["the_geom", "shape_leng", "shape_area"],
  },
  // Every building outline in the city. The master list of what exists. Polygons are not stored here
  // (they are large); the centre point is. Tiles for the map will be built from the full outlines later.
  footprints: {
    dataset: "5zhs-2jue",
    title: "NYC Building Footprints (OTI/DoITT)",
    key: (r) => String(r.bin),
    // Manhattan only until the storage decision (full city is about 0.5 GB here; see docs/ROADMAP.md).
    where: "starts_with(base_bbl,'1')",
    drop: ["the_geom", "shape_length"],
    transform: (r, keep) => ({ ...keep, centroid: centroid(r.the_geom) }),
  },
  // Tax-lot facts (year built, floors, land use, zoning). One row per lot, so these are lot facts, not
  // building facts. Owner names are never stored: they can identify private individuals.
  pluto: {
    dataset: "64uk-42ks",
    title: "Primary Land Use Tax Lot Output (PLUTO, DCP)",
    // PLUTO writes BBL as "1021180019.00000000"; the key is the plain 10-digit number so it joins to every other source.
    key: (r) => String(Math.trunc(Number(r.bbl))),
    // Manhattan only until the storage decision (full city is about 0.6 GB here; see docs/ROADMAP.md).
    where: "borough='MN'",
    keep: [
      "bbl", "borough", "block", "lot", "address", "zipcode", "cd", "bldgclass", "landuse", "numbldgs", "numfloors",
      "yearbuilt", "yearalter1", "yearalter2", "lotarea", "bldgarea", "comarea", "resarea", "unitsres", "unitstotal",
      "lotfront", "lotdepth", "bldgfront", "bldgdepth", "histdist", "landmark", "zonedist1", "ownertype", "condono",
      "appbbl", "latitude", "longitude", "version",
    ],
  },
  // Every designated or calendared building and site, with its LP number, landmark name, type and dates.
  lpc_designations: {
    dataset: "ncre-qhxs",
    title: "Designated and Calendared Buildings and Sites (LPC)",
    key: (r) => [r.bin_number, r.bbl, r.lp_number].join("|"),
    drop: ["location", ":@computed_region_f5dn_yrer", ":@computed_region_yeji_bk3q", ":@computed_region_sbqj_enih", ":@computed_region_92fq_4b7q"],
  },
  // Individual landmark sites, including the link to each designation report (the source for stories later).
  lpc_landmark_sites: {
    dataset: "buis-pvji",
    title: "Individual Landmark Sites (LPC)",
    key: (r) => [r.lpc_lpnumb, r.bbl].join("|"),
    drop: ["the_geom", "shape_leng", "shape_area"],
  },
  // Historic district boundaries (small; the outlines are kept so a point can be placed in its district).
  lpc_historic_districts: {
    dataset: "skyk-mpzq",
    title: "Historic Districts (LPC)",
    key: (r) => [r.lp_number, r.area_name].join("|"),
    drop: ["shape_leng", "shape_area"],
  },
  // Buildings and structures in the five boroughs that Wikidata knows about: a slim record per item (label,
  // classes, architects, dates, identifiers such as BIN, NRHP and LPC numbers, a point, height, image and Commons
  // category names, how many wikis link to it). Free text descriptions are not stored. Key = Wikidata item (QID).
  wikidata_nyc: {
    title: "Wikidata: buildings and structures in New York City",
    origin: "Wikidata Query Service (query.wikidata.org)",
    license: "CC0 1.0",
    key: (r) => r.qid,
    fetch: fetchWikidataNyc,
  },
};
