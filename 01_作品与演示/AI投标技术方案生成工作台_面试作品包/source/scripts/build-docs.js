#!/usr/bin/env node
/**
 * Rebuild all docx/pdf from source/markdown.
 * Requires: Node.js, `docx` npm package, LibreOffice `soffice` (optional for PDF).
 */
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const sourceRoot = path.resolve(__dirname, "..");
const mdDir = path.join(sourceRoot, "markdown");
const outDir = path.join(sourceRoot, "out");
const docsDir = path.resolve(sourceRoot, "..", "docs");

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(docsDir, { recursive: true });

const files = fs.readdirSync(mdDir).filter((f) => f.endsWith(".md")).sort();
if (!files.length) {
  console.error("No markdown files found in", mdDir);
  process.exit(1);
}

let failed = 0;
for (const file of files) {
  const base = file.replace(/\.md$/, "");
  const input = path.join(mdDir, file);
  const docx = path.join(outDir, base + ".docx");
  console.log("\n==>", file);
  try {
    execFileSync(process.execPath, [path.join(__dirname, "md2docx.js"), input, docx], { stdio: "inherit" });
  } catch (err) {
    console.error("docx failed:", file, err.message);
    failed++;
    continue;
  }
  try {
    execFileSync("soffice", ["--headless", "--convert-to", "pdf", "--outdir", outDir, docx], { stdio: "inherit" });
  } catch (err) {
    console.warn("soffice not available, skip PDF:", file);
  }
}

for (const file of fs.readdirSync(outDir)) {
  if (/\.(docx|pdf)$/i.test(file)) {
    fs.copyFileSync(path.join(outDir, file), path.join(docsDir, file));
  }
}

console.log("\nDone. Outputs:", docsDir);
if (failed) process.exit(1);
