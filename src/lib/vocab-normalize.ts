// Shared normalization rules (mirrors scripts/lib/vocab.mjs) for build-time atlas grouping.

export const keyOf = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ").trim();

const clean = (text: string) => text.replace(/\s+/g, " ").trim().replace(/^[,;&\s]+|[,;&\s]+$/g, "");

const roleWords = new Map([
  ["builder", "builder"], ["builders", "builder"], ["architect", "architect"], ["architects", "architect"], ["arch", "architect"],
  ["chief architect", "architect"], ["landscape", "landscape architect"], ["landscape architect", "landscape architect"],
  ["contractor", "contractor"], ["engineer", "engineer"], ["civil engineer", "engineer"], ["chief engineer", "engineer"],
  ["sculptor", "sculptor"], ["developer", "developer"], ["bldr", "builder"], ["assoc. architect", "associate architect"],
  ["associate", "associate architect"], ["consulting", "consulting architect"], ["mason", "mason"], ["carpenter", "carpenter"],
]);
const qualifierWords = new Set(["attributed", "possibly", "probably", "reportedly", "perhaps"]);

export type DesignerCredit = { name: string; role: string | null; qualifier: string | null; member: string | null };

export function parseDesigners(raw: string): DesignerCredit[] {
  const credits: DesignerCredit[] = [];
  const alternatives = /\s\(or\)\s|\sor\s/.test(raw);
  const pieces = raw.split(";").flatMap((p) => p.split(/(?<=\([a-z0-9 .,\-–]+\))\s*,?\s+(?=[A-Z])|,?\s+with\s+/));
  for (const part of pieces.flatMap((p) => (alternatives ? p.split(/\s\(or\)\s|\sor\s/) : [p]))) {
    let text = part;
    let role: string | null = null;
    let member: string | null = null;
    let qualifier: string | null = alternatives ? "alternative" : null;
    for (;;) {
      const m = /\(([^()]*)\)\s*$/.exec(text);
      if (!m) break;
      const word = m[1].trim().toLowerCase();
      const inner = m[1].trim();
      if (/^[\d\s\-–,]+$/.test(inner)) { /* years */ }
      else if (!roleWords.has(word) && !qualifierWords.has(word) && /^(?:[A-Z][\w.'’-]*\s+){1,4}[A-Z][\w.'’-]*$/.test(inner) && !/\d/.test(inner) && !member) member = inner;
      else if (word === "builder, attributed") { role = "builder"; qualifier = "attributed"; }
      else if (qualifierWords.has(word)) qualifier = word;
      else if (roleWords.has(word)) role = roleWords.get(word) ?? null;
      else break;
      text = text.slice(0, m.index);
    }
    const b = /\[([^\]]+)\]\s*$/.exec(text);
    if (b) { member = clean(b[1]); text = text.slice(0, b.index); }
    const trailing = part.match(/\(([^()]*)\)\s*$/)?.[1] ?? "";
    const names = /s\)?$/i.test(trailing) && text.includes(",") ? text.split(",") : [text];
    for (const name of names) {
      const n = clean(name);
      if (n) credits.push({ name: n, role, qualifier, member });
    }
  }
  return credits;
}

export type StyleCredit = { name: string; qualifier: string | null };

export function parseStyles(raw: string): StyleCredit[] {
  const results: StyleCredit[] = [];
  const parts = raw.split(/\s+\/\s+/);
  const transitional = parts.length > 1 || /^transitional\b/i.test(raw);
  for (const part of parts) {
    let text = part.replace(/^transitional\s+/i, "");
    let qualifier: string | null = transitional ? "transitional" : null;
    const paren = /\((early|late|original|altered|later)\)\s*$/i.exec(text);
    if (paren) { qualifier = paren[1].toLowerCase(); text = text.slice(0, paren.index); }
    const alt = /[,\s]+(with alterations|alterations)\s*$/i.exec(text);
    if (alt) { qualifier = "altered"; text = text.slice(0, alt.index); }
    const n = clean(text);
    if (n) results.push({ name: n, qualifier });
  }
  return results;
}