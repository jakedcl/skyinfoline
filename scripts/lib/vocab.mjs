// Rules for turning the text recorded on a building into normalized terms. Pure functions, no database.
// What the rules do NOT decide is left alone: anything they cannot read with certainty keeps its own entry
// and shows up in the review list, instead of being guessed.

// A comparison key: lower case, no accents, "&" read as "and", punctuation and spacing ignored.
export const keyOf = (text) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();

const clean = (text) => text.replace(/\s+/g, " ").trim().replace(/^[,;&\s]+|[,;&\s]+$/g, "");

const roleWords = new Map([
  ["builder", "builder"], ["builders", "builder"], ["architect", "architect"], ["architects", "architect"], ["arch", "architect"],
  ["chief architect", "architect"], ["landscape", "landscape architect"], ["landscape architect", "landscape architect"],
  ["contractor", "contractor"], ["engineer", "engineer"], ["civil engineer", "engineer"], ["chief engineer", "engineer"],
  ["sculptor", "sculptor"], ["developer", "developer"], ["bldr", "builder"], ["assoc. architect", "associate architect"],
  ["associate", "associate architect"], ["consulting", "consulting architect"], ["mason", "mason"], ["carpenter", "carpenter"],
]);
const qualifierWords = new Set(["attributed", "possibly", "probably", "reportedly", "perhaps"]);

// "A; B (builder)" -> credits. Rules, in order: ";" separates credits; a trailing "(word)" is a role or a
// qualifier; "[Name]" is a person inside a firm; "X (or) Y" and "X or Y" are alternatives; a comma list is
// split only when it ends in a plural role like "(builders)". "&" is never split: it is usually one firm.
export function parseDesigners(raw) {
  const credits = [];
  const alternatives = /\s\(or\)\s|\sor\s/.test(raw);
  // A credit ends at ";", or at a closing parenthesis followed by a new name, or at ", with ".
  const pieces = raw.split(";").flatMap((p) => p.split(/(?<=\([a-z0-9 .,\-–]+\))\s*,?\s+(?=[A-Z])|,?\s+with\s+/));
  for (const part of pieces.flatMap((p) => (alternatives ? p.split(/\s\(or\)\s|\sor\s/) : [p]))) {
    let text = part;
    let role = null;
    let member = null;
    let qualifier = alternatives ? "alternative" : null;
    for (;;) {
      const m = /\(([^()]*)\)\s*$/.exec(text);
      if (!m) break;
      const word = m[1].trim().toLowerCase();
      const inner = m[1].trim();
      if (/^[\d\s\-–,]+$/.test(inner)) { /* years served: not part of the name */ }
      else if (!roleWords.has(word) && !qualifierWords.has(word) && /^(?:[A-Z][\w.'’-]*\s+){1,4}[A-Z][\w.'’-]*$/.test(inner) && !/\d/.test(inner) && !member) member = inner;
      else if (word === "builder, attributed") { role = "builder"; qualifier = "attributed"; }
      else if (qualifierWords.has(word)) qualifier = word;
      else if (roleWords.has(word)) role = roleWords.get(word);
      else break; // unknown parenthetical: leave it in the name for the review list
      text = text.slice(0, m.index);
    }
    const b = /\[([^\]]+)\]\s*$/.exec(text);
    if (b) { member = clean(b[1]); text = text.slice(0, b.index); }
    const names = /s\)?$/i.test(part.match(/\(([^()]*)\)\s*$/)?.[1] ?? "") && text.includes(",") ? text.split(",") : [text];
    for (const name of names) {
      const n = clean(name);
      if (n) credits.push({ name: n, role, qualifier, member });
    }
  }
  return credits;
}

// Styles: "Italianate (late)", "Romanesque Revival with alterations", "Greek Revival / Italianate".
export function parseStyles(raw) {
  const results = [];
  const parts = raw.split(/\s+\/\s+/);
  const transitional = parts.length > 1 || /^transitional\b/i.test(raw);
  for (const part of parts) {
    let text = part.replace(/^transitional\s+/i, "");
    let qualifier = transitional ? "transitional" : null;
    const paren = /\((early|late|original|altered|later)\)\s*$/i.exec(text);
    if (paren) { qualifier = paren[1].toLowerCase(); text = text.slice(0, paren.index); }
    const alt = /[,\s]+(with alterations|alterations)\s*$/i.exec(text);
    if (alt) { qualifier = "altered"; text = text.slice(0, alt.index); }
    const n = clean(text);
    if (n) results.push({ name: n, qualifier });
  }
  return results;
}

// Plain terms (building type, use): the value is the name.
export const parsePlain = (raw) => (clean(raw) ? [{ name: clean(raw), qualifier: null }] : []);

// Edit distance, for spotting near-duplicates (typos) that must be reviewed by a person, never merged by a rule.
export function distance(a, b) {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
      last = tmp;
    }
  }
  return prev[b.length];
}
