#!/usr/bin/env node
/**
 * 把 docs 下的 HTML 增补文档（07/08）用 Chromium 打印为 A4 PDF。
 * 依赖：npm install playwright && npx playwright install chromium
 * 用法：node scripts/html-to-pdf.js [HTML 路径 ...]
 *       不带参数时处理 docs/07-delivery-update.html 与 docs/08-user-research-plan.html。
 * 不联网，只读本地 HTML，只写同目录同名 .pdf。
 */
'use strict';

const path = require('path');
const { pathToFileURL } = require('url');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (err) {
  console.error('无法加载 playwright。请先在 source 目录执行：npm install playwright && npx playwright install chromium');
  process.exit(2);
}

const pkgRoot = path.resolve(__dirname, '..', '..');
const docsDir = path.join(pkgRoot, 'docs');
const DEFAULT_FILES = ['07-delivery-update.html', '08-user-research-plan.html'];

async function main() {
  const args = process.argv.slice(2);
  const htmlFiles = args.length
    ? args.map((p) => path.resolve(process.cwd(), p))
    : DEFAULT_FILES.map((name) => path.join(docsDir, name));

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 1400 } });
    for (const htmlPath of htmlFiles) {
      const pdfPath = htmlPath.replace(/\.html?$/i, '.pdf');
      await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
      await page.emulateMedia({ media: 'print' });
      await page.pdf({
        path: pdfPath,
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        margin: { top: '0', bottom: '0', left: '0', right: '0' },
      });
      console.log('PDF:', path.relative(pkgRoot, pdfPath));
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
