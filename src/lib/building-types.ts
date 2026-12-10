// Groups the catalog's many source building types into a short filter list.
// Building pages keep showing the source's own wording.
const groups: [string, RegExp][] = [
  ["Religious", /church|synagogue|chapel|rectory|parsonage|priory|seminary|meeting house|cardinal|sisters|clergy|chancery/i],
  ["Civic and public safety", /fire|police|court|city hall|village hall|custom house|post office|armory|barracks|guard house/i],
  ["Transportation and utilities", /railroad|subway|airport|pier\b|control house|pumping|power house|sewage|filter house|water tower|utility|asphalt/i],
  ["Education and libraries", /school|college|library|dormitory|laboratory/i],
  ["Health and welfare", /hospital|clinic|nursing|asylum|orphanage|charitable|animal shelter/i],
  ["Banks and exchanges", /\bbank\b|stock exchange/i],
  ["Clubs and meeting halls", /club building|private club|clubhouse|and club|social hall|meeting hall/i],
  ["Culture and recreation", /theat|museum|zoo|bathhouse|public bath|pool|botanical|concert|nightclub|cultural|restaurant|boathouse|park structure|greenhouse/i],
  ["Hotels and lodging", /hotel|lodging|boarding/i],
  ["Houses", /row ?house|free-standing|town house|mansion|villa|semi-|wood frame|double house|staff residence|officer|studio|residential structure/i],
  ["Stables and garages", /stable|garage|carriage/i],
  ["Apartments and tenements", /apartment|tenement|flats|housing/i],
  ["Industrial and warehouses", /factory|warehouse$|warehouse and freight|^mill$|brewery|packing|printing|bakery/i],
  ["Offices, stores and lofts", /office|commerci|commerical|store|retail|loft|countinghouse/i],
];

const other = "Other";

export function typeGroup(type: string | null | undefined) {
  if (!type) return null;
  return groups.find(([, pattern]) => pattern.test(type))?.[0] ?? other;
}

export const typeGroups = [...groups.map(([name]) => name).sort((a, b) => a.localeCompare(b)), other];
