---
name: bid-proposal-local
description: 本地投标技术方案工作流。由 AI 读取招标文本、抽取评分项、设计大纲并逐章起草，CLI 负责项目状态、结构校验、两道人审 hash、95% 去重加权覆盖检查与真实 MD/可打印 HTML 导出；CLI 不联网、不调用模型、不保存凭据。
---

# bid-proposal-local

在技能目录下执行，统一使用相对路径 `scripts/bid-tool.mjs`。真实输入当前仅支持 UTF-8 TXT/Markdown；PDF/DOCX 必须先由可靠工具解析为带来源的文本。

字段契约与最小可复制样例见 [references/schema.md](references/schema.md)；原 Coze 节点 `100001` / `197236` / `127426` / `150581` / `167311` / `194842` / `135000` / `900001` 到本地步骤的映射见 [references/workflow-mapping.md](references/workflow-mapping.md)。

## 流程

1. **建项目**：`node scripts/bid-tool.mjs init --project <目录> --input <TXT|MD> --name <名称> --total <总分>`
   - 来源会被复制到项目内并记录 SHA256；已有非空项目目录默认拒绝覆盖。
2. **抽取（AI）**：读取 `<项目>/source/source.txt`，生成抽取 JSON 后运行 `extraction --project <目录> --file <JSON>`。
   - 契约：`{ "items": [{ "id": "S1", "title": "...", "score": 60, "criteria": "...", "evidence": "【待人工补充】", "source": "§3.1", "mandatory": false }] }`
   - 分值合计必须等于项目总分；ID 唯一、名称非空、分值有限非负。
3. **第一道人审**：把抽取结果交给真人核对。只有用户明确确认后，才能以其提供的姓名运行：
   `confirm-extraction --project <目录> --reviewer <确认者>`
   - 不得由 AI 冒充确认者，不得编造 `--reviewer`。
4. **大纲（AI）**：抽取确认有效后生成大纲并运行 `outline --project <目录> --file <JSON>`。
   - 契约：`{ "chapters": [{ "id": "C1", "title": "...", "scoring_refs": ["S1"], "word_budget": 3000 }] }`
5. **第二道人审**：检查覆盖后，由真人运行：
   `confirm-outline --project <目录> --reviewer <确认者>`
   - 要求：按唯一评分项 ID 去重的加权覆盖率 ≥95%，且 mandatory 项全覆盖；否则命令失败。
6. **起草（AI）**：大纲确认有效后生成正文并运行 `drafts --project <目录> --file <JSON>`。
   - 契约：`{ "chapters": [{ "id": "C1", "text": "…[来源 §3.1]…【待人工补充】…" }] }`
   - 必须与已确认大纲章节一一对应；工具不会自动补写企业证据。
7. **导出**：`export --project <目录> --out <导出目录>`
   - 重验来源、抽取、大纲、确认 hash 与草稿；输出 `bid-proposal.md` 和自包含、可打印的 `bid-proposal.html`。
   - 任何上游变化都会撤销下游确认；陈旧草稿不能导出。
8. **查看状态**：`node scripts/bid-tool.mjs status --project <目录>`
   - 显示阶段、确认有效性、加权覆盖率、mandatory 缺失与导出阻断原因。

## 分块抽取（AI 侧）

长招标文本可由运行本 skill 的 AI 分块抽取，但当前 CLI **没有** `chunk` 子命令，也不解析 `chunk_id`；CLI 只接收一份合并后的抽取 JSON。

1. 按标题、评分表小节或页码切块，给每块稳定 `chunk_id`，保留“chunk_id → 原文件/页码/章节”对照表。
2. 每块按 [references/schema.md](references/schema.md) 的契约生成 `items`；`source` 写成 `§3.2 评分表 / chunk-02` 这类可核对位置。
3. 按评分语义合并同一评分点：保留一个 ID、一个分值，重复出现的分值不相加；不同块的分值、mandatory 或评分标准冲突时停止自动合并，交人工判定。
4. 合并后 ID 必须唯一，分值合计必须等于项目总分；`mandatory` 只要任一来源为 `true` 就保留为 `true`。
5. 先合并，再只调用一次 `extraction --file`；不要逐块导入后指望 CLI 自动合并（每次导入都会覆盖当前抽取并清空下游）。
6. 由真人逐条核对 ID、分值、`source`/`chunk_id` 与证据缺口后，再运行 `confirm-extraction`；AI 不得冒充确认者。

## 真实 API 抽取（可选，DeepSeek）

默认流程由运行本 skill 的 AI 完成抽取，`bid-tool.mjs` 不联网。若要让本地脚本自己调用真实模型，使用独立的 `scripts/llm-run.mjs`。它只生成候选 JSON，不导入、不确认；`bid-tool.mjs` 仍然负责校验和两道人工门。

1. 准备配置：把 `.env.example` 复制为 `.env`，填入 Key。`.env` 已被 git 忽略，不要提交、截图或打包。
   ```text
   BID_LLM_BASE_URL=https://api.deepseek.com/v1
   BID_LLM_MODEL=deepseek-chat
   BID_LLM_API_KEY=sk-...
   ```
2. 先用主流程第 1 步建立真实项目，再检查配置与来源（不调用 API）：
   ```powershell
   node scripts/llm-run.mjs extraction --project <项目目录> --dry-run
   ```
3. 调用模型生成候选：
   ```powershell
   node scripts/llm-run.mjs extraction --project <项目目录>
   ```
   - 输出 `<项目目录>/extraction.draft.json` 和 `llm-usage.json`（模型、token、耗时，不含 Key）。
   - 校验失败时保留 `extraction.draft.invalid.json` 与 `llm-raw-response.txt`，不会自动改分或补项。
4. 人工核对候选后，再手动导入：
   ```powershell
   node scripts/bid-tool.mjs extraction --project <项目目录> --file <项目目录>/extraction.draft.json
   ```
5. 由真人运行 `confirm-extraction --reviewer <真人姓名>`；AI 不得自动确认，也不得冒充确认者。

边界：

- 当前只接“抽取”一步；大纲和正文仍按原流程由宿主 AI 或人工完成。
- 单次调用默认上限 40,000 字符（可调到 50,000），不会自动分块。更长的招标文件需按章节或评分表拆分后分别建项目，避免把评分项拆错。
- 不支持 `--api-key` 命令行参数；Key 只从环境变量或 `.env` 读取，不会打印到日志。真实招标材料发送给第三方 API 前，需确认授权并脱敏。

## 模拟演示

`node scripts/bid-tool.mjs demo --out <目录>`

- 只用内置模拟招标文本与模拟 JSON，走完整流程，自动写入**模拟**确认记录。
- 输出为 `demo-proposal.md` / `demo-proposal.html`，始终标记“演示模式（模拟数据）”。
- 演示确认不是真人审核；演示内容不得作为真实企业资质、案例、人员、证书或金额使用。

## 边界

- 模型由运行本 skill 的 AI 承担；CLI 不调用模型、不联网，只处理本地文件与 JSON。
- 不支持自动 PDF/OCR/飞书：PDF/DOCX 需外部可靠解析；不读取、创建或回写飞书文档，也不返回飞书链接。
- CLI 只做结构、引用、hash 与覆盖校验，不能判断所有事实真伪；导出前仍需人工终审。
- 真实企业证据只能来自用户提供的材料；缺失内容保留 `【待人工补充】`，禁止编造。
- 不在页面、代码、日志或错误信息中写入 PAT、API Key 等凭据；CLI 不联网。
