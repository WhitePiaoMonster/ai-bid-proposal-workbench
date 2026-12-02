## 变更摘要

## 关联 Issue

Closes #

## 变更类型

- [ ] 文档 / 内容
- [ ] 页面 / 交互
- [ ] 脚本 / 测试
- [ ] 仓库配置 / CI

## 验证

请粘贴实际执行的命令与结果；未执行的项目说明原因。

```bash
cd "01_作品与演示/AI投标技术方案生成工作台_面试作品包"
node source/scripts/verify-links.js
node --test skills/bid-proposal-local/tests/bid-tool.test.mjs skills/bid-proposal-local/tests/llm-run.test.mjs
```

结果：

## 风险与回滚

## 检查清单

- [ ] 变更范围与任务一致，未夹带无关文件
- [ ] 未提交 `.env`、ZIP、`runs/`、`node_modules/` 或本地缓存
- [ ] 未包含 PAT / API Key / Cookie / 真实客户或投标材料
- [ ] 目标值（4–8h、95%、98%、≤¥20）仍标注为假设，未写成实际结果
- [ ] demo 的“演示模式 / 模拟数据”标识仍在
- [ ] 未虚构资质、案例、人员、证书或合同金额
- [ ] 文档改动已同步 `source/markdown` 与生成物（如适用）
