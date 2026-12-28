// Reviewed housing-complex member links. Data only: the map does not read this yet.
// Rechecked 28 Dec 2026 against main at d16c3c9, including the Knickerbocker Village
// shape links added by #107. Does not change shape-links.ts, play-map, or the catalog.
//
// Later map color rule:
// - A complex year applies only to a member shape that has no catalog id, or whose
//   catalog building has no year.
// - A member that already has its own year keeps that year.
// - A member shape keeps its own catalog id when it already has one.
//
// Accessory rule: residential members are included. Low accessory footprints about
// 9–25 ft are left out unless they are clearly part of the residential complex.
// Those left-out footprints are listed in complexAccessoriesLeftOut.

export type ComplexKey =
  | "stuyvesant-town-peter-cooper-village"
  | "knickerbocker-village"
  | "vladeck";

export type ComplexRecord = {
  key: ComplexKey;
  name: string;
  mapYear: number;
};

// Map years chosen for a later coloring pass. Year conflicts stay in the comments.
export const complexes: readonly ComplexRecord[] = [
  {
    key: "stuyvesant-town-peter-cooper-village",
    name: "Stuyvesant Town–Peter Cooper Village",
    // First occupancy 1 August 1947 (Wikipedia, citing The New York Times).
    // City lot year for Stuyvesant Town (BBL 1009720001) is 1945; Peter Cooper
    // Village (BBL 1009780001) is 1947. One complex uses 1947 and keeps the 1945
    // city year visible as a conflict.
    mapYear: 1947,
  },
  {
    key: "knickerbocker-village",
    name: "Knickerbocker Village",
    // Matches PLUTO, the footprints, and the 12 live catalog records (c. 1935).
    // Wikipedia says the complex opened in 1934; Wikidata Q6422069 records
    // construction start 1933 and end 1934.
    mapYear: 1935,
  },
  {
    key: "vladeck",
    name: "Vladeck Houses",
    // Vladeck completed 1940-11-25 and Vladeck II completed 1940-10-25
    // (NYCHA Development Data Book). Treated as one complex.
    mapYear: 1940,
  },
];

// Tile bid -> complex key. Shared OSM shapes are listed once.
export const complexLinks: Record<string, ComplexKey> = {
  // Stuyvesant Town residential members. Four East 20th Street footprints share
  // OSM shape bin:1082859. BIN 1082883 is OSM way:94175893. BIN 1082871 is a
  // 120 ft city footprint whose tile height is short; it stays a residential member.
  "bin:1082644": "stuyvesant-town-peter-cooper-village",
  "bin:1082726": "stuyvesant-town-peter-cooper-village",
  "bin:1082766": "stuyvesant-town-peter-cooper-village",
  "bin:1082768": "stuyvesant-town-peter-cooper-village",
  "bin:1082769": "stuyvesant-town-peter-cooper-village",
  "bin:1082771": "stuyvesant-town-peter-cooper-village",
  "bin:1082848": "stuyvesant-town-peter-cooper-village",
  "bin:1082849": "stuyvesant-town-peter-cooper-village",
  "bin:1082850": "stuyvesant-town-peter-cooper-village",
  "bin:1082851": "stuyvesant-town-peter-cooper-village",
  "bin:1082853": "stuyvesant-town-peter-cooper-village",
  "bin:1082857": "stuyvesant-town-peter-cooper-village",
  "bin:1082858": "stuyvesant-town-peter-cooper-village",
  "bin:1082859": "stuyvesant-town-peter-cooper-village",
  "bin:1082860": "stuyvesant-town-peter-cooper-village",
  "bin:1082863": "stuyvesant-town-peter-cooper-village",
  "bin:1082865": "stuyvesant-town-peter-cooper-village",
  "bin:1082867": "stuyvesant-town-peter-cooper-village",
  "bin:1082868": "stuyvesant-town-peter-cooper-village",
  "bin:1082869": "stuyvesant-town-peter-cooper-village",
  "bin:1082870": "stuyvesant-town-peter-cooper-village",
  "bin:1082871": "stuyvesant-town-peter-cooper-village",
  "bin:1082874": "stuyvesant-town-peter-cooper-village",
  "bin:1082875": "stuyvesant-town-peter-cooper-village",
  "bin:1082877": "stuyvesant-town-peter-cooper-village",
  "bin:1082879": "stuyvesant-town-peter-cooper-village",
  "bin:1082880": "stuyvesant-town-peter-cooper-village",
  "bin:1082881": "stuyvesant-town-peter-cooper-village",
  "bin:1082882": "stuyvesant-town-peter-cooper-village",
  "way:94175893": "stuyvesant-town-peter-cooper-village",
  "bin:1082884": "stuyvesant-town-peter-cooper-village",
  "bin:1082885": "stuyvesant-town-peter-cooper-village",

  // Peter Cooper Village residential members. Four buildings are OSM ways with no BIN.
  "bin:1083680": "stuyvesant-town-peter-cooper-village",
  "bin:1083681": "stuyvesant-town-peter-cooper-village",
  "bin:1083682": "stuyvesant-town-peter-cooper-village",
  "bin:1083684": "stuyvesant-town-peter-cooper-village",
  "bin:1083685": "stuyvesant-town-peter-cooper-village",
  "bin:1083686": "stuyvesant-town-peter-cooper-village",
  "bin:1083687": "stuyvesant-town-peter-cooper-village",
  "bin:1083688": "stuyvesant-town-peter-cooper-village",
  "way:146394812": "stuyvesant-town-peter-cooper-village",
  "bin:1083690": "stuyvesant-town-peter-cooper-village",
  "bin:1083691": "stuyvesant-town-peter-cooper-village",
  "way:146394855": "stuyvesant-town-peter-cooper-village",
  "way:146394873": "stuyvesant-town-peter-cooper-village",
  "way:146394903": "stuyvesant-town-peter-cooper-village",
  "bin:1083695": "stuyvesant-town-peter-cooper-village",
  "bin:1083696": "stuyvesant-town-peter-cooper-village",
  "bin:1083697": "stuyvesant-town-peter-cooper-village",
  "bin:1083698": "stuyvesant-town-peter-cooper-village",
  "bin:1083699": "stuyvesant-town-peter-cooper-village",
  "bin:1083700": "stuyvesant-town-peter-cooper-village",
  "bin:1083701": "stuyvesant-town-peter-cooper-village",

  // Knickerbocker Village. The tiles draw the twelve residential wings as two
  // courtyard shapes. #107 already links those shapes:
  //   bin:1077585 -> nyc-abc2975b-8f05-45bd-b9a1-9454b58f91ad
  //   bin:1077591 -> nyc-69357643-0ef7-4c5a-a634-50d52cf4569b
  // Those catalog records are c. 1935, so the later color rule keeps 1935.
  "bin:1077585": "knickerbocker-village",
  "bin:1077591": "knickerbocker-village",

  // Vladeck (20 buildings) and Vladeck II (4 buildings).
  "bin:1077520": "vladeck",
  "bin:1077521": "vladeck",
  "bin:1077522": "vladeck",
  "bin:1077523": "vladeck",
  "bin:1077524": "vladeck",
  "bin:1077525": "vladeck",
  "bin:1077526": "vladeck",
  "bin:1077527": "vladeck",
  "bin:1077528": "vladeck",
  "bin:1077529": "vladeck",
  "bin:1083388": "vladeck",
  "bin:1083389": "vladeck",
  "bin:1083390": "vladeck",
  "bin:1083391": "vladeck",
  "bin:1083392": "vladeck",
  "bin:1083393": "vladeck",
  "bin:1083394": "vladeck",
  "bin:1083395": "vladeck",
  "bin:1083404": "vladeck",
  "bin:1083405": "vladeck",
  "bin:1083396": "vladeck",
  "bin:1083397": "vladeck",
  "bin:1083398": "vladeck",
  "bin:1083399": "vladeck",
};

export type ComplexAccessory = {
  bid: string | null;
  bin: string;
  complex: ComplexKey;
  heightFt: number;
  reason: string;
};

// Low accessory footprints left out of complexLinks.
export const complexAccessoriesLeftOut: readonly ComplexAccessory[] = [
  {
    bid: "bin:1082864",
    bin: "1082864",
    complex: "stuyvesant-town-peter-cooper-village",
    heightFt: 9.8,
    reason: "Low accessory shed on the Stuyvesant Town lot; not a residential member.",
  },
  {
    bid: "bin:1082876",
    bin: "1082872",
    complex: "stuyvesant-town-peter-cooper-village",
    heightFt: 13.8,
    reason: "Low accessory. City BIN 1082872 overlaps OSM bin:1082876, which has no current city footprint.",
  },
  {
    bid: "bin:1082878",
    bin: "1082878",
    complex: "stuyvesant-town-peter-cooper-village",
    heightFt: 12.9,
    reason: "Low accessory shed on the Stuyvesant Town lot; not a residential member.",
  },
  {
    bid: "bin:1082886",
    bin: "1082886",
    complex: "stuyvesant-town-peter-cooper-village",
    heightFt: 11.9,
    reason: "Low accessory shed on the Stuyvesant Town lot; not a residential member.",
  },
  {
    bid: "way:886044254",
    bin: "",
    complex: "stuyvesant-town-peter-cooper-village",
    heightFt: 13.1,
    reason: "About 4 m OSM shape overlapping the Stuyvesant Town lot, with no matching city BIN.",
  },
  {
    bid: "way:886044255",
    bin: "",
    complex: "stuyvesant-town-peter-cooper-village",
    heightFt: 13.1,
    reason: "About 4 m OSM shape overlapping the Stuyvesant Town lot, with no matching city BIN.",
  },
  {
    bid: "bin:1083679",
    bin: "1083679",
    complex: "stuyvesant-town-peter-cooper-village",
    heightFt: 11.8,
    reason: "Low accessory shed on the Peter Cooper Village lot; not a residential member.",
  },
  {
    bid: "bin:1083683",
    bin: "1083683",
    complex: "stuyvesant-town-peter-cooper-village",
    heightFt: 13.2,
    reason: "Low accessory shed on the Peter Cooper Village lot; not a residential member.",
  },
  {
    bid: null,
    bin: "1090005",
    complex: "knickerbocker-village",
    heightFt: 14,
    reason: "Low accessory on the Knickerbocker Village lot. No separate tile shape; the footprint sits inside grouped OSM shape bin:1077591.",
  },
  {
    bid: null,
    bin: "1090085",
    complex: "knickerbocker-village",
    heightFt: 14,
    reason: "Low accessory on the Knickerbocker Village lot. No separate tile shape; the footprint sits inside grouped OSM shape bin:1077585.",
  },
];
