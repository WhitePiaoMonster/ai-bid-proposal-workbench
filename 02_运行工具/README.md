# 运行工具说明

这里放几个双击即可运行的脚本。它们会自动找到 `01_作品与演示` 里的作品包，不需要手动改路径。

## 只想看交互界面（不需要 Node.js）

双击 `打开交互演示.cmd`，会用默认浏览器打开交互原型。双击 `打开作品集.cmd` 则打开作品集首页。

## 运行演示和测试

1. 双击 `运行演示.cmd`：用模拟数据跑完整流程，输出到作品包的 `runs\local-demo-<时间戳>\`，生成 Markdown 和可打印 HTML。
2. 双击 `运行测试.cmd`：检查作品包链接，并运行全部 CLI 测试（含真实 API 适配层的 mock 测试）。
3. 双击 `完整校验.cmd`：统一复验（链接与必需文件 → bid-tool 测试 → llm-run 适配层 mock 测试 → 浏览器 smoke），当前共 30 项 CLI 测试和 42 项浏览器检查；需要 Playwright 和本机 Edge/Chrome（或 Playwright 自带 Chromium），浏览器起不来时会记录为环境阻塞。

运行演示和测试需要先安装 Node.js 18 或更高版本。没有安装的话，到 Node.js 官网下载 LTS 版本即可。只打开交互演示和作品集不需要 Node.js。

如果双击后窗口一闪就消失，说明启动时出错了：在文件夹地址栏输入 `cmd` 回车，再输入脚本文件名（例如 `运行演示.cmd`）回车，就能看到完整的错误信息。

## 调用真实 API（可选，DeepSeek）

默认演示和测试都不联网。若要让本地工具自己调用真实模型做“评分项抽取”，按下面操作；Key 只放本机，不要发给别人。在 `02_运行工具` 文件夹的地址栏输入 `powershell` 回车，再执行下面的命令。

1. 进入 skill 目录，复制配置文件并填入 Key：
   ```powershell
   cd "..\01_作品与演示\AI投标技术方案生成工作台_面试作品包\skills\bid-proposal-local"
   Copy-Item .env.example .env
   notepad .env
   ```
2. 先建一个真实项目（把 `<你的招标.md>` 换成 UTF-8 TXT/Markdown 的路径；`--total` 按招标文件总分修改，示例为 100）：
   ```powershell
   node scripts\bid-tool.mjs init --project ..\..\runs\api-demo-01 --input "<你的招标.md>" --name "API 测试" --total 100
   ```
3. 先做不联网检查，再调用模型：
   ```powershell
   node scripts\llm-run.mjs extraction --project ..\..\runs\api-demo-01 --dry-run
   node scripts\llm-run.mjs extraction --project ..\..\runs\api-demo-01
   ```
4. 人工核对 `extraction.draft.json`，再导入并由真人确认：
   ```powershell
   node scripts\bid-tool.mjs extraction --project ..\..\runs\api-demo-01 --file ..\..\runs\api-demo-01\extraction.draft.json
   node scripts\bid-tool.mjs confirm-extraction --project ..\..\runs\api-demo-01 --reviewer <真人姓名>
   ```

当前只接“抽取”一步，单次调用默认上限 40,000 字符，不会自动分块。更长的招标文件需要按章节拆分。Key 只从 `.env` 或环境变量读取，不会写进日志；`.env` 和 `runs\` 都已被 git 忽略。

## 代码在哪里（给开发人员）

| 用途 | 路径（相对本文件夹） |
|---|---|
| 本地 skill 说明 | `..\01_作品与演示\AI投标技术方案生成工作台_面试作品包\skills\bid-proposal-local\SKILL.md` |
| CLI 主程序 | `..\01_作品与演示\AI投标技术方案生成工作台_面试作品包\skills\bid-proposal-local\scripts\bid-tool.mjs` |
| 真实 API 抽取适配层 | `..\01_作品与演示\AI投标技术方案生成工作台_面试作品包\skills\bid-proposal-local\scripts\llm-run.mjs` |
| CLI 测试 | `..\01_作品与演示\AI投标技术方案生成工作台_面试作品包\skills\bid-proposal-local\tests\bid-tool.test.mjs` |
| API 适配层测试 | `..\01_作品与演示\AI投标技术方案生成工作台_面试作品包\skills\bid-proposal-local\tests\llm-run.test.mjs` |
| 数据格式与工作流映射 | `..\01_作品与演示\AI投标技术方案生成工作台_面试作品包\skills\bid-proposal-local\references\` |
| 文档构建与校验脚本 | `..\01_作品与演示\AI投标技术方案生成工作台_面试作品包\source\scripts\` |
| 交互原型（浏览器直接打开） | `..\01_作品与演示\AI投标技术方案生成工作台_面试作品包\demo.html` |
| 作品集首页 | `..\01_作品与演示\AI投标技术方案生成工作台_面试作品包\index.html` |

## 常用命令

在作品包根目录执行（启动脚本会自动切换目录）：

```powershell
# 模拟数据完整演示，输出到新的 runs 子目录
node skills/bid-proposal-local/scripts/bid-tool.mjs demo --out ./runs/local-demo-01

# 查看项目阶段、确认有效性和覆盖率
node skills/bid-proposal-local/scripts/bid-tool.mjs status --project ./runs/local-demo-01/demo-project

# 相对链接检查
node source/scripts/verify-links.js

# 全部 CLI 测试（含 API 适配层 mock）
node --test skills/bid-proposal-local/tests/bid-tool.test.mjs skills/bid-proposal-local/tests/llm-run.test.mjs

# 统一复验（需 Playwright + Edge/Chrome 或 Chromium）：链接 + 30 项 CLI 测试 + 42 项 UI smoke
node source/scripts/verify-release.js --out ./.review/validation
```

测试默认把临时项目写在作品包内的 `.tests-tmp/`（已忽略）；`运行测试.cmd` 会改用系统临时目录 `%TEMP%`，更快且不污染作品包。

## 边界

演示和真实材料的边界见 `..\04_交接与开发\HANDOVER.md` 与作品包 `README.md`。模拟输出始终标记“演示模式 / 模拟数据”，不能作为真实业务结果。
