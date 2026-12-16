# 历史入口：Codex 开发代理（已停用）

> **状态：历史 / 迁移指引。** 自集中式设计起，代码实现由 Claude Code 的 code 角色承担。本文件不再作为活跃契约，不要复制到 `~/.codex/agents/`。

## 迁移

- **交互入口**：`.claude/agents/foundation-developer.md`（code 角色，交互路径模型 `deepseek-v4-pro`）。范围现覆盖 `game/`、`server/`、`backend/`、`worker/`、`db/`、`lib/`、`app/`、`components/`、安全与 AI 对接。
- **程序路径（合成闭环）**：`npm run agent:workflow -- run <n>`；code 阶段由本地 CLI 启动独立、禁工具的 Claude Code 子进程，模型显式选 `deepseek-v4-pro`，不读取本文件或 agent frontmatter。
- **规则**：先复用现有实现；颜色/字号走 `--mo-*` 令牌；无障碍三件套；行为变更配测试；不改协议字段除非同步底层；不自动 commit/push/merge。
- **视觉**：视觉 diff 由 visual 角色（`.claude/agents/visual-review.md`，按需，`deepseek-flash`）只读评审。
- 仅合成样例；真实公司仓库不发送；无自动部署。
