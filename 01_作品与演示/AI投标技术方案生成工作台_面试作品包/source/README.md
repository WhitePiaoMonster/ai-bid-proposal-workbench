# 源文件说明

本目录保留可编辑源文件，方便修改后重新生成 Word / PDF。

> 接手开发请先读工作区 `04_交接与开发/HANDOVER.md`。本文件只说明如何构建。

## 目录

```text
source/
├── markdown/      8 份 Markdown 原文：01–06 生成 Word/PDF，07–08 是 HTML/PDF 增补的源稿
├── workflow/      Coze 工作流 YAML 与 MANIFEST（现状快照）
├── scripts/
│   ├── md2docx.js        Markdown → DOCX 渲染器
│   ├── build-docs.js     一键重建 01–06 的 docx/pdf（跳过 07/08）
│   ├── html-to-pdf.js    用 Chromium 把 07/08 的 HTML 打印为 A4 PDF
│   ├── verify-links.js   检查 index.html / demo.html 相对链接与关键文件
│   ├── verify-release.js 统一复验：链接、CLI 测试、UI smoke
│   ├── demo-smoke.js     demo.html 的 Playwright 端到端 smoke（42 项）
│   └── xdamage_stub.c    Linux 沙箱 Playwright 的 libXdamage 绕过
├── assets/        工作流截图（文档 04 引用）
├── package.json   docx 依赖与 npm scripts
└── README.md      本文件
```

## 一键重建文档

依赖：Node.js 18+、`docx` npm 包、LibreOffice（`soffice`，用于 PDF）。

```bash
cd source
npm install
npm run build
```

产物会写到 `source/out/`，并自动复制到 `../docs/`。如果 `soffice` 不在 PATH，PDF 会跳过，docx 仍会生成。

单篇重建：

```bash
node scripts/md2docx.js markdown/01-requirements.md out/01-requirements.docx
soffice --headless --convert-to pdf --outdir out out/01-requirements.docx
```

## 07/08 增补文档（HTML 为排版源）

`07-delivery-update` 与 `08-user-research-plan` 不生成 Word 版：以 `../docs/*.html` 为排版源，`markdown/07–08` 是同内容源稿，改一处要同步另一处。改完 HTML 后，用 Chromium 打印为 A4 PDF（需要 Playwright）：

```bash
cd source
npm install playwright
npx playwright install chromium
npm run pdf:updates                                       # 处理 docs 下的 07、08 两份
npm run pdf:updates -- ../docs/07-delivery-update.html   # 只处理一份
```

## 检查链接

```bash
cd source
npm run verify
```

会检查 `index.html` / `demo.html` 的相对 `href/src`，并确认 6 份 docx、07/08 的 HTML/PDF、portfolio.pdf、prompts/README.md、skill 与适配层文件等关键文件存在。

## 重新生成作品集 PDF（可选）

需要 Playwright + Chromium。`portfolio.pdf` 是 A4 打印版，网页版才是主入口。

```bash
npm install playwright
npx playwright install chromium
node - <<'EOF'
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  await p.goto('file://' + path.resolve('../index.html'));
  await p.evaluate(() => document.querySelectorAll('.reveal').forEach(e => e.classList.add('in')));
  await p.waitForTimeout(600);
  await p.pdf({ path: '../portfolio.pdf', format: 'A4', printBackground: true, margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' } });
  await b.close();
})();
EOF
```

如果 Linux 沙箱报 `libXdamage.so.1: cannot open shared object file`：

```bash
gcc -shared -fPIC -o libXdamage.so.1 scripts/xdamage_stub.c -lX11
LD_LIBRARY_PATH=$PWD node -e "…上面的 Playwright 脚本…"
```

## 修改建议

- 文档数据有来源标注；替换数据时同步更新“数据口径提示”。
- 目标值（4–8 小时、95%、98%、≤¥20）是立项假设，不要改成“实际业绩”。
- 修改提示词时，同时更新 `docs/05-prompt-engineering` 与 `prompts/` 中的原文。
- 工作流 YAML 是 `draft-7931` 的快照；线上更新后请重新导出替换。
- 改完 `index.html` 后，如果文档页数变了，同步更新首页文档区的页数与 README。
