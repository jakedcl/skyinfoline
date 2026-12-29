#!/usr/bin/env node
// Keeps the docs in step with the code. No dependencies, no network.
//   1. Every source file and script must be named, by full path, in docs/ARCHITECTURE.md.
//   2. Every repo file or folder that a current doc names or links to must exist.
// docs/archive and docs/proposals are records of a moment, so they are not checked.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFileSync(join(root, file), "utf8");
const list = (dir, recursive) => readdirSync(join(root, dir), { recursive, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"));
const problems = [];

// Next.js files whose name already says what they do, and tests.
const selfExplanatory = /\/(layout|error|loading|not-found|sitemap|robots)\.tsx?$|\.check\.ts$/;
const code = [
  ...list("src", true).filter((file) => /\.(tsx?|json)$/.test(file) && !selfExplanatory.test(file)),
  ...list("scripts", false),
];
// Match whole paths, so "atlas.ts" is not satisfied by a longer name.
const named = new Set(read("docs/ARCHITECTURE.md").match(/(?:src|scripts)\/[\w./[\]-]+/g));
for (const file of code) {
  if (!named.has(file)) problems.push(`docs/ARCHITECTURE.md does not mention ${file}. Add a line saying what it is for.`);
}

const docs = ["AGENTS.md", "README.md", ...list("docs", false).filter((file) => file.endsWith(".md"))];
for (const doc of docs) {
  const text = read(doc);
  const missing = new Set();
  for (const [, path] of text.matchAll(/`((?:src|scripts|docs|db|catalog|public)\/[\w./[\]-]+)`/g)) {
    if (!existsSync(join(root, path))) missing.add(path);
  }
  for (const [, link] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    const path = link.split("#")[0];
    if (!path || /^[a-z]+:/i.test(path)) continue;
    if (!existsSync(resolve(root, dirname(doc), path))) missing.add(link);
  }
  for (const path of missing) problems.push(`${doc} points to ${path}, which does not exist.`);
}

if (problems.length) {
  console.error(`Docs are out of step with the code:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
  process.exit(1);
}
console.log(`Docs check passed: ${code.length} files covered, ${docs.length} docs checked.`);
