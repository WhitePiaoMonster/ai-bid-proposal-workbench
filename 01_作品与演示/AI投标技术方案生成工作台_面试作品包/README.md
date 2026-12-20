# AI 投标技术方案生成工作台

V1.1.2 面试作品，更新于 2026-12-20。项目以扣子 `biaoshu_write_11` 为起点，展示如何把投标技术方案生成拆成评分项抽取、人工确认、评分驱动大纲、人工确认和分章起草。原型和本地工具均可离线演示。

V1.1.2 相对 V1.1.1 的变化：新增可选的 DeepSeek 抽取适配层（`llm-run.mjs`，只产出候选 JSON，不自动导入或确认）；演示生成阶段新增“立即完成”按钮（只跳过模拟等待，不改变门禁）；CLI 测试增至 30 项；重新打包并复验。详见 07 增补第十节。

## 打开作品

- [网页作品集](index.html)是面试主入口。[V1.0 打印版](portfolio.pdf)适合顺序阅读，当前实现另见 V1.1 增补。
- [交互原型](demo.html)展示两道确认、模拟成功和失败重试。页面全程标明模拟数据。
- [V1.1 需求、方案与验收增补](docs/07-delivery-update.html)说明当前实现、取舍、验证和面试讲述（第十节为 V1.1.2 增补）。[用户研究计划](docs/08-user-research-plan.html)提供访谈与跟随观察模板。
- `docs/01–06` 的 Word/PDF 是 V1.0 基线，覆盖需求分析、方案设计、PRD、工作流诊断、提示词和面试讲述。当前行为以 V1.1 增补为准。
- [原始提示词索引](prompts/README.md)收录七份本地提示词。[扣子迁移方案](source/workflow/V2-REMEDIATION.md)说明原节点问题、调整和待执行的回归计划。

## 五分钟演示

1. 从工作流诊断讲清三个设计决策：评分驱动、证据优先、人在环路。
2. 在原型新建项目，使用示例招标文件，提交后先看抽取确认。将 20 分改成 25 分，合计 105 时确认被阻断，再恢复为 20 分。
3. 确认抽取后进入大纲。取消 S-07 的 10 分映射，覆盖率从 95% 降至 85%，恢复映射后确认并生成。展示待补充证据、审核提示及失败重试。
4. 打开[本地模拟导出](samples/local-workflow/demo-proposal.html)，查看评分响应矩阵、来源和逐章内容。
5. 用 V1.1 增补收尾，说明产品规则、已经执行的工程验证与待开展的真实项目评测。

## 本地 skill 与工具

从作品包目录执行以下命令。需要 Node.js 18 或更高版本，无需安装项目依赖。选择尚未使用的输出目录，重复演示时更换目录名。

```powershell
node skills/bid-proposal-local/scripts/bid-tool.mjs demo --out ./runs/local-demo-01
node skills/bid-proposal-local/scripts/bid-tool.mjs status --project ./runs/local-demo-01/demo-project
```

演示将生成 Markdown、可打印 HTML 和阶段记录，两次确认均为模拟。使用真实材料时，先准备 UTF-8 TXT/Markdown，按 [SKILL.md](skills/bid-proposal-local/SKILL.md) 由宿主 AI 抽取、设计大纲和起草，由真人确认，CLI 校验并导出。PDF/DOCX 输入需先转换为保留页码或条款来源的文本。提交前由投标团队终审。

本包另含可选的 `skills/bid-proposal-local/scripts/llm-run.mjs`，可调用 DeepSeek 等 OpenAI 兼容接口生成候选抽取；默认不使用，CLI 本身仍不联网。Key 只从本机 `.env` 或环境变量读取，候选结果不会自动导入或确认。

## 验证与边界

- 2026-12-20 复验（V1.1.2）：链接与必需文件、30 项 CLI 测试（bid-tool 19 项 + llm-run mock 11 项）、42 项浏览器 smoke（Playwright Chromium headless）通过。2026-11-14 的 V1.1.1 记录（宿主 Edge 42 项、CLI 17 项）保留在 verification-summary.json。390px 的历史检查显示新增确认页无页面级横向溢出，评分表可内部滚动。
- 95% 是规则门槛。4–8 小时、98% 成功率和单份成本 ≤¥20 是试点目标，真实访谈、生成质量评测与扣子/飞书联调仍待执行。
- 原型的飞书地址与进度属于模拟。CLI 本身只读写本地文件并校验状态，语义任务由使用 skill 的 AI 承担；可选的 `llm-run.mjs` 适配层才会联网，且只产出候选 JSON。
- 在线飞书材料尚未复核。本版依据作品包内七份提示词与原始扣子工作流快照。

```powershell
node source/scripts/verify-links.js
node --test skills/bid-proposal-local/tests/bid-tool.test.mjs skills/bid-proposal-local/tests/llm-run.test.mjs
```

## 当前版本与复验

V1.1.2 的文件清单与 SHA-256 见 release-manifest.json。校验日志由 source/scripts/verify-release.js 写入指定目录。金标登记与标注模板见 [evaluation/README.md](evaluation/README.md)。首份真实材料的评测状态为等待授权脱敏输入。

统一验收入口（需 Node.js、Playwright；浏览器优先用本机 Edge/Chrome，找不到时用 Playwright 自带 Chromium），从作品包目录执行：

```powershell
node source/scripts/verify-release.js --out ./.review/validation
```

只校验链接可加 --links-only，输出会明确标为局部检查。完整结果区分 passed、failed、blocked，并记录命令、日志与源文件 SHA-256。完整校验顺序为：链接与必需文件 → bid-tool 测试 → llm-run 适配层 mock 测试 → 浏览器 UI smoke。
