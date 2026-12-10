# ACE 安装说明（Antigravity 主代理 / Claude-DeepSeek 底层 / Codex-GPT 开发）

三家工具共读仓库根部的 `AGENTS.md` 与 `docs/agentic-workflow.md`；以下是各自的入口文件安装方式。

## Antigravity（Main Agent）

- 角色：只调度与总览，不直接改代码；维护 `docs/agents/PROJECT_LOG.md`。
- 安装：把 `docs/ace/antigravity-main.md` 的内容复制为 skill：
  - Antigravity 的用户级 skill 目录：`~/.agents/skills/dispatch/SKILL.md`（与 Claude Code skill 同构：frontmatter + markdown 正文）。
- 用法：在 Antigravity 会话中调用 dispatch skill 启动调度协议。

## Claude Code + DeepSeek（底层 Foundation）

- 角色：`game/`、`server/`、`backend/`、`worker/`、`db/`、`lib/`、安全与 AI 对接；禁止碰 `app/` UI 视觉代码。
- 安装：无需手动安装——项目 `.claude/agents/*.md`、`.claude/skills/dispatch/SKILL.md`、`.claude/commands/verify.md` 由 Claude Code 自动加载；重启会话后 `/agents` 可见。
- 用法：`/dispatch <底层任务>` 或 `/dispatch status`；验证用 `/verify full|fast|go|ui`。

## Codex + GPT（开发 Development）

- 角色：`app/`、`components/`、`app/game-ui/` 的页面、UI 与视觉；禁止碰 `game/`、`server/`、`backend/`。
- 安装：把 `docs/ace/codex-developer.md` 的内容复制到 Codex 的自定义代理目录（`~/.codex/agents/`），模型在 Codex 配置里选 GPT。
- 用法：接收主代理的 handoff 块后在 `agent/*` 分支实现，返回 10 行 handoff 块。

## 交接（Handoff）

三个工具互相无法调用对方。每次交接 = ≤10 行 handoff 块（任务 / 分支 / 改动文件 / 验证命令与结果 / 风险与未决 / 建议下一个 ACE）+ `docs/agents/PROJECT_LOG.md` 一条记录，由人类复制粘贴给下一个 ACE。

## 秘密禁区（重申）

`.ink-server/launch-live.ps1` 含明文 SMTP 密码：永不读取、复制、grep、提交。同样禁止 `.dev.vars`、`.env*`、`.ink-server/`、room-key、SQLite 库文件。部署状态用 `scripts/agent-heartbeat.ps1` 的输出。
