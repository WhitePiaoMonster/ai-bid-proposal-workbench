# 原 Coze 节点到本地步骤映射

映射对象：`AI投标技术方案生成工作台_面试作品包/source/workflow/biaoshu_write_11-draft.yaml` 中的 Coze 工作流节点。本地实现位于 `skills/bid-proposal-local/`，只使用 Node.js 内置模块。

## 1. 责任边界

- **模型由运行本 skill 的 AI 承担**：读取招标文本、抽取评分项、生成大纲、起草正文，都是调用方 AI 的工作。
- **CLI 不调用模型、不联网、不保存凭据**。CLI 只负责项目状态、JSON 结构校验、来源/内容 hash、两道人审门、95% 去重加权覆盖检查和 MD/HTML 导出。
- 原 Coze 节点中的模型名（如豆包、GLM）不固化到本地 CLI；使用哪个模型由运行 skill 的 AI 环境决定。
- 本地 CLI **不支持自动 PDF/OCR/飞书**：PDF/DOCX 必须先由可靠工具解析为带来源的 UTF-8 文本；不读取飞书文档，也不创建/回写飞书文档或返回飞书链接。

## 2. 节点映射表

| 原节点 ID | 原节点 | 原职责 | 本地对应步骤 | 说明 |
|---|---|---|---|---|
| `100001` | `start` 开始 | 接收 `zbwj`（招标文件）与 `yaoqiu`（要求） | `init --project --input --name --total`，以及 AI 读取需求 | 本地把招标文本作为 `source/source.txt`，项目名/总分显式传入；`yaoqiu` 由用户写在来源或交给 AI 的指令中，CLI 不单独存储结构化要求。 |
| `197236` | `plugin` 读取招标文件 | 文件读取插件把招标文件转成 `data` 文本 | `init --input <TXT|MD>` 复制来源并记录 SHA256 | 仅支持 UTF-8 TXT/Markdown；PDF/DOCX 需外部解析，且建议保留页码/章节来源。CLI 不调用飞书文件读取插件。 |
| `127426` | `llm` 提取采购内容和评分标准 | 用 LLM 抽取 `neirong`、`pingfen` | AI 生成抽取 JSON → `extraction --file` → 真人 `confirm-extraction` | 原节点输出两段长文本；本地要求结构化 `items`，CLI 校验 ID/分值/字段并核对总分。新增第一道人审门。 |
| `150581` | `llm` 确定方案一级框架 | 生成一级框架数组 | AI 生成 `outline.json` → `outline --file` → 真人 `confirm-outline` | 必须在抽取确认有效后才能导入；章节通过 `scoring_refs` 绑定评分项，CLI 计算 95% 去重覆盖和 mandatory 覆盖。新增第二道人审门。 |
| `167311` | `loop` 循环：方案二级框架生成 | 按一级框架循环生成二级框架文本 | AI 在大纲阶段组织二级章节/要点，并写入 `chapters` 与 `word_budget` | 本地没有独立循环命令；章节层级由 AI 在 `outline.json` 中表达，CLI 只保存/校验平铺章节列表。不要声称 CLI 有未实现的循环或 chunk 子命令。 |
| `194842` | `llm` 扩充方案二级框架 | 按二级框架扩写正文 | AI 按已确认大纲生成 `drafts.json` → `drafts --file` | CLI 强制正文与大纲章节一一对应；不会自动补写企业证据，缺失内容保留 `【待人工补充】`。扩写长度由 AI/人工控制，CLI 只校验 `word_budget` 为正整数、`text` 非空且不超过长度上限。 |
| `135000` | `plugin` `write_document` | 把正文写入飞书云文档 | `export --project --out` 写出 `bid-proposal.md` / `bid-proposal.html` | 本地不连接飞书、不生成飞书文档链接；HTML 自包含、可打印，但**不是自动 PDF**。 |
| `900001` | `end` 结束 | 返回 `data.url` 文档链接 | `status --project` 查看阶段/覆盖/导出阻断；导出后给出本地文件路径 | 没有远端文档 URL；最终以人工终审后的本地 MD/HTML 为准。 |

补充：原工作流中的 `114469`（`create_document`，创建飞书文档）和 `168718`（详细内容写入循环）在本地没有同名节点，分别由 `export` 的本地文件写入和 AI 的 `drafts` 起草/CLI 的章节校验替代；不保留飞书插件调用。

## 3. 流程对照

```text
Coze:  100001 start
       -> 197236 读取招标文件
       -> 127426 LLM 抽取
       -> 150581 LLM 一级框架
       -> 167311 loop 二级框架
       -> 114469 创建飞书文档
       -> 168718 loop 扩写并写入
       -> 135000 write_document
       -> 900001 end 返回链接

本地:  人工准备 UTF-8 TXT/MD
       -> init（复制来源 + SHA256）
       -> AI 抽取 -> extraction -> 真人 confirm-extraction
       -> AI 大纲 -> outline -> 真人 confirm-outline（95% + mandatory）
       -> AI 起草 -> drafts
       -> export（重验来源/hash/确认/草稿）
       -> status / 人工终审
```

关键差异：

1. 原工作流把“读取—抽取—框架—扩写—写入”串在一次自动运行中；本地把两次人审做成硬门，未确认不能进入下一步。
2. 原工作流的文档承载是飞书；本地只产出 MD/HTML 文件，不返回飞书链接。
3. 原工作流用模型直接生成长文本；本地把中间结果落成可校验 JSON，CLI 不判断事实真伪，导出前仍需人工终审。
4. 原工作流的循环/插件能力不由本地 CLI 复刻；本地用单份 `outline.json` + 单份 `drafts.json` 表达结果。

## 4. 分块抽取：`source` / `chunk_id` 合并、去重与人工核对

原 `127426` 一次处理整份招标文件，长文档容易超出上下文或漏项。本地建议在 AI 侧分块抽取，但**当前 CLI 没有 `chunk` 子命令，也不解析 `chunk_id` 字段**。所有分块、合并、去重必须在调用 `extraction` 之前完成；CLI 只接收一份合并后的抽取 JSON。

### 4.1 操作步骤

1. **建立分块表**：按标题、评分表小节或页码切块，分配稳定 `chunk_id`（如 `chunk-01`），记录“chunk_id → 原文件/页码/章节”。把分块表留在项目外或交付说明中，便于复核。
2. **逐块抽取**：每块按 [schema.md](schema.md) 的抽取契约生成 `items`；`source` 写成可核对的位置，例如 `"§3.2 评分表 / chunk-02"`。保留每块的原始 JSON。
3. **先合并，再导入**：把所有分块的 `items` 合并成一份 `extraction.json`，只调用一次 `extraction --file`。**不要对每个分块分别运行 `extraction` 再期望 CLI 自动合并**——每次导入都会覆盖当前抽取并清空下游确认/草稿。
4. **按评分语义去重**：同一评分点跨块或重叠区出现时合并为一条，保留一个 ID、一个分值；重复出现的分值不相加。标题不同但评分标准指向同一评分点的，按标准合并；无法判断时交人工。
5. **处理冲突**：不同块给出不同分值、不同 mandatory 或矛盾标准时，停止自动合并，回到原文核对并由人工判定。`mandatory` 只要任一来源标记为必答，就保留 `true`。
6. **对齐总分**：合并后 `score` 合计必须精确等于 `init --total`；用真实评分项补齐/修正，不要造一个“其他”项凑分。
7. **人工核对**：逐条核对 ID、分值、`source`/`chunk_id`、mandatory 和证据缺口，填写合并核对表；确认后才由真人运行 `confirm-extraction`。
8. **记录来源**：导出时 `source` 会进入评分响应矩阵和章节来源行，方便终审回查；CLI 不会验证 `source` 指向的原文是否真实存在。

### 4.2 合并核对表模板

| 合并后 ID | 来源 chunk_id / 章节 | 块内原 ID | 分值 | 处理 | 核对人/结论 |
|---|---|---|---|---|---|
| S1 | chunk-01 / §3.1；chunk-02 / §3.1 续表 | S1、S1-2 | 60 | 合并，重复分值不叠加 | 待人工核对 |
| S2 | chunk-02 / §3.2 | S2 | 40 | 保留 | 待人工核对 |

### 4.3 最小 `source` 写法示例

```json
{
  "id": "S1",
  "title": "需求理解与响应",
  "score": 60,
  "criteria": "对招标需求理解准确，响应完整，无负偏离。",
  "evidence": "【待人工补充】",
  "source": "§3.1 评分表 / chunk-01 + chunk-02",
  "mandatory": true
}
```

`chunk_id` 只是 `source` 字符串中的人类可读标记；当前 CLI 不会解析、校验或自动合并它。
