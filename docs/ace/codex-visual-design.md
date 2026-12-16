# 历史入口：Codex 视觉设计代理（已停用）

> **状态：历史 / 迁移指引。** 自集中式设计起，视觉实现并入 code 角色，视觉评审由 Claude Code 的 visual 角色按需承担。本文件不再作为活跃契约，不要复制到 `~/.codex/agents/`。

## 迁移

- **实现**：并入 `.claude/agents/foundation-developer.md`（code，`deepseek-v4-pro`）；视觉方案、样式、动效与三件套证据由 code 角色在 `agent/*` 分支交付。
- **评审**：`.claude/agents/visual-review.md`（visual 角色，按需，只读，`deepseek-flash`）。仅在存在视觉 diff 时由 main 调用；未运行不得写成已运行。
- **规则**：品牌 **暗金水墨**；颜色/字号/间距用 `app/globals.css` 的 `--mo-*` 令牌，禁止硬编码；组件复用优先；桌面 + 窄屏（≤600px）+ reduced-motion 三件套为硬性交付；不引入新 UI 库。
- **程序路径**：合成 `run` 不执行视觉实现，也不是产品部署；真实视觉改动仍走人工 `agent/*` 分支流程（未由本工作流验证）。
- 仅合成样例；真实公司仓库不发送。
