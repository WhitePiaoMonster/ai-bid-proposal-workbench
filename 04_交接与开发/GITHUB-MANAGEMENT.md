# GitHub 仓库管理

> 本文件是建议与门禁说明，不代表仓库已创建、代码已提交或已推送。首次提交和首次推送都必须由仓库所有者明确确认后执行。

## 1. 仓库建议

- 仓库：`WhitePiaoMonster/ai-bid-proposal-workbench`
- 可见性：Private。作品包含个人信息与未公开材料，公开前需单独确认。
- 默认分支：`main`
- 暂不添加开源许可证；是否公开、采用何种许可证由所有者决定。

## 2. 首次提交门禁

所有者确认前，只做本地检查，不执行提交。确认前至少检查：

1. `git status --short` 只包含预期文件；
2. 不包含 `.env`、ZIP、`runs/`、`.review/`、`.worktrees/`、`.tests-tmp/`、`.demo-smoke-cache/`、`node_modules/`；
3. 不包含 PAT、API Key、Cookie、真实客户或投标材料；
4. `git diff --check` 无空白错误；
5. 目标值仍标注为假设，demo 仍保留“演示模式 / 模拟数据”标识。

按所有者明确授权的范围执行首次提交。建议提交信息为 `chore: initialize AI bid proposal workbench portfolio`。

## 3. 首次推送门禁

所有者可以在同一次确认中授权创建私有仓库、首次提交和首次推送。若授权包含推送，可为已存在的远端仓库配置连接并推送：

```bash
git remote add origin git@github.com:WhitePiaoMonster/ai-bid-proposal-workbench.git
git push -u origin main
```

也可用 `gh repo create WhitePiaoMonster/ai-bid-proposal-workbench --private --source=. --remote=origin` 创建私有仓库；该命令是否创建远端、是否推送以实际参数为准，执行前需确认。

使用 HTTPS 时，通过系统凭据管理器或 `gh auth login` 完成认证；不要把令牌写入 remote URL、脚本或文档。

## 4. CI 策略

`.github/workflows/verify.yml` 仅验证，不构建、不发布、不部署：

- 触发：push、pull_request、workflow_dispatch；
- 权限：`contents: read`；
- `actions/checkout@v7`，`persist-credentials: false`；
- `actions/setup-node@v7`，Node.js 24，`package-manager-cache: false`；
- 在作品包目录运行 `node source/scripts/verify-links.js` 和 `node --test skills/bid-proposal-local/tests/bid-tool.test.mjs skills/bid-proposal-local/tests/llm-run.test.mjs`；
- 不安装依赖、不使用仓库密钥、不向仓库写回内容。

## 5. 分支与 PR

- `main` 保持可验证；功能、修复、文档分别使用 `feat/`、`fix/`、`docs/` 前缀分支。
- 所有改动走 PR，使用 `.github/pull_request_template.md`，一个 PR 只做一件事。
- 如仓库套餐支持，建议保护 `main`：禁止 force push 和删除，要求 `verify` 检查通过；私有仓库的分支保护以实际套餐为准。

## 6. Issue 管理

- Bug 使用 `bug_report.md`，功能建议使用 `feature_request.md`。
- 建议标签：`bug`、`enhancement`；可按需增加 `docs`、`ci`。
- 截图、日志、样例必须先脱敏，禁止粘贴凭据或真实客户/投标材料。

## 7. 本地验证命令

```bash
cd "01_作品与演示/AI投标技术方案生成工作台_面试作品包"
node source/scripts/verify-links.js
node --test skills/bid-proposal-local/tests/bid-tool.test.mjs skills/bid-proposal-local/tests/llm-run.test.mjs
git diff --check
```

以上命令与 CI 的验证口径一致，不需要 `npm install`。测试缓存写入已忽略的 `.tests-tmp/`。

## 8. 安全与发布

- 若不慎提交凭据：立即停止推送并轮换凭据，再在所有者确认后清理历史；不要在 Issue/PR 中复述凭据。
- 若 ZIP、`runs/` 等已被 Git 跟踪，确认后执行 `git rm --cached`，不要直接删除本地真实数据。
- 当前不创建 Release、Packages、Pages 或自动部署；如后续需要，单独增加工作流并再次确认权限与密钥。
