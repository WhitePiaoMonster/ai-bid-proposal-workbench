#!/usr/bin/env node
/**
 * Check every relative href/src in index.html exists.
 * Usage: node scripts/verify-links.js [package-root]
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(process.argv[2] || path.resolve(__dirname, "..", ".."));
const pages = ["index.html", "demo.html"];
let broken = 0;

for (const page of pages) {
  const file = path.join(root, page);
  if (!fs.existsSync(file)) {
    console.error("Missing page:", page);
    broken++;
    continue;
  }
  const html = fs.readFileSync(file, "utf8");
  const links = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  const unique = [...new Set(links)];
  console.log("\n==", page, "(" + unique.length + " links)");
  for (const link of unique) {
    if (/^(#|https?:|mailto:|javascript:|data:)/.test(link)) continue;
    const clean = decodeURIComponent(link.split("?")[0].split("#")[0]);
    const target = path.join(root, clean);
    if (!fs.existsSync(target)) {
      console.error("  BROKEN:", link);
      broken++;
    }
  }
}

// Sanity checks for the deliverable structure
const expected = [
  "index.html",
  "demo.html",
  "portfolio.pdf",
  "docs/01-requirements.docx",
  "docs/01-requirements.pdf",
  "docs/02-solution-design.docx",
  "docs/03-prd.docx",
  "docs/04-workflow-diagnosis.docx",
  "docs/05-prompt-engineering.docx",
  "docs/06-interview-story.docx",
  "docs/07-delivery-update.html",
  "docs/07-delivery-update.pdf",
  "docs/08-user-research-plan.html",
  "docs/08-user-research-plan.pdf",
  "prompts/README.md",
  "skills/bid-proposal-local/SKILL.md",
  "skills/bid-proposal-local/scripts/llm-run.mjs",
  "source/markdown/01-requirements.md",
  "source/markdown/07-delivery-update.md",
  "source/markdown/08-user-research-plan.md",
];
for (const rel of expected) {
  if (!fs.existsSync(path.join(root, rel))) {
    console.error("MISSING:", rel);
    broken++;
  }
}

if (broken) {
  console.error("\n" + broken + " problem(s) found.");
  process.exit(1);
}
console.log("\nAll links and required files OK.");
