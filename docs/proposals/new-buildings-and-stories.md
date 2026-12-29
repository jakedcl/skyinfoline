# Proposal: new buildings, record fixes and stories

**Applied to the database on 29 Dec 2026, after Jake approved it.** All 32 buildings, 19 fixes and 34 fun facts went in, plus 201 of the 202 `ready` architects. The one left out is [1260 6 Avenue](https://skyinfoline.dcldev.com/buildings/nyc-64fb266e-e65d-5f8f-85d9-a7d02e819ff4), whose identity is unclear. The rows that need a person to check were not applied. Four of the architects went to duplicate records that the site hides. The text below is the proposal as reviewed.

Retrieved 29 Dec 2026 from Wikipedia, Wikidata, city building footprints and, for the South Bushwick church, local news.

| Part | Count |
| --- | ---: |
| [New buildings](#new-buildings) | 32 (20 lost, 12 standing) |
| [Records with wrong facts or names](#records-to-fix) | 19 |
| [Fun facts for existing buildings](#fun-facts) | 34 |
| [Missing architects](#missing-architects), ready to approve | 202 |
| Missing architects that need a person to check | 166 |

Data files: [new-buildings-and-stories.json](new-buildings-and-stories.json) has the source link, article revision and quote for every row. [missing-architects.csv](missing-architects.csv) has the architects.

## What Jake is being asked

1. Which new buildings to add.
2. Whether to apply the record fixes. The first two matter most, because the site shows two lost buildings as standing.
3. Whether to add the fun facts, and whether the wording suits the site.
4. Whether to add the 202 ready architects.

## New buildings

None of these matched an existing record by name, address or location. Close matches were neighbors or the building that later replaced it. Map points come from Wikipedia unless the note gives a city BIN.

### Lost

| Building | Years | Architect | Story | Check first |
| --- | --- | --- | --- | --- |
| [Polo Grounds](https://en.wikipedia.org/wiki/Polo_Grounds), Manhattan | 1890, rebuilt 1911 to 1964 | Not confirmed | It was knocked down in 1964 with a wrecking ball painted to look like a baseball, the same one used on Ebbets Field. | Four ballparks used this name. This record is the last one, in Coogan's Hollow. |
| [Barnum's American Museum](https://en.wikipedia.org/wiki/Barnum's_American_Museum), Manhattan | opened 1841 to 1865 (fire) | Not confirmed | P. T. Barnum's museum had a flea circus and a loom powered by a dog, and sold about 38 million tickets at 25 cents each. | 1841 is when the museum opened, not the building's construction year. |
| [Hotel Astor](https://en.wikipedia.org/wiki/Hotel_Astor), Manhattan | 1904 to 1967 | Clinton & Russell | The Astor family's Times Square hotel had 1,000 guest rooms, plus two underground levels with its own wine cellar. | The same article also says "built in 1905". One Astor Plaza replaced it. |
| [Metropolitan Opera House, 39th Street](https://en.wikipedia.org/wiki/Metropolitan_Opera_House_%2839th_Street%29), Manhattan | 1883 to 1967 | J. Cleaveland Cady | Its plain, industrial-looking exterior earned it the nickname "The Yellow Brick Brewery". | The office tower that replaced it, 1411 Broadway, is a separate catalog record. |
| [Lenox Library](https://en.wikipedia.org/wiki/Lenox_Library_%28New_York_City%29), Manhattan | 1877 to 1912 | Richard Morris Hunt | It held the first Gutenberg Bible to cross the Atlantic. The Frick mansion now stands on the site. |  |
| [Cornelius Vanderbilt II House](https://en.wikipedia.org/wiki/Cornelius_Vanderbilt_II_House), Manhattan | 1883 to about 1926 | George B. Post, Richard Morris Hunt | It was the largest private home ever built in New York City. Before demolition, the public could tour it for 50 cents. | Sold in 1926. The exact demolition year needs a source. Bergdorf Goodman replaced it. |
| [William A. Clark House](https://en.wikipedia.org/wiki/William_A._Clark_House), Manhattan | 1911 to 1927 | Lord, Hewlett & Hull | Senator Clark's 121-room house had 31 baths, four art galleries and its own underground rail line to bring in coal. | 960 Fifth Avenue replaced it. |
| [Charles M. Schwab House](https://en.wikipedia.org/wiki/Charles_M._Schwab_House), Manhattan | 1906 to 1948 | Maurice Hébert | Schwab offered his 75-room mansion as the mayor's official home. Fiorello La Guardia turned it down: "What, me in that?" |  |
| [Roxy Theatre](https://en.wikipedia.org/wiki/Roxy_Theatre_%28New_York_City%29), Manhattan | 1927 to 1960 | Walter W. Ahlschlager | The 5,920-seat "Cathedral of the Motion Picture" was where the Roxyettes danced before they became the Rockettes. |  |
| [Latting Observatory](https://en.wikipedia.org/wiki/Latting_Observatory), Manhattan | 1853 to 1856 (fire) | William Naugle | This 315-foot wooden tower was the city's tallest structure in 1853, and is credited as an inspiration for the Eiffel Tower. | Stood beside the Crystal Palace, which is already in the catalog. |
| [Croton Distributing Reservoir](https://en.wikipedia.org/wiki/Croton_Distributing_Reservoir), Manhattan | 1842 to 1890s | Not confirmed | People strolled on top of its 25-foot-thick walls. Part of its foundation survives inside the New York Public Library. | The library on this site is a separate catalog record. |
| [The Tombs (Halls of Justice)](https://en.wikipedia.org/wiki/The_Tombs), Manhattan | 1838 to 1902 | John Haviland | This Egyptian-style jail was built over a filled-in pond and began to sink soon after it opened. | Three later jails shared the nickname. This record is only the first. The address needs a better source. |
| [Elephantine Colossus](https://en.wikipedia.org/wiki/Elephantine_Colossus), Brooklyn | 1885 to 1896 (fire) | James V. Lafferty | A 122-foot building shaped like an elephant, with a cigar store in the front legs and the entrance in the back ones. |  |
| [Deutsche Bank Building](https://en.wikipedia.org/wiki/Deutsche_Bank_Building), Manhattan | 1974 to 2007-2011 | Shreve, Lamb & Harmon | The South Tower's collapse tore a 24-story gash in it on September 11. It was contaminated and taken down floor by floor. | Formerly Bankers Trust Plaza. |
| [Marriott World Trade Center](https://en.wikipedia.org/wiki/Marriott_World_Trade_Center), Manhattan | 1981 to 2001 | Skidmore, Owings & Merrill | It was the first major hotel to open in Manhattan south of Canal Street since 1836. | The current 3 World Trade Center reuses the address and is a separate record. |
| [Ziegfeld Theatre (1927)](https://en.wikipedia.org/wiki/Ziegfeld_Theatre_%281927%29), Manhattan | 1927 to 1966 | Joseph Urban, Thomas W. Lamb | Show Boat opened here in 1927. A carved head from the facade still sits outside a house on East 80th Street. |  |
| [Fifth Avenue Hotel](https://en.wikipedia.org/wiki/Fifth_Avenue_Hotel), Manhattan | 1859 to 1908 | Griffith Thomas, William Washburn | Mocked as "Eno's Folly" for being too far uptown, it had the first passenger elevator in a US hotel. | Two later hotels reused the name. No map point in the source. |
| [Madison Square Garden, third](https://en.wikipedia.org/wiki/Madison_Square_Garden_%281925%29), Manhattan | 1925 to 1968 | Thomas W. Lamb | Marilyn Monroe sang "Happy Birthday" to President Kennedy here in 1962. | The catalog already has the first, second and current Gardens. This fills the gap. |
| [New York Biltmore Hotel](https://en.wikipedia.org/wiki/New_York_Biltmore_Hotel), Manhattan | 1913 to 1981 onward | Warren and Wetmore | Couples met "under the clock" here. The clock was later put in the lobby of the office building that replaced the hotel. | The steel frame survives inside the replacement building, which the catalog has as 333 Madison Avenue. Decide whether to link the two records. |
| [Drake Hotel](https://en.wikipedia.org/wiki/Drake_Hotel_%28New_York_City%29), Manhattan | 1926 to after 2006 | Not confirmed | Led Zeppelin had $203,000 in cash stolen from a safe deposit box here in July 1973. | 432 Park Avenue replaced it. The exact demolition year needs a source. |

### Standing

| Building | Years | Architect | Story | Check first |
| --- | --- | --- | --- | --- |
| [Vessel](https://en.wikipedia.org/wiki/Vessel_%28structure%29), Manhattan | 2019 | Thomas Heatherwick | It has 154 flights of stairs, about 2,500 steps and 80 landings, and is modeled on Indian stepwells. | City data has two footprints here (BIN 1090391 and 1090967). Pick one before adding. |
| [The Shed](https://en.wikipedia.org/wiki/The_Shed_%28arts_center%29), Manhattan | 2019 | Diller Scofidio + Renfro, Rockwell Group | Its 8-million-pound outer shell rolls open or closed on wheels in about five minutes. | City data merges it with the 15 Hudson Yards footprint (BIN 1089411), so it has no BIN of its own. |
| [Belvedere Castle](https://en.wikipedia.org/wiki/Belvedere_Castle), Manhattan | 1869 | Calvert Vaux, Jacob Wrey Mould | Central Park's weather readings have been taken at this mock castle since 1919. | BIN 1083837. Built year is unsettled: designed 1867, in use by 1869, city footprint says 1872. |
| [New York State Pavilion, Tent of Tomorrow](https://en.wikipedia.org/wiki/New_York_State_Pavilion), Queens | 1964 | Philip Johnson, Richard Foster | Its floor was a giant terrazzo highway map of New York State. | BIN 4464054. City footprint name: "FMCP-NYS Pavilion-Tent of Tomorrow". The towers next to it are already in the catalog under an address. |
| [Arthur Ashe Stadium](https://en.wikipedia.org/wiki/Arthur_Ashe_Stadium), Queens | 1997 | Not confirmed | It is the largest tennis stadium in the world, with 23,771 seats. | BIN 4467715. City footprint name: "Arthur Ashe Stadium". Rossetti designed the 2016 roof. The original architect needs a source. |
| [Perelman Performing Arts Center](https://en.wikipedia.org/wiki/Perelman_Performing_Arts_Center), Manhattan | 2023 | REX, Davis Brody Bond | Its walls are 5,000 panels of Portuguese marble that glow amber at night. | BIN 1090954. The street address needs a source. City data agrees on 2023 and 140 ft. |
| [St. Nicholas Greek Orthodox Church and National Shrine](https://en.wikipedia.org/wiki/St._Nicholas_Greek_Orthodox_Church_%28Manhattan%29), Manhattan | 2022 | Santiago Calatrava | It replaces a church in an 1830s house and former tavern that was destroyed on September 11, 2001. | BIN 1089707. City footprint says 2016, when the frame was topped out. |
| [Ellis Island Main Building](https://en.wikipedia.org/wiki/Ellis_Island), Manhattan | 1900 | Boring & Tilton | The Black Tom explosion of 1916 brought down its roof. The tiled ceiling there now is the replacement. | BIN 1085964. The island is split between New York and New Jersey. |
| [Little Red Lighthouse](https://en.wikipedia.org/wiki/Little_Red_Lighthouse), Manhattan | 1921 (moved here) | Not confirmed | It was due to be auctioned off until young fans of a 1942 children's book protested. | First stood at Sandy Hook, New Jersey. City landmark since 1991. No city footprint found; the map point is approximate. |
| [Studio Museum in Harlem](https://en.wikipedia.org/wiki/Studio_Museum_in_Harlem), Manhattan | 2025 | Not confirmed | Its new five-story home stands on the site of the museum's old building. | BIN 1091054. David Adjaye was commissioned in 2015 and the museum cut ties by 2023, so the architect credit needs a decision. |
| [Hall of Fame for Great Americans](https://en.wikipedia.org/wiki/Hall_of_Fame_for_Great_Americans), Bronx | 1901 | Stanford White | It was the first hall of fame in the United States: a 630-foot colonnade that also hides a retaining wall. | It wraps around Gould Memorial Library, which is a separate record. No footprint of its own. |
| [Washington Square Arch](https://en.wikipedia.org/wiki/Washington_Square_Arch), Manhattan | 1895 (dedicated) | Stanford White | Workers digging its foundation found human remains, a coffin and a gravestone dated 1803. | Nearest footprint (BIN 1088400, 25 m away, city year 2013) is not confirmed as the arch. |

## Records to fix

These are already on the site. Many were added from city data by rule, and the matched footprint, height or year belongs to a different part of the site or to the building that stood there before. Where sources disagree, the plan is to keep both values.

| Record | Problem | Proposed | Source |
| --- | --- | --- | --- |
| [7 Avenue](https://skyinfoline.dcldev.com/buildings/nyc-d14debfa-f41d-490f-81f8-22fbf698657b) | Named "7 Avenue" and marked standing. It is the Hotel Pennsylvania: city footprint BIN 1015191 is named "Pennsylvania Hotel". | Rename to Hotel Pennsylvania; opened January 25, 1919; status demolished, 2023. The month demolition finished still needs a source. | [Wikipedia](https://en.wikipedia.org/wiki/Hotel_Pennsylvania) |
| [Reformed Church of South Bushwick](https://skyinfoline.dcldev.com/buildings/nyc-18750236-abf9-5510-8095-648c92167f0a) | Marked standing. It burned on June 19, 2026, the steeple fell, and the city ordered it demolished. | Status destroyed by fire, June 19, 2026. Whether anything is left standing still needs checking. | [Wikipedia](https://en.wikipedia.org/wiki/South_Bushwick_Reformed_Church), [news](https://www.brownstoner.com/interiors-renovation/city-demolition-south-bushwick-church-855-bushwick-avenue/), [news](https://www.brooklynpaper.com/city-demolish-south-bushwick-reformed-church/) |
| [56-01 Grand Central Pkwy](https://skyinfoline.dcldev.com/buildings/nyc-5c7690ca-720c-4898-bf7e-d5f8be30e669) | Named "56-01 Grand Central Pkwy". City footprint BIN 4541449 is named "FMCP-NYS Pavilion-Observation Towers". | Rename to New York State Pavilion, Observation Towers; tallest tower 226 ft; architects Philip Johnson and Richard Foster. | [Wikipedia](https://en.wikipedia.org/wiki/New_York_State_Pavilion) |
| [Sidewalk Clock, 783 Fifth Avenue](https://skyinfoline.dcldev.com/buildings/nyc-37dd59f2-0d34-4937-932c-ea82a5cb3645) | The hotel tower is named after the sidewalk clock in front of it. | Rename to The Sherry-Netherland; architects Schultze & Weaver with Buchman & Kahn. | [Wikipedia](https://en.wikipedia.org/wiki/The_Sherry-Netherland) |
| [Carnegie Hall](https://skyinfoline.dcldev.com/buildings/nyc-d47388c4-fe15-43e9-b076-eac3382a9860) | Named "Carnegie Hall", so there are two records with that name. This one is the 1990 skyscraper next door. | Rename to Carnegie Hall Tower; 757 ft; 1990; architect César Pelli. | [Wikipedia](https://en.wikipedia.org/wiki/Carnegie_Hall_Tower) |
| [254 West 54th Street](https://skyinfoline.dcldev.com/buildings/nyc-3f474c0d-cf7a-40ab-8783-f53c2ffa5d16) | Named "254 West 54th Street". | Rename to Studio 54; opened November 8, 1927; architect Eugene De Rosa. The 205 ft height may belong to the office section. | [Wikipedia](https://en.wikipedia.org/wiki/Studio_54) |
| [768 Fifth Avenue and 2 Central Park South](https://skyinfoline.dcldev.com/buildings/nyc-5412b787-62f4-5f0c-98c2-a99473dc120d) | Named by its address. | Rename to Plaza Hotel. A second record, nyc-68efbcc6-96fd-55a5-a9fa-4de0073757fb, has the same address name and a different footprint: decide what it is first. | [Wikipedia](https://en.wikipedia.org/wiki/Plaza_Hotel) |
| [Metropolitan Life Insurance Company Tower](https://skyinfoline.dcldev.com/buildings/nyc-eaf14cd2-449a-5c17-9b96-f8f6acbcb903) | The record first flagged here (1932, 233 ft) is a hidden duplicate for another footprint. It was changed by mistake and has been restored. | The public record already had 1909. The reported height, 700 ft, was added beside the mapped roof height. | [Wikipedia](https://en.wikipedia.org/wiki/Metropolitan_Life_Insurance_Company_Tower) |
| [10 Hudson Yards](https://skyinfoline.dcldev.com/buildings/nyc-0d2cfb14-c20f-45fc-b8c1-ae75d7f6f202) | 149 ft is far too low. 2013 is not when it opened. | 878 ft; opened May 31, 2016. Wikidata says 896 ft: keep both. | [Wikipedia](https://en.wikipedia.org/wiki/10_Hudson_Yards) |
| [55 Hudson Yards](https://skyinfoline.dcldev.com/buildings/nyc-3879ba5a-359e-4359-b996-c8fe8afd2eb9) | 80 ft is far too low. Work only began in 2015. | Completed early 2019; 780 ft in the infobox, 710 ft in the article text. Needs a better height source. | [Wikipedia](https://en.wikipedia.org/wiki/55_Hudson_Yards) |
| [Sky](https://skyinfoline.dcldev.com/buildings/nyc-a5ee781c-3db9-40a7-a961-82a39fbf39b4) | 87 ft is far too low. | 676 ft; architects Goldstein, Hill & West. | [Wikipedia](https://en.wikipedia.org/wiki/Sky_%28skyscraper%29) |
| [Via 57 West](https://skyinfoline.dcldev.com/buildings/nyc-4f53bf97-9f4b-4d20-8ee0-3ebfd459f095) | 50 ft is far too low. | 467 ft. The catalog year, 2013, also needs checking. | [Wikipedia](https://en.wikipedia.org/wiki/Via_57_West) |
| [425 Park Avenue](https://skyinfoline.dcldev.com/buildings/nyc-a02705e5-cf27-490a-bde6-cf8e317f0e23) | 1957 and 389 ft describe the building it replaced. | Completed October 2022; 860 ft; architect Foster + Partners. | [Wikipedia](https://en.wikipedia.org/wiki/425_Park_Avenue) |
| [20 Times Square](https://skyinfoline.dcldev.com/buildings/nyc-cfe5d2a0-8c87-40f9-ac8e-fd52d97cacc3) | 1909 and 124 ft describe the building it replaced. | Opened February 2019; 42 stories. Height and architect need a source. | [Wikipedia](https://en.wikipedia.org/wiki/20_Times_Square) |
| [450 Lexington Avenue](https://skyinfoline.dcldev.com/buildings/nyc-e7a4034e-2c42-4910-8f4f-60064ffcd9c0) | 90 ft is the old post office at the base. | 173 m (about 568 ft); tower by Skidmore, Owings & Merrill over the Warren & Wetmore post office. | [Wikipedia](https://en.wikipedia.org/wiki/450_Lexington_Avenue) |
| [The Parachute Jump](https://skyinfoline.dcldev.com/buildings/nyc-92307d10-6798-4927-93bb-817543f879dc) | 2000 and 33 ft are wrong for the ride. They may describe a small building at its base. | Built for the 1939 World's Fair, moved here 1941; 250 ft. | [Wikipedia](https://en.wikipedia.org/wiki/Parachute_Jump) |
| [Trump Palace Condominiums](https://skyinfoline.dcldev.com/buildings/nyc-5850de22-a6d0-4ade-8e1d-d4d4ae001562) | 1950 is too early. | Completed 1991. | [Wikipedia](https://en.wikipedia.org/wiki/Trump_Palace_Condominiums) |
| [Jacob K. Javits Convention Center](https://skyinfoline.dcldev.com/buildings/nyc-4e8373ac-3229-4e5e-89d5-acca4a237509) | 1963 is too early. | Built 1979 to 1986; opened April 3, 1986; architect James Ingo Freed. | [Wikipedia](https://en.wikipedia.org/wiki/Javits_Center) |
| [Fulton Center](https://skyinfoline.dcldev.com/buildings/nyc-e4406ab1-6659-4fa9-8349-d76ba40ea704) | 1910 is too early for the transit center. It may be the older building next door that was kept. | Opened November 10, 2014. | [Wikipedia](https://en.wikipedia.org/wiki/Fulton_Center) |

Two more to look at, with no fix proposed:

- [Stonewall Inn](https://skyinfoline.dcldev.com/buildings/nyc-99b672da-490a-413b-9b6c-c5662bb00f9d) points to 113 Seventh Avenue South. The bar is at 51-53 Christopher Street, and the lot has five footprints.
- [1260 6 Avenue](https://skyinfoline.dcldev.com/buildings/nyc-64fb266e-e65d-5f8f-85d9-a7d02e819ff4) matches the International Building in Wikidata, but the match looks doubtful.

## Fun facts

None of these records has a fun fact now.

| Building | Fun fact | Source |
| --- | --- | --- |
| [Empire State Building](https://skyinfoline.dcldev.com/buildings/nyc-dec828ec-dc99-5f57-9dac-7e702766d997) | The top was planned as a docking mast for airships. High winds made that impossible. | [Wikipedia](https://en.wikipedia.org/wiki/Empire_State_Building) |
| [Chrysler Building](https://skyinfoline.dcldev.com/buildings/nyc-86fdfbd6-c018-5e60-8992-539ab94b9b20) | After its first section was in place, the rest of the spire was raised and riveted within 90 minutes. | [Wikipedia](https://en.wikipedia.org/wiki/Chrysler_Building) |
| [Flatiron Building](https://skyinfoline.dcldev.com/buildings/nyc-0fd47b65-8199-59d7-83cb-0e650efb7f07) | Locals doubted it would stay up and called it "Burnham's Folly", after its architect. | [Wikipedia](https://en.wikipedia.org/wiki/Flatiron_Building) |
| [Grand Central Terminal](https://skyinfoline.dcldev.com/buildings/nyc-c708a9a6-7741-55cd-83ce-df67ea09271e) | Whisper into one corner of the arched landing by the ramps, and someone in the opposite corner can hear you. | [Wikipedia](https://en.wikipedia.org/wiki/Grand_Central_Terminal) |
| [Solomon R. Guggenheim Museum](https://skyinfoline.dcldev.com/buildings/nyc-89a0fcbf-c37d-5697-a202-c9a60afd1ad6) | Before it opened, 21 artists signed a letter protesting having their work shown in the building. | [Wikipedia](https://en.wikipedia.org/wiki/Solomon_R._Guggenheim_Museum) |
| [Citicorp Center](https://skyinfoline.dcldev.com/buildings/nyc-8ac6c90c-3066-5eaf-97a0-7b0f62b6801f) | An engineering student's question in 1978 led the engineer to find a serious wind weakness, and the joints were welded after the tower was built. | [Wikipedia](https://en.wikipedia.org/wiki/Citigroup_Center) |
| [Seagram Building](https://skyinfoline.dcldev.com/buildings/nyc-d961b317-24b7-557b-84ec-7845ff7c2264) | It was the first office building in the world with extruded bronze on its facade. | [Wikipedia](https://en.wikipedia.org/wiki/Seagram_Building) |
| [Carnegie Hall](https://skyinfoline.dcldev.com/buildings/nyc-1fbe4143-b439-59d3-b080-e3432251ccac) | It was nearly torn down in the 1950s. A public campaign led by violinist Isaac Stern saved it. | [Wikipedia](https://en.wikipedia.org/wiki/Carnegie_Hall) |
| [New York City Hall](https://skyinfoline.dcldev.com/buildings/nyc-a99d588e-52e5-5aa1-b8a4-88255977f887) | To save money, the back was built in cheaper brownstone instead of marble. Both were replaced with limestone in the 1950s. | [Wikipedia](https://en.wikipedia.org/wiki/New_York_City_Hall) |
| [Saint Patrick's Cathedral](https://skyinfoline.dcldev.com/buildings/nyc-995e93a6-07e7-5291-95dc-b00ae3b30c45) | It opened without its spires because the money ran short. They were added in 1888. | [Wikipedia](https://en.wikipedia.org/wiki/St._Patrick's_Cathedral_%28New_York_City%29) |
| [33 Thomas Street](https://skyinfoline.dcldev.com/buildings/nyc-1d98816a-ed39-591c-b47f-5e2b81aa55cd) | This windowless telephone tower was designed to run on its own for up to two weeks after a nuclear blast. | [Wikipedia](https://en.wikipedia.org/wiki/33_Thomas_Street) |
| [One Times Square](https://skyinfoline.dcldev.com/buildings/nyc-d4712242-924a-4fa4-9ed9-7e7b72b97f24) | Its New Year's Eve party used fireworks at first. The falling ball replaced them in 1908. | [Wikipedia](https://en.wikipedia.org/wiki/One_Times_Square) |
| [Manhattan Company Building](https://skyinfoline.dcldev.com/buildings/nyc-1be1149f-79eb-50cf-8bed-ad59bcbbbe52) | It was the world's tallest building for one month, until the Chrysler Building beat it. | [Wikipedia](https://en.wikipedia.org/wiki/40_Wall_Street) |
| [Metropolitan Life Insurance Company Tower](https://skyinfoline.dcldev.com/buildings/nyc-eaf14cd2-449a-5c17-9b96-f8f6acbcb903) | It copies the bell tower of St Mark's in Venice but is older than the one there now, which was rebuilt in 1912. | [Wikipedia](https://en.wikipedia.org/wiki/Metropolitan_Life_Insurance_Company_Tower) |
| [Equitable Building](https://skyinfoline.dcldev.com/buildings/nyc-6208a9cf-6072-5c0f-8d93-41789cdf60fc) | It cast a 7-acre shadow. The outcry helped bring in the city's first zoning law, in 1916. | [Wikipedia](https://en.wikipedia.org/wiki/Equitable_Building_%28Manhattan%29) |
| [Park Row Building](https://skyinfoline.dcldev.com/buildings/nyc-aa27ce68-778c-58ff-94ce-1fdae61b9758) | It was the city's tallest building until the Singer Building passed it in 1908. | [Wikipedia](https://en.wikipedia.org/wiki/Park_Row_Building) |
| [30 Rockefeller Plaza](https://skyinfoline.dcldev.com/buildings/nyc-26c49436-5ff7-589b-99eb-c2c138f8c1f6) | Diego Rivera's lobby mural was covered up over its communist imagery and destroyed in 1934. | [Wikipedia](https://en.wikipedia.org/wiki/30_Rockefeller_Plaza) |
| [Ed Sullivan Theater](https://skyinfoline.dcldev.com/buildings/nyc-28bdecdf-560d-4509-ab0c-84d8c8eb81c8) | Its auditorium was designed to look like a cathedral, unlike other Broadway theaters. | [Wikipedia](https://en.wikipedia.org/wiki/Ed_Sullivan_Theater) |
| [254 West 54th Street (Studio 54)](https://skyinfoline.dcldev.com/buildings/nyc-3f474c0d-cf7a-40ab-8783-f53c2ffa5d16) | The famous disco opened in what had been a 1927 opera house and then a CBS studio. | [Wikipedia](https://en.wikipedia.org/wiki/Studio_54) |
| [Trinity Church](https://skyinfoline.dcldev.com/buildings/nyc-6f1065da-a4de-52da-968b-2c91505aa4a1) | This church was the tallest building in the United States until 1869, and the tallest in New York until 1890. | [Wikipedia](https://en.wikipedia.org/wiki/Trinity_Church_%28Manhattan%29) |
| [Cathedral Church of St. John the Divine](https://skyinfoline.dcldev.com/buildings/nyc-c25c78df-3580-5306-9b30-7aa0ef7b1e6d) | Construction began in 1892, and only two-thirds of the planned cathedral has been built. | [Wikipedia](https://en.wikipedia.org/wiki/Cathedral_of_St._John_the_Divine) |
| [Hearst Tower](https://skyinfoline.dcldev.com/buildings/nyc-698c572c-58c4-5aa6-a083-7d6e47a839fb) | The stone base was finished in 1928 to carry a future tower. The glass tower came nearly 80 years later. | [Wikipedia](https://en.wikipedia.org/wiki/Hearst_Tower_%28Manhattan%29) |
| [Ansonia Hotel](https://skyinfoline.dcldev.com/buildings/nyc-c306dc5e-a44a-5ea2-a9d6-75988400517c) | The owner kept a small farm on the roof, with a cattle elevator to reach it. | [Wikipedia](https://en.wikipedia.org/wiki/The_Ansonia) |
| [The Parachute Jump](https://skyinfoline.dcldev.com/buildings/nyc-92307d10-6798-4927-93bb-817543f879dc) | It was a ride at the 1939 World's Fair in Queens before it was moved to Coney Island in 1941. | [Wikipedia](https://en.wikipedia.org/wiki/Parachute_Jump) |
| [American Radiator Building](https://skyinfoline.dcldev.com/buildings/nyc-f9b87a04-f770-59c1-990a-3a92c56095d7) | The heating company's colors tell a story: black brick for coal and gold trim for fire. | [Wikipedia](https://en.wikipedia.org/wiki/American_Radiator_Building) |
| [Bank of America Tower, One Bryant Park](https://skyinfoline.dcldev.com/buildings/nyc-fb69b228-63b4-5138-af9f-b86887d30450) | A plant in the basement makes ice at night, when power is cheaper. | [Wikipedia](https://en.wikipedia.org/wiki/Bank_of_America_Tower_%28Manhattan%29) |
| [Apollo Theater](https://skyinfoline.dcldev.com/buildings/nyc-fe8774de-2192-514f-91d2-63fa3c94b294) | It began as a burlesque house that admitted only white patrons. | [Wikipedia](https://en.wikipedia.org/wiki/Apollo_Theater) |
| [Waldorf-Astoria Hotel](https://skyinfoline.dcldev.com/buildings/nyc-1cd67894-96ad-5a2f-8fd8-cf6658c15ef0) | It was the world's tallest hotel until 1957, when one in Moscow passed it. | [Wikipedia](https://en.wikipedia.org/wiki/Waldorf_Astoria_New_York) |
| [One Liberty Plaza](https://skyinfoline.dcldev.com/buildings/nyc-b4a2f07f-b6d7-5994-bdb4-2860e6129db1) | The Singer Building, once the world's tallest, was torn down to make room for it. | [Wikipedia](https://en.wikipedia.org/wiki/One_Liberty_Plaza) |
| [Hotel Chelsea](https://skyinfoline.dcldev.com/buildings/nyc-9f4319c6-dad0-5772-9882-48ab3dff064a) | It opened as a housing cooperative, and was the city's tallest apartment building when finished. | [Wikipedia](https://en.wikipedia.org/wiki/Hotel_Chelsea) |
| [Williamsburgh Savings Bank Tower, Hanson Place](https://skyinfoline.dcldev.com/buildings/nyc-016760f6-b26c-54bc-be50-6d45df9a1c50) | By the late 20th century, dentists' offices filled much of this bank tower. | [Wikipedia](https://en.wikipedia.org/wiki/Williamsburgh_Savings_Bank_Tower) |
| [Barclay-Vesey Building](https://skyinfoline.dcldev.com/buildings/nyc-794d3b60-7f55-52f8-b8ac-6a6f5678eb5a) | Some critics call this telephone building the first Art Deco skyscraper. | [Wikipedia](https://en.wikipedia.org/wiki/Barclay–Vesey_Building) |
| [Carnegie Hall (the tower next door)](https://skyinfoline.dcldev.com/buildings/nyc-d47388c4-fe15-43e9-b076-eac3382a9860) | It is only 50 feet wide on 57th Street, squeezed between its neighbors. | [Wikipedia](https://en.wikipedia.org/wiki/Carnegie_Hall_Tower) |
| [450 Lexington Avenue](https://skyinfoline.dcldev.com/buildings/nyc-e7a4034e-2c42-4910-8f4f-60064ffcd9c0) | The tower rises out of the old Grand Central Post Office, finished in 1909. | [Wikipedia](https://en.wikipedia.org/wiki/450_Lexington_Avenue) |

## Missing architects

612 records have no architect although their Wikidata entry names one. The 400 best-known were compared with the building's Wikipedia infobox. 32 had no usable name and were dropped; the other 368 are in the CSV.

| `review_status` | Rows | Meaning |
| --- | ---: | --- |
| `ready` | 202 | Wikidata and Wikipedia name the same architect |
| `check_extra_names_or_phases` | 91 | They agree, but Wikipedia adds other firms, dates or building phases |
| `sources_differ` | 38 | They name different or only partly matching architects |
| `one_source_only` | 34 | The Wikipedia infobox names no architect |
| `hold` | 3 | The record describes another building, or a whole campus |

- Wikidata sometimes copies Wikipedia, so agreement between them is not two independent sources.
- `one_source_only` rows can be wrong. The American Museum of Natural History row includes Rafael Guastavino, who was a tile contractor.
- The remaining 212 records have not been compared yet.

## How this was checked

- Every quote was matched word for word against the saved article text. Four heights come from article infoboxes and are marked in the JSON.
- Most facts rest on Wikipedia alone. Landmark reports or newspapers would be stronger sources.
- Fun facts are rewritten in our own words, not copied.
