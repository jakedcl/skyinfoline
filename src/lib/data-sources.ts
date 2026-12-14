export type DataSource = {
  key: string; // matches the source name in our load history
  name: string;
  owner: string;
  href: string;
  use: string;
  terms: string;
  coverage?: string;
  publisherUpdates?: string;
};

// Public datasets we load. "publisherUpdates" is the update frequency the publisher lists on the dataset page itself.
export const dataSources: DataSource[] = [
  {
    key: "footprints",
    name: "NYC Building Footprints",
    owner: "NYC Office of Technology and Innovation (formerly DoITT), on NYC Open Data",
    href: "https://data.cityofnewyork.us/d/5zhs-2jue",
    use: "Draws each building’s outline on the map and in 3D, and gives roof height and the City’s building number (BIN).",
    terms: "NYC Open Data terms of use; credit the City of New York.",
    coverage: "Whole city.",
    publisherUpdates: "Weekly",
  },
  {
    key: "pluto",
    name: "Primary Land Use Tax Lot Output (PLUTO)",
    owner: "NYC Department of City Planning, on NYC Open Data",
    href: "https://data.cityofnewyork.us/d/64uk-42ks",
    use: "Adds facts about the lot a building stands on, such as year built, floors, land use and zoning.",
    terms: "NYC Open Data terms of use, with the Department of City Planning’s informational disclaimer.",
    coverage: "Whole city.",
    publisherUpdates: "Quarterly",
  },
  {
    key: "lpc_buildings",
    name: "Individual Landmark and Historic District Building Database",
    owner: "NYC Landmarks Preservation Commission, on NYC Open Data",
    href: "https://data.cityofnewyork.us/d/gpmc-yuvp",
    use: "Tells us which buildings are landmarks or sit in a historic district, with their original use and building type.",
    terms: "NYC Open Data terms of use; credit the City of New York.",
    publisherUpdates: "Every 6 months",
  },
  {
    key: "lpc_designations",
    name: "Designated and Calendared Buildings and Sites",
    owner: "NYC Landmarks Preservation Commission, on NYC Open Data",
    href: "https://data.cityofnewyork.us/d/ncre-qhxs",
    use: "Gives each landmark’s official landmark number (LP number), name, type and designation date.",
    terms: "NYC Open Data terms of use; credit the City of New York.",
    publisherUpdates: "As needed",
  },
  {
    key: "lpc_landmark_sites",
    name: "Individual Landmark Sites",
    owner: "NYC Landmarks Preservation Commission, on NYC Open Data",
    href: "https://data.cityofnewyork.us/d/buis-pvji",
    use: "Links each landmark to its official designation report.",
    terms: "NYC Open Data terms of use; credit the City of New York.",
    publisherUpdates: "Every 6 months",
  },
  {
    key: "lpc_historic_districts",
    name: "Historic Districts",
    owner: "NYC Landmarks Preservation Commission, on NYC Open Data",
    href: "https://data.cityofnewyork.us/d/skyk-mpzq",
    use: "Shows which historic district a building belongs to, using the district boundaries.",
    terms: "NYC Open Data terms of use; credit the City of New York.",
    publisherUpdates: "Quarterly",
  },
  {
    key: "nrhp_nyc",
    name: "National Register of Historic Places (New York City listings)",
    owner: "National Park Service, US Department of the Interior",
    href: "https://mapservices.nps.gov/arcgis/rest/services/cultural_resources/nrhp_locations/MapServer/0",
    use: "Tells us which buildings are on the National Register, with their reference number and listing date.",
    terms: "US Government work, public domain; the Park Service asks that it be used as general reference.",
  },
  {
    key: "wikidata_nyc",
    name: "Wikidata",
    owner: "Wikimedia Foundation, edited by volunteers",
    href: "https://www.wikidata.org/wiki/Wikidata:Main_Page",
    use: "Matches buildings to their architects, dates and Wikimedia Commons categories, which helps us find correctly identified photos.",
    terms: "CC0, free to reuse with no conditions.",
  },
];
