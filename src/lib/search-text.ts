// Normalizes names, addresses and queries so that common spellings meet.
const numberWords = new Map<string, string>([
  ["one", "1"], ["two", "2"], ["three", "3"], ["four", "4"], ["five", "5"], ["six", "6"],
  ["seven", "7"], ["eight", "8"], ["nine", "9"], ["ten", "10"], ["eleven", "11"], ["twelve", "12"],
  ["first", "1"], ["second", "2"], ["third", "3"], ["fourth", "4"], ["fifth", "5"], ["sixth", "6"],
  ["seventh", "7"], ["eighth", "8"], ["ninth", "9"], ["tenth", "10"], ["eleventh", "11"], ["twelfth", "12"],
]);

const shortForms = new Map<string, string>([
  ["saint", "st"], ["bldg", "building"], ["wtc", "world trade center"], ["mt", "mount"],
]);

const addressWords = new Map<string, string>([
  ["st", "street"], ["ave", "avenue"], ["av", "avenue"], ["rd", "road"], ["pl", "place"],
  ["blvd", "boulevard"], ["ct", "court"], ["hwy", "highway"], ["sq", "square"],
  ["ter", "terrace"], ["e", "east"], ["w", "west"], ["n", "north"], ["s", "south"],
]);

export function normalize(value: string) {
  return value.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replaceAll("&", " and ").replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim()
    .split(" ")
    .map((word) => shortForms.get(word) ?? numberWords.get(word) ?? word.replace(/^(\d+)(?:st|nd|rd|th)$/, "$1"))
    .join(" ");
}

export function normalizeAddress(value: string) {
  return normalize(value).split(" ").map((word) => addressWords.get(word) ?? word).join(" ");
}

export function tokenizeNormalized(value: string) {
  return normalize(value).split(" ").filter(Boolean);
}

/** Word-start matching for the atlas palette: each query token must prefix a word token in the haystack. */
export function wordStartMatch(query: string, haystack: string) {
  const queryTokens = tokenizeNormalized(query);
  if (!queryTokens.length) return true;
  const hayTokens = tokenizeNormalized(haystack);
  if (!hayTokens.length) return false;
  return queryTokens.every((token) => hayTokens.some((word) => word.startsWith(token)));
}

// Edit distance counting a swap of neighboring letters as one step, stopping past the limit.
function within(a: string, b: string, limit: number) {
  if (Math.abs(a.length - b.length) > limit) return false;
  let before: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      let cost = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, before[j - 2] + 1);
      current.push(cost);
    }
    if (Math.min(...current) > limit) return false;
    before = previous;
    previous = current;
  }
  return previous[b.length] <= limit;
}

// True when every query word appears among the words, allowing small typos in longer words.
export function fuzzyMatch(query: string, words: string[]) {
  return query.split(" ").every((token) => {
    if (token.length < 5 || /\d/.test(token)) return words.includes(token);
    const limit = token.length < 9 ? 1 : 2;
    return words.some((word) => within(token, word, limit));
  });
}

// Browse and the map search normalized name/address text by substring words;
// legacy Explore can also opt into palette-style word starts on names only.
export function matchSearchText(mode: "substring-words" | "word-start", query: string, haystack: string) {
  if (mode === "word-start") return wordStartMatch(query, haystack);
  // Substring callers already normalize the query and haystack (including address variants).
  return query.split(" ").every((word) => haystack.includes(word));
}
