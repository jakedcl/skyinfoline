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
  "bin:5145509": "nyc-45d11963-40e9-575e-8a39-0b7994cf27fb", // 70 Satterlee Street
  "bin:5111450": "nyc-f15b20ab-532d-5686-a47a-1868fb5d0ca2", // Prince's Bay Lighthouse Complex (Carriage House)
  "bin:5143399": "nyc-677c25c8-1d00-5f00-a368-ae9dbae8a45a", // New Dorp Light
  "bin:5001380": "nyc-36ef0bf9-35b8-563e-8b12-d20476ba2f92", // Hamilton Park Cottage
  "bin:5143080": "nyc-757ae786-5d92-598b-8044-5d2c571dcaf2", // 141 Nixon Avenue
  "bin:5137879": "nyc-8db00eca-2fc4-55b5-bfa9-927cc4e938c4", // 92 Harrison Street
  "bin:3337105": "nyc-b8dd413e-dfce-4b70-94f2-0554b8d93c13", // 4002 2nd Avenue
  "bin:3337106": "nyc-459be0d9-f4c2-48d2-bf4f-0a3c95579aa9", // 4002 2nd Avenue
  "bin:1080098": "nyc-59672b29-1664-48b5-9128-4bb651e925bd", // 19 West 4th Street
  "bin:1090946": "nyc-4d853796-d52e-4d5d-942a-7723e00e3dd3", // 50 Bowery
  "bin:1087916": "nyc-b6504802-513d-44d2-84e1-d61d4bc71b38", // 80 Gold Street
  "bin:1077591": "nyc-69357643-0ef7-4c5a-a634-50d52cf4569b", // Knickerbocker Village (100 Cherry Street)
  "bin:1077585": "nyc-abc2975b-8f05-45bd-b9a1-9454b58f91ad", // Knickerbocker Village (100 Cherry Street)
  "bin:1018164": "nyc-3d224835-b072-4616-99c5-f241f1cd9bc2", // 121 East 27th Street
  "bin:3000308": "nyc-1034d71f-2326-5ff0-a9c0-3c718a20b178", // Harriet and Thomas Truesdell House
  "bin:1085588": "nyc-f891be95-2108-4f1c-9033-cd98663073d2", // East 30th Street
  "bin:1086515": "nyc-2a144ac2-d1fa-406a-9f48-d302915e86f2", // Bellevue Hospital Center
  "bin:1048310": "nyc-ba9b223e-5ddc-436f-950a-893af3cb7fcd", // 1393 Lexington Avenue
  "bin:4439038": "nyc-316a5e6e-e274-4d2c-b612-0aeda2856e3a", // 45-40 Vernon Boulevard
  "bin:4005023": "nyc-cfcd93c2-66f3-4c71-b512-cf71d0809975", // 41-21 28th Street
  "bin:3035942": "nyc-4d4a0cba-c6a1-5cc7-93ba-a06ce05c266f", // Houses on Hunterfly Road, 1698 Bergen Street
  "bin:2102050": "nyc-3f46740f-b3b3-5777-9bf0-a21bd8b9e413", // Alumni House
  "bin:2097348": "nyc-a577cfcc-1ec1-5f80-b803-4222515c71df", // 2500 Westchester Avenue
  "bin:4446247": "nyc-9b494d16-e74a-51db-b921-8299975d2902", // 39-24 to 39-26 213th Street
  "way:70605978": "nyc-6bcfacc1-5b3c-4ed0-88fb-b587c53f08aa", // 99 Washington Street
  "mrel:4463147": "nyc-4f53bf97-9f4b-4d20-8ee0-3ebfd459f095", // Via 57 West
  "way:1237326694": "nyc-69b39544-e1e7-4332-a14a-af3dd6061394", // 70 Vestry
  "way:700018143": "nyc-fe68ec08-dca8-4707-aebf-5ad2074a0f8a", // 1 Clinton Street
  "way:301471961": "nyc-90cf72e1-5489-43d4-9841-cbb9d1e95245", // 231 East 43rd Street
  "way:292852075": "nyc-ffcecec1-511c-498b-9346-594106d30722", // 32 West 29th Street
  "way:241850431": "nyc-97d85576-2a94-40d1-8a1c-6bea58a3bbc8", // Battery Weed (Fort Richmond)
  "way:276541607": "nyc-ed71f46e-a81c-5af3-bac0-94a580849fb9", // Mount Saint Vincent Academy
  "bin:2094550": "nyc-831735d4-56e2-5bd0-b823-3e4707ebde07", // 1771-1777 Andrews Avenue South
  "rel:2100681": "nyc-26c49436-5ff7-589b-99eb-c2c138f8c1f6", // 30 Rockefeller Plaza
  "rel:2139546": "nyc-6f983a36-3012-42db-8122-b78aa2f0c88c", // 1411 Broadway
  "rel:2100634": "nyc-524174b2-1987-4d3a-b0ec-b2fab9582ddf", // Manhattan Place
  "way:137874157": "nyc-d2587203-7290-446c-a578-0b8e1897f4c2", // Paramount Plaza
  "rel:2104794": "nyc-ffe49b5a-d1f3-45d2-a977-efb027e14c9d", // Millennium Downtown
  "rel:3582161": "nyc-334ccf97-beda-446a-b81a-80b58b228231", // Crowne Plaza Times Square
  "bin:1084470": "nyc-820738bb-8a4c-4842-b4b1-9355dd2e076e", // 530 West 120th Street
  "rel:2139921": "nyc-6e979472-8f2c-4bcf-beaf-a230e9c246fd", // 622 Third Avenue
  "bin:3257059": "nyc-7199f667-c20f-4176-82a6-faa098fc4d18", // 6224 Second Avenue
};
