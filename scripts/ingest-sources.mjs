// One entry per public dataset loaded into the raw layer. Approving a source means approving its entry:
// which dataset, which columns are kept, and what makes a row unique. Add sources here, not in the loader.
//   key:   how a row is identified. If several rows share a key (this happens: one building number can have
//          several records), the loader numbers them `#1`, `#2`... in a fixed order (by content), so a re-run
//          gives the same keys. A load is refused only if the source itself reports a different row count.
//   drop:  columns not stored (geometry we keep elsewhere, or columns we never use)
//   where: optional Socrata filter (used to load one borough while testing)
export const sources = {
  lpc_buildings: {
    dataset: "gpmc-yuvp",
    title: "Individual Landmark and Historic District Building Database (LPC)",
    key: (r) => [r.bin, r.bbl, r.des_addres, r.use_orig, r.build_type].join("|"),
    drop: ["the_geom", "shape_leng", "shape_area"],
  },
};
