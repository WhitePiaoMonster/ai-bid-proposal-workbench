# 项目归档

本目录保存当前发布包、运行副本、原始素材、重复文件和评审产物。**当前 V1.1.1 作品包已整体移入 `AI投标技术方案生成工作台_面试作品包/`，运行代码就在这里**；发布快照是同目录的 `AI投标技术方案生成工作台_面试作品包_v1.1.1.zip`，统一入口见 `../代码/README.md`。

整理日期：2026-12-01。旧版本 ZIP 已移到工作区外的 `D:\Ai-workspace\_归档\AI投标技术方案生成工作台\旧版本_2026-12-01\`。

包内文档、命令和相对链接仍按发布时的包内结构书写；从项目根目录引用时请使用 `归档/` 前缀。

## 目录

| 路径 | 内容 | 说明 |
|---|---|---|
| `AI投标技术方案生成工作台_面试作品包_v1.1.1.zip` | 5.0MB | 当前发布包，67 个文件；SHA-256 见同目录 `.sha256` 文件 |
| `AI投标技术方案生成工作台_面试作品包_v1.1.1.zip.sha256` | 130 字节 | 发布包校验和 |
| `AI投标技术方案生成工作台_面试作品包/` | 当前 V1.1.1 工作副本 | 与发布 ZIP 的文件结构 1:1（另有 `evaluation/runs/` 本地样本），CLI、demo、文档和样例都在这里 |
| `重复文件/image.png` | 197,500 字节 | 与作品包 `assets/workflow-coze.png`、`source/assets/workflow-coze.png` 哈希一致（`f56e77…`），根目录重复副本 |
| `重复文件/旧工作树/portfolio-review` | 7.2MB | 旧 Git worktree 副本；主工作树和 Git 仓库不受影响 |
| `重复文件/解压副本/unpacked-v1.1.1` | 67 个文件 | V1.1.1 ZIP 的验证解压副本，与当前作品包一致（仅少 `evaluation/runs/` 本地样本） |
| `重复文件/解压副本/unpacked-demo` | 演示输出副本 | 验证时的 demo 解压输出 |
| `重复文件/解压副本/extracted-demo-v1.1` | 旧版演示输出副本 | V1.1 时期的 demo 输出 |
| `原始素材/Workflow-biaoshu_write_11-draft-7931` | 扣子原始工作流包 | `MANIFEST.yml` 与 `biaoshu_write_11-draft.yaml` 同作品包 `source/workflow/` 哈希一致，按“原包”保留 |
| `评审产物/任务记录` | 4 份 `TASK-*-RESULT.md` | 独立评审任务回执 |
| `评审产物/日志与结果` | 2026-11-14 复验日志、`validation-result.json`、smoke 摘要、`baseline-manifest.json` | V1.1.1 复验证据 |
| `评审产物/截图` | 34 张 PNG | 原型、PDF、smoke 检查截图 |
| `评审产物/运行输出` | `local-demo-1`、`local-independent-1` | 评审时的 CLI 运行输出 |
| `评审产物/脚本` | 3 个 | 作品集打包与 PDF 补充打印辅助脚本 |
| `评审产物/工具依赖/pydeps` | PyYAML 本地依赖 | PDF 检查脚本使用 |

## 已清理（未归档）

以下为可再生成的测试缓存，已于 2026-12-01 删除：

- `.review/2026-11-14/*/demo-smoke-cache/` 浏览器 profile 缓存（约 5.3MB）
- `.review/2026-11-14/ui-smoke*`、`.review/smoke-1`、`.review/smoke-2` 下的浏览器 profile
- `.review/pip-cache` 下载缓存
- 空目录、`_perm_test2.tmp` 临时文件

## 保留在原位的“看似重复”

- `.agents/skills/bid-proposal-local/` 与作品包 skill 文件相同，但它是 Codex 项目级 skill 的发现路径，属于功能性副本，保留原位（已在 `.gitignore` 中）。
- 作品包内 `assets/workflow-coze.png` 与 `source/assets/workflow-coze.png` 分别是发布运行时资源和文档源资源，为保持包内结构和 ZIP 一致性不移动。
