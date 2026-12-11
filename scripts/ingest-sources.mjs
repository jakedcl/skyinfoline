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
import { arcgisProvider } from "./lib/arcgis.mjs";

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
    // Slim: only what the site, the joins and the checks use. Internal IDs, shape area, edit dates and the
    // duplicate lot number are left out (they were about half of each row).
    keep: ["bin", "base_bbl", "height_roof", "ground_elevation", "construction_year", "last_status_type", "name"],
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
    // Slim: what the facts and checks read, plus the address for identification. Lot and building dimensions,
    // area splits, unit totals, ownership type, condo and map-lot plumbing are not stored.
    keep: [
      "bbl", "borough", "address", "bldgclass", "landuse", "numbldgs", "numfloors", "yearbuilt", "yearalter1",
      "yearalter2", "lotarea", "bldgarea", "unitsres", "histdist", "landmark", "zonedist1",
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
  // National Register of Historic Places listings in the five boroughs, from the National Park Service's
  // public feature layer (not Socrata, so it brings its own reader; see scripts/lib/arcgis.mjs). Slim: the
  // reference number, name, listing date, type, address and place, a point, and links. The layer has no
  // architect, style or significance fields (those live only in the nomination documents).
  nrhp_nyc: {
    dataset: "nps-nrhp-locations-points",
    title: "National Register of Historic Places, NYC listings (National Park Service)",
    provider: arcgisProvider({
      layer: "https://mapservices.nps.gov/arcgis/rest/services/cultural_resources/nrhp_locations/MapServer/0",
      editField: "EDIT_DATE",
    }),
    where: "State='NEW YORK' AND County IN ('New York','Kings','Queens','Bronx','Richmond')",
    // The layer has one point per mapped location, not per listing: a few listings have several points
    // (8 of 815 here), so the key is the reference number plus the NPS location GUID, which is unique.
    key: (r) => `${r.NRIS_Refnum}|${r.GEOM_ID}`,
    keep: [],
    transform: (r) => {
      const clean = (v) => (typeof v === "string" && v.trim() && v.trim() !== "False" ? v.trim() : null);
      const borough = { "New York": "Manhattan", Kings: "Brooklyn", Queens: "Queens", Bronx: "Bronx", Richmond: "Staten Island" }[r.County] ?? null;
      return {
        ref_number: String(r.NRIS_Refnum),
        location_id: r.GEOM_ID,
        name: clean(r.RESNAME),
        listed: clean(r.CertDate), // as the NPS gives it: YYYY-MM-DD, or YYYY-MM- when the day is not recorded
        category: clean(r.ResType), // building, district, site, structure or object
        status: clean(r.STATUS), // Listed, or Removed
        address: clean(r.Address),
        city: clean(r.City),
        county: r.County,
        borough,
        lon: r.lon, lat: r.lat,
        multiple_property_name: clean(r.MultiName),
        national_historic_landmark: r.Is_NHL === "Y" ? true : null,
        extant: clean(r.IS_EXTANT), // "Unknown" for most: the NPS has not confirmed each point
        npgallery_url: `https://npgallery.nps.gov/AssetDetail/NRIS/${r.NRIS_Refnum}`,
        nara_url: clean(r.NARA_URL), // the nomination form in the National Archives catalog, where digitized
      };
    },
  },
};
