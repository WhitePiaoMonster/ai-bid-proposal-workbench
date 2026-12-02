# bid-proposal-local JSON 契约

本文描述 `scripts/bid-tool.mjs` 实际读取和写出的 JSON 结构，以及可直接复制修改的最小样例。CLI 只使用 Node.js 内置模块，不联网、不调用模型、不保存凭据。可选的 `scripts/llm-run.mjs` 会调用 OpenAI 兼容接口生成候选抽取，但产物仍需通过同一套 `extraction --file` 校验与人工确认；见 [SKILL.md](../SKILL.md)。

## 1. 通用约定

- 文件编码：UTF-8。
- 真实来源：仅支持 `.txt`、`.md`、`.markdown`；来源必须是有效 UTF-8、非空、不超过 5 MiB。PDF/DOCX/OCR 不由本 CLI 处理。
- JSON 输入：必须是合法 JSON，单个文件不超过 20 MiB。
- 字符串：除特别说明外，会去除首尾空白后校验；`id`/`title` 等单行字段不允许换行和控制字符。
- 分值：必须是有限的非负数字。JSON 没有 `NaN` 字面量，直接写 `NaN` 会导致“不是有效 JSON”；`1e999` 会解析为 `Infinity`，会被分值校验拒绝。
- 写出：项目文件使用同目录临时文件 `.tmp-<pid>-<随机串>` 后 rename；成功完成后不应残留临时文件。
- 退出码：`0` 成功；`1` 业务校验/IO/状态错误；`2` 参数或用法错误（包括拒绝覆盖非空项目目录）。

## 2. 抽取结果 `extraction.json`

由 AI 生成，再通过 `extraction --project <目录> --file <JSON>` 导入。导入后必须由真人运行 `confirm-extraction`，否则不能进入大纲。

### 2.1 结构

```json
{
  "items": [
    {
      "id": "S1",
      "title": "需求理解与响应",
      "score": 60,
      "criteria": "对招标需求理解准确、响应完整、无负偏离。",
      "evidence": "【待人工补充】",
      "source": "§3.1 评分表",
      "mandatory": true
    }
  ]
}
```

### 2.2 字段

| 字段 | 必填 | 类型 | 约束 | 缺省 |
|---|---|---|---|---|
| `items` | 是 | 数组 | 非空 | — |
| `items[].id` | 是 | string | 去空白后非空、唯一、≤100 字符、单行 | — |
| `items[].title` | 是 | string | 去空白后非空、≤500 字符、单行 | — |
| `items[].score` | 是 | number | 有限、非负 | — |
| `items[].criteria` | 否 | string | ≤20000 字符；除 `\t`/`\n`/`\r` 外不允许控制字符 | `""` |
| `items[].evidence` | 否 | string | ≤10000 字符；缺失事实应保留 `【待人工补充】` | `"【待人工补充】"` |
| `items[].source` | 否 | string | ≤500 字符，人类可读的来源标注，CLI 不解析 | `""` |
| `items[].mandatory` | 否 | boolean | 必须全覆盖，否则大纲确认失败 | `false` |

### 2.3 校验规则

- `items` 为空、ID 重复、标题/ID 为空、分值非有限或为负、字段类型错误，都会拒绝导入。
- 所有 `score` 之和必须等于 `init --total` 的项目总分，容差 `1e-6`。项目总分不必是 100；例如 120 分项目必须合计 120。
- 导入成功会重新计算内容 hash，并清空大纲、草稿、导出状态。

### 2.4 最小可复制样例（项目总分 100）

```json
{
  "items": [
    {
      "id": "S1",
      "title": "需求理解与响应",
      "score": 60,
      "criteria": "对招标需求理解准确，响应完整，无负偏离。",
      "evidence": "【待人工补充】",
      "source": "§3.1 评分表",
      "mandatory": true
    },
    {
      "id": "S2",
      "title": "技术方案",
      "score": 40,
      "criteria": "架构、技术路线与关键取舍合理，具备可实施性。",
      "evidence": "【待人工补充】",
      "source": "§3.2 评分表",
      "mandatory": false
    }
  ]
}
```

## 3. 大纲 `outline.json`

由 AI 生成，通过 `outline --project <目录> --file <JSON>` 导入。导入前必须有有效的抽取确认；导入后由真人运行 `confirm-outline`。

### 3.1 结构

```json
{
  "chapters": [
    {
      "id": "C1",
      "title": "需求理解与总体响应",
      "scoring_refs": ["S1"],
      "word_budget": 2500
    }
  ]
}
```

### 3.2 字段

| 字段 | 必填 | 类型 | 约束 |
|---|---|---|---|
| `chapters` | 是 | 数组 | 非空 |
| `chapters[].id` | 是 | string | 去空白后非空、唯一、≤100 字符、单行 |
| `chapters[].title` | 是 | string | 去空白后非空、≤500 字符、单行 |
| `chapters[].scoring_refs` | 是 | string[] | 每个引用是 ≤100 字符的已导入评分项 ID；同一章节内重复引用会被去重 |
| `chapters[].word_budget` | 是 | integer | 正整数，≤1000000 |

### 3.3 覆盖与确认规则

- 引用未知评分项、章节 ID 重复、`scoring_refs` 不是数组、`word_budget` 非法，都会拒绝导入。
- 覆盖率按**唯一评分项 ID** 计算：
  - 分母 = 全部评分项分值之和；
  - 分子 = 出现在任一章节 `scoring_refs` 中的评分项分值之和；
  - 同一评分项被多个章节或同一章节重复引用，只计一次。
- 覆盖率必须 ≥95%（`ratio >= 0.95 - 1e-9`），且所有 `mandatory: true` 的评分项必须被至少一个章节引用，否则 `confirm-outline` 失败。
- 95% 是“达到即通过”的边界；例如 95/100 分通过，94/100 分失败。
- 确认记录会绑定当前大纲 hash、抽取确认 hash 和覆盖率快照。重新导入抽取或大纲会清空下游确认/草稿/导出状态。

### 3.4 最小可复制样例（对应上面的抽取）

```json
{
  "chapters": [
    {
      "id": "C1",
      "title": "需求理解与总体响应",
      "scoring_refs": ["S1"],
      "word_budget": 2500
    },
    {
      "id": "C2",
      "title": "技术方案",
      "scoring_refs": ["S1", "S2"],
      "word_budget": 3500
    }
  ]
}
```

> 该样例中 `S1` 同时出现在 C1、C2，覆盖率仍只按 S1 计一次；`S2` 也被覆盖，因此总分 100/100。

## 4. 正文 `drafts.json`

由 AI 按已确认大纲起草，通过 `drafts --project <目录> --file <JSON>` 导入。工具不会自动补写企业证据。

### 4.1 结构

```json
{
  "chapters": [
    {
      "id": "C1",
      "text": "正文……[来源 §3.1]……【待人工补充】"
    }
  ]
}
```

### 4.2 字段

| 字段 | 必填 | 类型 | 约束 |
|---|---|---|---|
| `chapters` | 是 | 数组 | 必须覆盖全部已确认大纲章节；大纲章节非空，因此实际导入时不能为空 |
| `chapters[].id` | 是 | string | 去空白后非空、≤100 字符、单行；必须与已确认大纲章节 ID 一一对应，不能缺失、未知或重复 |
| `chapters[].text` | 是 | string | 去空白后非空、≤500000 字符；除 `\t`/`\n`/`\r` 外不允许控制字符 |

### 4.3 最小可复制样例

```json
{
  "chapters": [
    {
      "id": "C1",
      "text": "本节响应需求理解与总体要求……[来源 §3.1]……缺少的企业事实保留【待人工补充】。"
    },
    {
      "id": "C2",
      "text": "本节说明总体技术方案与关键取舍……[来源 §3.2]。"
    }
  ]
}
```

## 5. 项目状态 `project.json`（CLI 生成）

`project.json` 由 CLI 维护，不应手工编辑。它记录来源 hash、各阶段 hash、两道确认和最近导出。关键结构如下（`<64 hex>` 表示 64 位小写 SHA-256 十六进制）：

```json
{
  "kind": "bid-proposal-local/project",
  "version": 1,
  "name": "示例项目",
  "mode": "real",
  "totalScore": 100,
  "createdAt": "2025-01-01T00:00:00.000Z",
  "updatedAt": "2025-01-01T00:00:00.000Z",
  "source": {
    "file": "source/source.txt",
    "originalName": "tender.md",
    "sha256": "<64 hex>",
    "bytes": 1234
  },
  "extraction": {
    "file": "extraction.json",
    "hash": "<64 hex>",
    "importedAt": "2025-01-01T00:00:00.000Z",
    "confirmation": {
      "hash": "<64 hex>",
      "reviewer": "张三",
      "confirmedAt": "2025-01-01T00:00:00.000Z",
      "sourceHash": "<64 hex>"
    }
  },
  "outline": {
    "file": "outline.json",
    "hash": "<64 hex>",
    "importedAt": "2025-01-01T00:00:00.000Z",
    "confirmation": {
      "hash": "<64 hex>",
      "extractionHash": "<64 hex>",
      "reviewer": "李四",
      "confirmedAt": "2025-01-01T00:00:00.000Z",
      "coverage": {
        "numerator": 100,
        "denominator": 100,
        "percent": "100%"
      }
    }
  },
  "drafts": {
    "file": "drafts.json",
    "hash": "<64 hex>",
    "importedAt": "2025-01-01T00:00:00.000Z"
  },
  "lastExport": {
    "at": "2025-01-01T00:00:00.000Z",
    "dir": "导出目录的绝对路径",
    "files": ["bid-proposal.md", "bid-proposal.html"],
    "hashes": {
      "source": "<64 hex>",
      "extraction": "<64 hex>",
      "outline": "<64 hex>",
      "drafts": "<64 hex>"
    }
  }
}
```

未进入某阶段时，`extraction` / `outline` / `drafts` / `lastExport` 为 `null`，`confirmation` 也为 `null`。`mode` 只允许 `real` 或 `demo`；demo 的确认记录是模拟记录，不是真人审核。

## 6. 导出与校验边界

- `export --project <目录> --out <目录>` 会重新校验来源 SHA256、抽取确认、大纲确认、草稿 hash，然后写出：
  - `bid-proposal.md`
  - `bid-proposal.html`（自包含、带 `@media print`，用户输入会 HTML 转义）
- demo 写出 `demo-proposal.md` / `demo-proposal.html`，并始终带“演示模式（模拟数据）”标记。
- 来源文件在磁盘上被修改或删除后，确认和导出都会被拒绝；当前没有“重新导入来源”命令，需重新建项目。
- CLI 只做结构、引用、hash 与覆盖校验，不判断事实真伪；真实企业资质、案例、人员、证书、金额必须由人工终审。

## 7. 分块抽取：`source` / `chunk_id` 合并、去重与人工核对

当前 CLI **没有** `chunk` 子命令，也不解析 `chunk_id` 字段。分块、合并、去重全部发生在调用 `extraction` 之前，由运行本 skill 的 AI 和真人完成；CLI 只接收一份合并后的抽取 JSON。

建议操作：

1. **分块**：按招标文件标题、评分表小节或页码切块，给每块稳定编号（如 `chunk-01`、`chunk-02`），保留“块 → 原文件/页码/章节”的对照表。
2. **逐块抽取**：每块都产出符合第 2 节契约的 `items`；`source` 写成人类可核对的位置，例如 `"§3.2 评分表 / chunk-02"`。保留逐块原始 JSON 以便复核。
3. **按评分语义合并**：同一评分点跨块出现时合并为一条，不按标题字面简单拼接；合并 `criteria` 时可保留多个来源位置。重叠块中的同一评分点只保留一个 ID、一个分值，**不要把重复出现的分值相加**。
4. **去重与冲突处理**：合并后检查 ID 唯一；若不同块给出不同分值、不同 mandatory 判断或互相矛盾的评分标准，停止自动合并，交人工判定。`mandatory` 只要任一来源标记为必答，就应保留为 `true`。
5. **对齐总分**：合并后的 `score` 合计必须精确等于项目总分；缺分/多分时回到原文核对，不要用“补一个其他项”的方式凑数。
6. **人工核对**：逐条核对 `id`、分值、`source`/`chunk_id`、mandatory 和证据缺口；确认无误后，才把合并结果交给真人执行 `confirm-extraction`。确认者必须是真人，不能由 AI 冒充。
7. **只调用一次导入**：把合并后的单个 JSON 传给 `extraction --file`，不要假设 CLI 会自动合并多个分块文件。

建议的合并核对表（人工填写/留档）：

| 合并后 ID | 来源 chunk_id / 章节 | 块内原 ID | 分值 | 处理 | 核对结论 |
|---|---|---|---|---|---|
| S1 | chunk-01 / §3.1；chunk-02 / §3.1 续表 | S1、S1-2 | 60 | 合并为一条 | 已核对 |
| S2 | chunk-02 / §3.2 | S2 | 40 | 保留 | 已核对 |

## 8. 最小端到端命令序列

以下命令在 `skills/bid-proposal-local` 目录执行；路径按实际替换。`<...>` 不是可直接执行的占位符。

```bash
node scripts/bid-tool.mjs init --project <项目目录> --input <招标.md> --name <项目名> --total 100
node scripts/bid-tool.mjs extraction --project <项目目录> --file <抽取.json>
node scripts/bid-tool.mjs confirm-extraction --project <项目目录> --reviewer <真人姓名>
node scripts/bid-tool.mjs outline --project <项目目录> --file <大纲.json>
node scripts/bid-tool.mjs confirm-outline --project <项目目录> --reviewer <真人姓名>
node scripts/bid-tool.mjs drafts --project <项目目录> --file <正文.json>
node scripts/bid-tool.mjs export --project <项目目录> --out <导出目录>
node scripts/bid-tool.mjs status --project <项目目录>
```

`demo` 使用内置模拟数据，不接受真实输入：

```bash
node scripts/bid-tool.mjs demo --out <全新的导出根目录>
```
