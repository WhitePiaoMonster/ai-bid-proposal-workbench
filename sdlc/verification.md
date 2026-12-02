# 验证与反馈记录

## 2026-11-14 当前复验

Node v24.22.1 下，统一入口 source/scripts/verify-release.js 的 full 运行完成，链接检查、CLI 17 项测试、浏览器 42 项 smoke 全部通过。浏览器使用宿主 Edge，沙箱内启动 Edge 的环境阻塞另有日志。未改动核心门禁代码或测试断言。结果与关键源文件校验值位于项目 .review/2026-11-14/full-validation/validation-result.json。

V1.1.1 文档明确浏览器只做加权覆盖与确认快照校验，CLI 另做 mandatory 全覆盖。390px 检查继续引用历史记录。首份金标状态为 awaiting_authorized_input。

从作品包根目录可使用统一入口，运行记录会输出到指定目录：

```powershell
node source/scripts/verify-release.js --out ./.review/validation
```

--links-only 只验证链接，结果 scope 会记录为 links-only。完整运行将保留每项日志、退出码、passed/failed/blocked 状态及源文件 SHA-256。

## 历史与持续验证

| 证据层 | V1.1 已有证据 | 下一轮要求 |
|---|---|---|
| 工程行为 | 42 项浏览器 smoke、17 项 CLI 测试的历史记录。最终 ZIP 解压后链接与 CLI demo 导出成功；整套解压复跑曾被 spawn EPERM 阻塞 | 记录被测版本、环境、命令和退出码；按受影响规则复跑 |
| 开发代理 | 有隔离派工、超时检查、缩小范围重派和 Codex 审查的记录 | 首批可复现任务覆盖两道确认、模拟标识与无凭据泄露；指令或 skill 更新时复核通过率 |
| 业务效果 | 有合成覆盖率夹具和研究方案 | 条款语义匹配、评分项召回、来源正确性、关键事实缺证、人工改写与耗时分别记录 |
| 交付 | 版本 ZIP 与 GitHub 验证配置已准备 | 记录文件版本、链接、校验值和批准人；验证远端运行后再登记状态 |

从作品包根目录运行检查。浏览器 smoke 需要已配置的本地 Playwright 和 Edge/Chrome，缓存按项目约定写在 D 盘。

```powershell
node source/scripts/verify-links.js
node --test skills/bid-proposal-local/tests/bid-tool.test.mjs
node source/scripts/demo-smoke.js
```

## 反馈进入下一轮

先用事件条件，待有足够试点数据再设统计控制区间。

| 触发条件 | 处理 | 下一轮输入 |
|---|---|---|
| 低于 95% 仍放行、CLI 漏 mandatory 仍放行或旧确认可导出 | 阻断受影响版本；记录最小复现和已知可用版本 | 新意图链接复现数据和回归用例 |
| 未标明模拟、输出无依据的企业事实、发现凭据或真实资料混入交付 | 人工复核并停止分发受影响产物 | 新意图记录事实、影响范围和修复验收条件 |
| 试点耗时、成功率或成本偏离目标 | 先记录样本数、基线、偏差原因，再由负责人决定是否调整流程 | 新意图区分抽取、起草、人工确认和集成成本 |

变更记录至少保留意图与规则 ID、实际文件差异、测试输出、审查结论、交付版本和后续反馈。业务审核与软件发布是两道独立决策。
