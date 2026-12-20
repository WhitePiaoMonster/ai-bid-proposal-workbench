# AGENTS.md

This project is an AI Product Manager interview portfolio for the **AI 投标技术方案生成工作台** (AI bid technical proposal workbench).

## Read first

1. `04_交接与开发/HANDOVER.md` — full handover: project map, build pipeline, known issues, next tasks.
2. `01_作品与演示/AI投标技术方案生成工作台_面试作品包/README.md` — what the package contains and how to open it.
3. `01_作品与演示/AI投标技术方案生成工作台_面试作品包/docs/06-interview-story.docx` — 30s / 2min / 10min interview narrative.
4. `../_归档/AI投标技术方案生成工作台/历史归档_2026-12-02/sdlc/README.md` — development workflow, intent, spec, plan, and verification evidence for the next iteration.

## Source of truth

- Documents: `01_作品与演示/AI投标技术方案生成工作台_面试作品包/source/markdown/*.md` (not the `.docx`).
- Portfolio: `01_作品与演示/AI投标技术方案生成工作台_面试作品包/index.html`.
- Interactive demo: `01_作品与演示/AI投标技术方案生成工作台_面试作品包/demo.html`.
- Raw prompts: `01_作品与演示/AI投标技术方案生成工作台_面试作品包/prompts/*.md`.
- Current Coze workflow snapshot: `01_作品与演示/AI投标技术方案生成工作台_面试作品包/source/workflow/biaoshu_write_11-draft.yaml`.

## Non-negotiable rules

- Do not present target values (4–8h, 95%, 98%, ≤¥20) as actual results. They are hypotheses and are labelled as such.
- Do not remove “演示模式 / 模拟数据” labels from the demo. It is mock-only and has no real Coze/Feishu connection.
- Do not put PAT / API keys in the page, code, logs, or error messages.
- The optional `scripts/llm-run.mjs` adapter may call an OpenAI-compatible endpoint. `bid-tool.mjs` stays offline; adapter output is a candidate only and must never auto-run `confirm-extraction` or `confirm-outline`.
- Do not fabricate company qualifications, cases, personnel, certificates, or contract amounts in generated bid content.
- Keep the product principles: 评分驱动 (scoring-driven), 证据优先 (evidence-first), 人在环路 (human-in-the-loop).

## Build / verify

运行入口和命令速查见根目录 `02_运行工具/README.md`。作品包保持自包含：不要将 `skills/`、`source/scripts/`、`demo.html` 移出包外，否则会破坏与 V1.1.2 ZIP 的一致性；改动在重新打包前不进入 ZIP（发布包说明见 `03_发布包/README.md`）。历史归档与旧版本位置见 `../_归档/AI投标技术方案生成工作台/历史归档_2026-12-02/`。

```bash
cd "01_作品与演示/AI投标技术方案生成工作台_面试作品包/source"
npm install
npm run build      # rebuild 01–06 docx/pdf into ../docs (07/08 are HTML/PDF only)
npm run verify     # check relative links + required files
```

Demo smoke test: open `demo.html`, create a project with the sample file, start generation, confirm the success page; switch to “模拟失败” and confirm the failure page.

## Current priority

V1.1.2 is the current release (2026-12-20). V1.1 implements both **抽取确认** and **大纲确认** in `demo.html`. V1.1.2 adds the optional DeepSeek extraction adapter (`scripts/llm-run.mjs`, candidate-only, never auto-confirms), the demo “立即完成” button (skips simulated waiting, not gates), and `llm-run.test.mjs` (30 CLI tests total). The browser demo checks weighted coverage; the local CLI also checks mandatory-item coverage. Next steps follow `04_交接与开发/HANDOVER.md` (real-material gold evaluation, pilot, online integration); when behavior changes, keep portfolio docs, rendered copies, `release-manifest.json` and the release ZIP aligned.
