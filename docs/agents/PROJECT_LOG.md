# PROJECT_LOG — 项目总日志（Main Agent 维护）

每个 `agent/*` 分支一条记录：开始、评审交接、完成各更新一次。格式：

```markdown
## YYYY-MM-DD · agent/<slug> · issue #<n 或 无>
- Feature: docs/backend/01-features.md §x 或 人类需求一句话
- Pipeline: 底层 → code-review → tester → 人类
- Status: in-progress / review / verified / merged
- Verification: 如实列出命令与退出码；未跑 = 未跑
- Decisions/removed: 关键决策、删除的遗留代码/文档
- Follow-ups: 未决问题
```

规则：禁止写入密钥/聊天原文/隐藏信息；追加式；与本文件同分支提交。

---

## 2026-12-09 · chore/agentic-workflow · 无 issue
- Feature: 初始化跨 ACE agentic workflow（协议文档 + 底层子代理 + 监控脚本）
- Pipeline: 底层（Claude-DeepSeek）单方交付
- Status: verified，待人类审查合并
- Verification: typecheck / npm test / go test 未受影响（本分支只增文档与脚本）；agent-api-monitor 与 agent-heartbeat 实测通过
- Decisions/removed: 确立「人肉接力 + 主代理中继 + 单一写者日志」三原则；`.agents/` 保持 gitignored
- Follow-ups: 人类安装 Gemini 主代理 skill（Antigravity 或 Gemini CLI）、Codex 开发代理与 Codex 视觉设计代理（见 docs/ace/README.md）

## 2026-12-10 · chore/agentic-workflow · 无 issue
- Feature: 按源文档 Design 1 + Online & Maintenance 补齐完整 ACE roster（8 角色）
- Pipeline: documentation / visual-review / monitor / maintenance 代理 + Codex visual-design 提示词
- Status: verified，待人类审查合并
- Verification: 文档与代理定义一致性自查；未改产品代码
- Decisions/removed: ACE3/ACE4 扩展为覆盖前端 diff；视觉设计 = Codex 实现 + Claude 只读评审
- Follow-ups: 无
