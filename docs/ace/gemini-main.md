# 历史入口：Gemini 主代理（已停用）

> **状态：历史 / 迁移指引。** 自集中式设计起，main 由 Claude Code 承担；生效的合成闭环由本地 CLI 执行。本文件不再作为活跃契约，不要复制为 Gemini/Antigravity skill。

## 迁移

- **程序路径（合成闭环）**：`npm run agent:workflow -- doctor | create | status <n> | run <n> | watch <n>`。本地 CLI 顺序启动独立、禁工具的 Claude Code 子进程，模型由 `scripts/agent-workflow/provider.mjs` 显式选择（main = `gpt-6.2-astra`，code = `deepseek-v4-pro`，其余 = `deepseek-flash`）；不读取 agent frontmatter，也不用 Agent 工具。
- **交互路径（人工产品任务）**：见 [README.md](README.md) 与 `.claude/skills/dispatch/SKILL.md`；main 交互会话用 `/model gpt-6.2-astra`（或等价启动参数），不要改用户默认 provider。
- **审批**：只限固定仓库（`Friedforks/ink-sanguosha`）的一张固定合成 Issue；repo owner 以**新评论**写精确字符串 `approve <scope>`；永不接受 PR；旧 `agent:approved` 标签不够。
- **命令语义**：`doctor` 对三种去重模型（main/code/review）各发一个合成 marker 的真实模型调用（可能计费），不查 GitHub/仓库；`status` 只查 GitHub 审批，不读审计；`watch` 每 30 秒查审批，批准后执行，最多 10 分钟。
- 仅合成样例；真实公司仓库不发送；无后台常驻、无自动部署。
