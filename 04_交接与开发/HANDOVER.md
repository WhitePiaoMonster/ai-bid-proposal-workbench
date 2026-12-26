# AI 投标技术方案生成工作台 · 项目交接

更新于 2026-12-20。项目目录位于 D 盘。本项目是面向 AI 产品经理面试的作品集，从扣子工作流出发，把技术标起草拆成评分项抽取、人工核对、评分驱动大纲、人工核对、分章起草和导出。产品原则是评分驱动、证据优先、人在环路。

## 接手结论

面试作品包 **V1.1.2 已在本地交付**（2026-12-20 重新打包），可离线打开作品集和交互原型。产品处于 **Test 阶段**：本地门禁已有工程验收，第 1 包框架测试样本也已走通两道人工确认和导出。真实标书业务评测、扣子与飞书联调、远端 CI 仍待开展。

V1.1.2 在 V1.1.1 基础上：演示新增“立即完成（跳过模拟等待）”按钮（只跳过等待，不改变门禁），测试改为进程内运行以提速；新增可选 DeepSeek 抽取适配层 `skills/bid-proposal-local/scripts/llm-run.mjs`（只生成候选 JSON，不自动导入或确认，Key 只从本机 `.env` 或环境变量读取；`bid-tool.mjs` 仍然离线）；`verify-release.js` 增加 `llm-run-tests` 检查，CLI 测试共 30 项（bid-tool 19 + llm-run mock 11）。03_发布包已更新为与工作副本一致的 V1.1.2 ZIP，V1.1.1 ZIP 仅作历史快照保留。

| 路径 | 当前能力 | 交付或验证状态 |
|---|---|---|
| 浏览器演示 | 模拟数据下展示抽取确认、大纲确认、加权覆盖、生成与失败重试 | V1.1.2 已验证（2026-12-20 浏览器 smoke 42 项）。飞书地址与进度为模拟 |
| 本地 skill 与 CLI | AI 负责抽取、大纲和起草。CLI 离线检查结构、确认快照、加权覆盖率和 mandatory 映射，并导出 Markdown、HTML；另有可选 DeepSeek 抽取适配层 | V1.1.2 已验证（2026-12-20 CLI 测试 30 项）。另有一份用户提供的框架样本完成全流程 |
| 扣子与飞书 | 已梳理原始工作流和迁移方案 | 修订设计待线上验证 |

## 先打开这些文件

| 用途 | 入口 |
|---|---|
| 分发面试作品 | [V1.1.2 ZIP](../03_发布包/AI投标技术方案生成工作台_面试作品包_v1.1.2.zip) · [SHA-256](../03_发布包/AI投标技术方案生成工作台_面试作品包_v1.1.2.zip.sha256) · [发布包说明](../03_发布包/README.md) |
| 面试展示 | [作品集首页](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/index.html) · [交互演示](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/demo.html) · [讲述稿](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/docs/06-interview-story.docx) |
| 核对产品能力 | [V1.1–V1.1.2 需求、方案与验收增补](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/docs/07-delivery-update.html) · [用户研究计划](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/docs/08-user-research-plan.html) |
| 开发与评审 | [AGENTS.md](../AGENTS.md) · [SDLC](../../_归档/AI投标技术方案生成工作台/历史归档_2026-12-02/sdlc/README.md) · [待办](../../_归档/AI投标技术方案生成工作台/历史归档_2026-12-02/sdlc/plan.md) · [独立评审](../../_归档/AI投标技术方案生成工作台/历史归档_2026-12-02/reviews/2026-11-13-independent-review.md) |
| 运行代码 | [入口说明](../02_运行工具/README.md) · [CLI](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/skills/bid-proposal-local/scripts/bid-tool.mjs) · [真实 API 适配层](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/skills/bid-proposal-local/scripts/llm-run.mjs) |
| 整理归档 | [历史归档说明](../../_归档/AI投标技术方案生成工作台/历史归档_2026-12-02/归档说明.md) · [项目整理说明](../../_归档/AI投标技术方案生成工作台/历史归档_2026-12-02/项目整理说明.md) |
| 本地框架样本 | [样本入口](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/evaluation/runs/sample-001-20261114/START-HERE.md) · [可打印初稿](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/evaluation/runs/sample-001-20261114/export-20261122/bid-proposal.html) |

需求分析、方案设计、PRD、工作流诊断、提示词工程和面试讲述的初版 Word/PDF 在作品包的 `docs/01–06`。这些文件与打印版作品集属于 V1.0 基线，面试时以 07 增补说明现行能力。旧 ZIP 已移出工作区，见 `D:\Ai-workspace\_归档\AI投标技术方案生成工作台\旧版本_2026-12-01\`。

## 测试样本接续点

2026-11-22 已完成第 1 包框架测试样本的起草和导出。DOCX 转为带段落编号的文本，共抽取 13 个计分项，技术项权重 50 分，总权重 100 分。抽取与大纲确认均由用户署名 **XXX**。导出为同内容的 15 章 Markdown 和 HTML，已核对章节对应、来源编号存在性和版本哈希。

技术项映射为 50/50。计入价格、企业和人员证据交接附录后，CLI 总表映射为 100/100。两个数字衡量评分项的结构映射。另有 36 条非计分记录，包含要求、交接位置及待澄清事项，由人工按大纲审查表核对。当前草稿待业务终审，接口细则、验收条件及企业、人员证明仍待补。该材料是框架样本，真实业务质量指标仍待评测。

原件、署名、草稿和验证记录保存在 Git 忽略的 `evaluation/runs/`，交接机器需要本地交接这些材料才能打开此处样本链接。分发 ZIP 使用作品包内置的模拟数据。

## 源文件与验证

- 从作品包 [README](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/README.md) 开始。产品文档改 `source/markdown/*.md`，交互和作品集分别改 `demo.html`、`index.html`。构建脚本在 `source/scripts/`，Word 构建需要 npm 依赖，PDF 转换需要 LibreOffice。07/08 是 HTML/PDF 增补：改 `source/markdown/07-*.md` 后同步改 `docs/07-delivery-update.html`，再用 Chromium 打印生成 PDF；`build-docs.js` 跳过这两份，不生成 Word 版。
- [本地 skill](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/skills/bid-proposal-local/SKILL.md) 与 CLI 在 `skills/bid-proposal-local/`，CLI 用 Node.js 运行，无需安装项目依赖。DOCX/PDF 需先转换为带定位的 UTF-8 文本。真实材料的抽取和大纲需要真人分别确认，导出后仍由业务人员终审。
- 原始扣子 YAML 在 `source/workflow/biaoshu_write_11-draft.yaml`，原包和流程图见 `../../_归档/AI投标技术方案生成工作台/历史归档_2026-12-02/原始素材/`。后续改造从 [迁移设计](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/source/workflow/V2-REMEDIATION.md) 开始。原始提示词快照位于作品包 [prompts/](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/prompts/README.md)。

从作品包目录运行以下命令。完整复验需要 Node.js、Playwright 和 Edge/Chrome（或 Playwright 自带 Chromium）。若宿主限制浏览器启动，将结果记录为环境阻塞并保存日志。

```powershell
node source/scripts/verify-release.js --out ./.review/validation
node source/scripts/verify-release.js --links-only --out ./.review/links
node skills/bid-proposal-local/scripts/bid-tool.mjs demo --out ./runs/handover-demo-01
```

模拟运行使用新输出目录。V1.1.2 于 2026-12-20 完整复验通过：链接与必需文件、CLI 30 项（bid-tool 19 + llm-run mock 11）、浏览器 smoke 42 项（Playwright Chromium headless，Linux）。V1.1.1 于 2026-11-14 的复验记录（链接检查、CLI 17 项、宿主 Edge 42 项）保留在验证摘要的 history 字段中。证据见 [包内验证摘要](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/verification-summary.json) 和 [文件清单](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/release-manifest.json)，历史日志、截图和任务记录见 [历史归档说明](../../_归档/AI投标技术方案生成工作台/历史归档_2026-12-02/归档说明.md)。11 月 22 日的样本导出有独立验证记录。

## 接手后的工作顺序

1. **终审本地框架样本。** 从样本入口对照原文定位、评分映射、非计分记录和待补材料。业务审核人决定样本的展示用途，保留问题及修订记录。
2. **验证真实业务质量。** 使用获准且脱敏的正式材料，按[评测流程](../01_作品与演示/AI投标技术方案生成工作台_面试作品包/evaluation/README.md)建立双人标注、仲裁及冻结版本记录。分别验证抽取召回、强制项漏项、来源正确性和无依据事实；4–8 小时、98% 和 ≤¥20 仍是试点目标。95% 是已实现的覆盖率门槛。
3. **版本管理（2026-12-26 已归档）。** 仓库已推送到 `https://github.com/WhitePiaoMonster/ai-bid-proposal-workbench` 并按所有者授权公开，当前主线为 V1.1.2。后续改动按 [GitHub 管理说明](GITHUB-MANAGEMENT.md)持续审查范围并验证 Actions；现有 CI 覆盖链接与 CLI（含 API 适配层 mock 测试），浏览器复验仍在宿主运行。
4. **按试点需要安排线上联调。** 从扣子文档写入参数、循环边界、分块抽取和人工确认开始验证，保存失败案例与复验记录。

Codex 负责范围、验收和复核，DeepSeek Harness 在隔离 worktree 执行。一个 worktree 同时接一个任务。执行失败先核对已有文件和错误原因，再决定重试。新增文件和缓存优先放在 D 盘。保留演示标识，真实投标证据缺失时标注待补，凭据与本地样本留在各自的受控位置。提交、推送与发布遵循用户授权。
