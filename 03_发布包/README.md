# 发布包说明

当前版本：**V1.1.2（2026-12-20）**。交付给面试官时使用这个 ZIP。

| 文件 | 说明 |
|---|---|
| `AI投标技术方案生成工作台_面试作品包_v1.1.2.zip` | 当前发布包，解压后从作品包内的 `index.html` 开始 |
| `AI投标技术方案生成工作台_面试作品包_v1.1.2.zip.sha256` | 对应的 SHA-256 校验和 |
| `AI投标技术方案生成工作台_面试作品包_v1.1.1.zip` | 旧版快照（2026-11-14），仅保留对照，不再分发 |

## 校验方法（Windows PowerShell）

在 `03_发布包` 文件夹的地址栏输入 `powershell` 回车，执行：

```powershell
Get-FileHash .\AI投标技术方案生成工作台_面试作品包_v1.1.2.zip -Algorithm SHA256
```

把输出的哈希与 `.sha256` 文件里那串字符对比，一致即文件完整。

## V1.1.2 相对 V1.1.1 的变化

- 新增可选的 DeepSeek 抽取适配层 `skills/bid-proposal-local/scripts/llm-run.mjs`：只产出候选 JSON，不自动导入或确认；Key 只从 `.env` 或环境变量读取。
- 浏览器演示生成阶段新增“立即完成（跳过模拟等待）”按钮，只跳过等待，不改变任何门禁。
- CLI 测试 30 项（bid-tool 19 + llm-run mock 11），浏览器 smoke 42 项，2026-12-20 复验通过。
- 详见作品包内 `docs/07-delivery-update.html` 第十节与 `verification-summary.json`。

ZIP 内不含 `runs/`、`evaluation/runs/`、`.env`、`node_modules/` 等本机内容；`release-manifest.json` 列出了包内每个文件的 SHA-256。
