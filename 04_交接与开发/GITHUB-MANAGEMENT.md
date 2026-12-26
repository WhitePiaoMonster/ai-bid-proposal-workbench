# GitHub 仓库说明

更新日期：2026-12-26。下列“当前状态”已按所有者授权执行；原“待创建/首次推送”的门禁说明已归档到 Git 历史。

## 当前状态

- 仓库：<https://github.com/WhitePiaoMonster/ai-bid-proposal-workbench>
- 可见性：**Public**（个人求职作品展示；公开前已完成密钥与敏感资产审计）。
- 默认分支：`main`；当前版本：**V1.1.2（2026-12-20）**；Release / 标签：`v1.1.2`。
- 许可证：未附开源许可证，作品保留所有权利。
- 在线体验：<https://portfolio-chen-d7g9hh5dn21136a6b-1574829222.tcloudbaseapp.com/projects/bid.html>。
- 本地 `origin` 指向该仓库，`main` 跟踪 `origin/main`。历史提交原样保留，不强制推送。

## 已执行验证

- 2026-12-26 归档复验：链接与必需文件检查通过；CLI **30/30** 通过（`bid-tool` 19 项 + `llm-run` mock 11 项）。
- 2026-12-20 的 V1.1.2 浏览器 smoke 42 项（Playwright Chromium headless，Linux）保留为历史记录，本次未重新执行浏览器测试。
- GitHub Actions `verify` 工作流（push / PR / 手动触发）在最新 `main` 上通过。

## 持续门禁

1. 提交范围和差异先审查；新提交、合并、发布、强推或改写公开历史都需所有者明确授权。
2. 不纳入 `.env`、ZIP、`runs/`、`.review/`、`.worktrees/`、`.tests-tmp/`、`.demo-smoke-cache/`、`node_modules/` 或凭据、Cookie、真实客户/投标材料。
3. 不把目标值写成实际结果：4–8 小时、95% / 98%、≤¥20 仍是试点假设或目标；演示页保留“演示模式 / 模拟数据”标识。
4. 不伪造企业资质、案例、人员、证书或合同金额；真实投标证据缺失时明确标为待补。
5. 使用模拟数据；如发现凭据误入仓库，立即停止公开分享并轮换凭据，再由所有者决定清理方式。

## 验证命令

在 `01_作品与演示/AI投标技术方案生成工作台_面试作品包/`：

```bash
node source/scripts/verify-links.js
node --test skills/bid-proposal-local/tests/bid-tool.test.mjs skills/bid-proposal-local/tests/llm-run.test.mjs
```

CI 定义见 `.github/workflows/verify.yml`：只做验证，不构建/发布/部署，权限为 `contents: read`。完整浏览器复验需宿主 Node.js、Playwright 与本机 Edge/Chrome，步骤见项目交接。

## 发布与安全

- 当前提供 `v1.1.2` GitHub Release 与标签；不启用 GitHub Pages / Packages / 自动部署。在线演示由独立作品集网站提供。
- Issue / PR 中不得粘贴凭据或真实客户材料；截图、日志、样例先脱敏。
- 发布新版本前重新运行对应验证，保持 README、证据、版本标签与实际状态一致。
