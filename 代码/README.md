# 运行代码入口

本文件夹**不存放代码副本**。项目的全部运行代码自包含在 `归档/AI投标技术方案生成工作台_面试作品包/` 内，与该版本的发布 ZIP（`归档/AI投标技术方案生成工作台_面试作品包_v1.1.1.zip`）文件结构一致。此处的说明和启动脚本只负责把运行入口集中到一处，作品包仍可单独解压、离线运行。

## 代码位置

| 用途 | 路径（相对本文件夹） |
|---|---|
| 本地 skill 说明 | `..\归档\AI投标技术方案生成工作台_面试作品包\skills\bid-proposal-local\SKILL.md` |
| CLI 主程序 | `..\归档\AI投标技术方案生成工作台_面试作品包\skills\bid-proposal-local\scripts\bid-tool.mjs` |
| CLI 测试 | `..\归档\AI投标技术方案生成工作台_面试作品包\skills\bid-proposal-local\tests\bid-tool.test.mjs` |
| 数据格式与工作流映射 | `..\归档\AI投标技术方案生成工作台_面试作品包\skills\bid-proposal-local\references\` |
| 文档构建与校验脚本 | `..\归档\AI投标技术方案生成工作台_面试作品包\source\scripts\` |
| 交互原型（浏览器直接打开） | `..\归档\AI投标技术方案生成工作台_面试作品包\demo.html` |
| 作品集首页 | `..\归档\AI投标技术方案生成工作台_面试作品包\index.html` |

## 环境要求

- Node.js 18 或更高版本：CLI、链接检查、CLI 测试。
- 重建 Word/PDF：在 `source` 目录执行 `npm install`，并安装 LibreOffice。
- 完整复验 `verify-release.js`：需要 Playwright 及本机 Edge/Chrome。

## 常用命令

在作品包根目录执行（启动脚本会自动切换目录）：

```powershell
# 模拟数据完整演示，输出到新的 runs 子目录
node skills/bid-proposal-local/scripts/bid-tool.mjs demo --out ./runs/local-demo-01

# 查看项目阶段、确认有效性和覆盖率
node skills/bid-proposal-local/scripts/bid-tool.mjs status --project ./runs/local-demo-01/demo-project

# 相对链接检查
node source/scripts/verify-links.js

# CLI 测试（19 项）
node --test skills/bid-proposal-local/tests/bid-tool.test.mjs

# 统一复验（需 Playwright + Edge/Chrome）
node source/scripts/verify-release.js --out ./.review/validation
```

测试默认把临时项目写在作品包内的 `.tests-tmp/`（已忽略）；`运行测试.cmd` 会改用系统临时目录 `%TEMP%`，更快且不污染作品包。

## 启动脚本

- `运行演示.cmd`：运行模拟演示，输出到 `runs/local-demo-<时间戳>`。
- `运行测试.cmd`：运行链接检查和 CLI 测试。
- `完整校验.cmd`：运行 `verify-release` 统一复验。

演示和真实材料的边界见根目录 `HANDOVER.md` 与作品包 `README.md`。模拟输出始终标记“演示模式 / 模拟数据”，不能作为真实业务结果。
