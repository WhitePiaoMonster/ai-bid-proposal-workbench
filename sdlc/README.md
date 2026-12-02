# AI 原生开发流程

本目录把 V1.1 交付转换成下一轮研发可以直接使用的输入。依据 [Anthropic 原版 playbook](https://claude.com/resources/articles/the-ai-native-sdlc-playbook) 和 [Claude Academy 的实践目录](https://academy.claude.com/courses/ai-native-sdlc-playbook)，采用六阶段产物交接。这里的阶段状态、任务和门禁是针对本项目的适配。

当前采用手动交接。产品负责人决定范围和发布，Codex 拆任务并独立验收，DeepSeek Harness 在隔离 worktree 实现。一棵工作树同一时间执行一个任务。首次 GitHub 提交、推送及发布遵循现有用户授权约定。

| 阶段 | 项目交接物 | 当前状态和放行条件 |
|---|---|---|
| Plan | [intent.md](intent.md) | V1.1 已有演示；下一轮意图已成文，由产品负责人确认范围 |
| Design | [spec.md](spec.md) | 写清三条执行路径、可验证规则和试点范围；以规格与验收条目作为派工输入 |
| Build | [plan.md](plan.md)、受限文件差异 | V1.1 有既有实现；新任务按计划指定路径、风险与检查 |
| Test | [verification.md](verification.md)、命令输出、人工复核 | V1.1 有历史工程证据；新改动按风险重验，生成质量评测待开展 |
| Deploy | [GitHub 管理说明](../GITHUB-MANAGEMENT.md)、PR、验证结果、ZIP | 本地 ZIP 已交付，CI 配置已准备；远端验证和发布审批另行记录 |
| Maintain | [反馈和阈值](verification.md#反馈进入下一轮)、新意图 | 使用人工登记的演示回归和试点记录启动下一轮 |

## 十二项实践的采用顺序

| 原文实践 | 项目适配 |
|---|---|
| 记录意图 | 每个变更写问题、约束、验收目标和决策人 |
| 需求与设计 | 同一份规格连接产品需求、状态边界和失败行为 |
| 先规划再实现 | 在派工前列文件、依赖、检查和回退办法 |
| 维护代理上下文 | 以根目录 [AGENTS.md](../AGENTS.md) 为入口，交接文档记录历史 |
| 将重复方法写入 skill | 复用本地标书 skill，产品规则留在规格和代码，避免维护两份规则 |
| 隔离执行 | 独立 worktree；共享文件的任务串行 |
| 执行者自检 | 派工时指定可运行检查；Codex 复核真实差异和结果 |
| 持续评测 | 先区分确定性测试、代理任务评测、标书生成质量评测，再逐步接入 |
| AI 辅助 PR 审查 | GitHub 启用后先人工触发 AI 初审，业务规则和发布由人审查 |
| 用工具落实门禁 | 优先用可验证的 CI 检查与分支规则，当前权限和发布授权仍由人控制 |
| CI/CD 与交付 | 先验证 PR 和离线 ZIP，线上通道待联调与试点验收 |
| 指标反馈 | 先人工收集偏差和证据，满足反馈条件时形成新意图 |

开发流程以本目录为入口。产品文档和实现仍按 [AGENTS.md](../AGENTS.md) 指定的源文件维护，历史交付证据见 [HANDOVER.md](../HANDOVER.md)。V1.1 ZIP 是历史发布快照。
