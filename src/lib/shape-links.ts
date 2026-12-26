// Map shapes that belong to a catalog page but carry no catalog id in nyc-buildings-3d.pmtiles.
// Matched by city building number, address and position. Tile building id -> catalog id.
export const shapeLinks: Record<string, string> = {
  "way:1275711615": "nyc-83a7bbb7-412a-41f5-841e-03888784b14c", // 262 Fifth Avenue
  "bin:1040549": "nyc-ce615378-52ea-4fd2-8799-a031c29d9bd3", // Sutton Tower
  "way:1197731542": "nyc-f30170a2-3961-4cf9-a12f-590f5fc4d72d", // 343 Madison Avenue
  "way:1202082407": "nyc-4e499547-9823-4809-b8bd-108ddb27d77e", // Casoni
  "bin:1028168": "nyc-c4f1babe-f439-41b3-ab62-4033d343ac9b", // 50 West 66th Street
  "bin:1026318": "nyc-8d1def77-0e10-4e90-a3ef-3ed47459dfac", // Deutsche Bank Center
  "way:292727038": "nyc-f5af77a4-6ab7-48b7-a80d-2bafea108582", // The Beekman Hotel & Residences
  "bin:1085962": "nyc-5d197c8f-783e-4113-9ca2-d9907c8fa668", // Silver Towers, West 42nd Street
  "way:265151168": "nyc-5207fced-cc97-4cc7-a3ff-45df568c506f", // 1710 Broadway
  "way:281273726": "nyc-a2163235-9043-417e-b4b5-a399ea7d002e", // 555TEN
  "bin:4619856": "nyc-c175a21b-ddbf-4fc1-a1cb-52bff92db4ad", // Gotham Point
  "way:1393560942": "nyc-02d66f4b-721d-4a28-88f2-4f8044e65ee8", // The Maybury
  "bin:1034521": "nyc-8da2e38d-f11e-453a-8e99-0213559cc7bb", // Baccarat Hotel & Residences
  "bin:1090706": "nyc-1a1a4fdf-de98-4e48-9a55-54bdf2292657", // Monogram New York
  "bin:1091604": "nyc-3a7127cc-4054-482c-b46d-6e186f9a72ea", // The Set
  "way:1097337646": "nyc-3885816c-eb2c-4870-b012-5736642cbf0d", // 52-03 Center Boulevard
  "way:788269399": "nyc-d343bb04-f1d2-44e0-b746-abcf8ee0d158", // The Ritz-Carlton New York, NoMad
  "bin:1087980": "nyc-61a65595-c178-45fc-b95d-48dfe44cdc67", // Icon
  "bin:3425050": "nyc-0be08749-a7fe-4db7-a258-86a79ab8301e", // One Domino Square
  "way:289852832": "nyc-4c38f200-b177-46a7-9dd5-5e3ce56ddbc8", // 1214 Fifth Avenue
  "bin:1039205": "nyc-40a979d2-2416-4fb4-880c-c6ee2fd4fb40", // 100 United Nations Plaza
  "bin:1037558": "nyc-4f824445-b3c4-417a-bedc-690f908a5466", // Summit New York
  "bin:1036926": "nyc-0efbd3ec-5e93-4a22-b5f3-67d854e57c46", // The Galleria
  "bin:1087510": "nyc-a33fdd9d-7a45-4051-8532-a1f05dcf86ce", // The Tower at 15 Central Park West
  "bin:1086065": "nyc-2b7719fa-b578-4309-a085-899477914794", // 220 Riverside Boulevard
  "way:250471902": "nyc-16b18df1-a7cc-4c84-bb40-1953e72adfb9", // 5 West 13th Street
  "bin:1076307": "nyc-c8cda172-96e6-408a-b747-b1a2db7516fb", // Bristol Plaza
  "way:474304536": "nyc-0787a380-3cb8-430d-8402-cd3276d548dc", // 21 West End Avenue
  "bin:1041908": "nyc-fb815645-a9c8-4866-9eaa-69ef89505d1b", // 515 Park Avenue
  "bin:3396776": "nyc-c7a49603-4762-4b08-9fab-1b01b33f6274", // City Point, Towers I and II
  "way:266933397": "nyc-8af2cd0a-c23a-4a58-8c34-cec7e07a551a", // 180 East 88th Street
  "way:1119498331": "nyc-3c712bcf-7bce-4724-97bb-2a4f4ff4ff7e", // 30-25 Queens Boulevard
  "bin:1090823": "nyc-38e30f7a-b907-4bb9-bf1c-ae7f5375cc5d", // RIU Plaza Manhattan Times Square
  "rel:2099133": "nyc-c65ee5ee-d008-4702-a151-314f1f998398", // 825 Third Avenue
  "bin:1028827": "nyc-69e5ee4c-c35d-4ebe-9dbd-02e65c61c681", // South Park Tower
  "bin:1015855": "nyc-d1a91b2e-37b5-40bd-8691-157510a7b3cf", // Solari
  "bin:3426300": "nyc-0791b920-1cfc-4830-957b-b16c61fbe6e8", // Brooklyn Crossing
  "bin:1001022": "nyc-82e36061-d423-48e9-9fe9-c132516feac3", // 20 Pine
  "bin:1076162": "nyc-61cfe9f2-2e39-41ef-b8b3-b7911755edf0", // The Highpoint
  "bin:1025450": "nyc-cba762f9-0d98-4291-960f-a0807fe74a1a", // The Sheffield
  "bin:3424477": "nyc-c35142ad-9fd7-4dd1-8b34-6b561d117c7b", // The Paxton
  "bin:1089308": "nyc-2dce1d69-c5c8-55b0-a1d0-b511bc9ab34a", // 2 World Trade Center, American Express headquarters project
  "way:457386018": "nyc-0527c49d-d549-433b-a66b-6fc459ba16b0", // 15 Hudson Yards
  "rel:2104855": "nyc-54f21660-1fc0-4711-88c2-c332974ee79d", // Home Insurance Plaza
  "way:700249054": "nyc-f5e0b836-fea5-4465-8a93-07cc49867c46", // 43-22 Queens Street
  "rel:2126972": "nyc-6d84c0bf-b489-5f81-8121-7ed46abb8219", // Sky House
  "rel:2123593": "nyc-b56c4fd6-3fd4-4173-8732-4f81b82dafa9", // Tribeca Tower
  "way:213924948": "nyc-bfb812a8-7702-5bfc-bf89-055cfadd077b", // Standard Oil Building
  "bin:1016919": "nyc-efe41996-29a6-4e4c-8bf5-30eeaad245b0", // Rose Hill
  "way:1240348353": "nyc-10c1c35c-a930-45eb-a8f3-2690867122f7", // 740 Eighth Avenue
  "bin:4624423": "nyc-42db29b1-f691-5633-8ec4-8d914323e8cc", // The Orchard
  "bin:1091905": "nyc-86485375-78a0-497f-b1c8-94dac84b1da4", // 111 Washington Street
  "bin:1079148": "nyc-2aee7564-315a-4102-8df5-b9dabdc80662", // 43 Park Place
  "way:1021569486": "nyc-338a695b-4f15-4c46-9bb1-5647bc5aefaa", // 450 11th Avenue
  "bin:1091784": "nyc-5daf5abf-3271-432e-abb9-0a81e3c92708", // 7 Platt Street
  "bin:1051485": "nyc-e18989f0-15ff-4b71-b016-2d210877b1f0", // 1425 Madison Avenue
  "bin:1083350": "nyc-e0b15f8a-abe3-4e8d-8dbb-89530aaf9540", // 80 Gold Street
  "bin:3034357": "nyc-1b2a12ed-d10b-482f-bebe-6af8dba15322", // 1720 Bedford Avenue
  "bin:3058411": "nyc-0c8da710-2600-4370-a192-ae8ba13e69df", // 240 Willoughby Street
};
