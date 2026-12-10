# AGENTS.md — 墨阵三国杀 · Agent 协作契约

本文件是三个编码代理（ACE）共同遵守的根契约。完整协议见 [docs/agentic-workflow.md](docs/agentic-workflow.md)。

## 角色矩阵（谁做什么）

| 角色 | ACE | 负责范围 | 禁止 |
| --- | --- | --- | --- |
| **Main Agent** | **Gemini**（Antigravity / Gemini CLI 环境） | 任务拆解与排期、跨 ACE 派发、审批闸门、维护 `docs/agents/PROJECT_LOG.md` | 直接改代码 |
| **ACE1 Documentation** | Claude Code（`documentation` 代理，opus） | 全部文档（docs/、README、AGENTS 系列） | 任何代码 |
| **ACE2 Development** | 底层：Claude Code（`foundation-developer`，opus）；前端：Codex + GPT（`developer`） | 底层 `game/`、`server/`、`backend/`、`worker/`、`db/`、`lib/`、安全与 AI 对接；前端 `app/`、`components/` 页面与逻辑 | 互相越界；UI 视觉大改交给 ACE5 |
| **ACE3 Code Review** | Claude Code（`code-review`，opus，只读） | 评审任意 `agent/*` 分支 diff（底层与前端） | 修改文件 |
| **ACE4 Tester** | Claude Code（`tester`，haiku） | 验证矩阵执行、测试与夹具（含 `tests/browser/`） | 修改产品代码 |
| **ACE5 Visual Design** | 实现：Codex + GPT（`visual-design`）；评审：Claude Code（`visual-review`，opus，只读） | `app/` 视觉方案、样式、动效与三件套验证 | 业务逻辑（归 ACE2）；硬编码色值 |
| **ACE Monitor** | Claude Code（`monitor`，haiku，只读） | API 余额、服务器心跳、在途任务、子代理日志新鲜度的定期报告 | 修改文件 |
| **ACE Maintenance** | Claude Code（`maintenance`，haiku，只读） | 部署服务器诊断与恢复建议；心跳脚本 `scripts/agent-heartbeat.ps1` | 自动重启服务；读取启动脚本 |

跨范围的任务（如协议字段两头都动）由主代理拆成两段，各自在自己的范围内提交。

## 交接（Handoff）协议

三个 ACE 互相无法调用对方，交接 = **人类接力**：

1. 完成方输出 ≤10 行 handoff 块：`任务 / 分支 / 改动文件 / 验证命令与结果 / 风险与未决 / 建议下一个 ACE`。
2. 在 `docs/agents/PROJECT_LOG.md` 追加一条记录（任务开始、评审交接、完成各更新一次）。
3. 人类把 handoff 块粘贴给下一个 ACE。

## 审批闸门与分支

- Issue 驱动的工作：issue 必须带 `agent:approved` 标签（只有人类能打）；无标签 = 不改代码。
- 全部代码工作发生在 `agent/*` 分支；禁止直接提交 main；推送与合 PR 均需人类明确要求。
- 不自动 push / merge / close / approve。

## 日志

- `.agents/logs/<执行方>.md`（gitignored，本机）：每次运行一条简洁记录。
- `docs/agents/PROJECT_LOG.md`（tracked）：一个 `agent/*` 分支一条，人类可读。
- 禁止写入：密钥、Cookie、`.env` 内容、聊天原文、隐藏身份、任何 `.ink-server/` 内容。

## 秘密禁区（最高优先级）

- **`.ink-server/launch-live.ps1` 含明文 SMTP 密码：永不读取、复制、grep、提交或放进任何 agent 上下文。**
- 同样禁止：`.dev.vars`、`.env*`、`.ink-server/` 全部内容、`room-key`、`account-key`、SQLite 数据库文件。
- 需要验证部署状态时用 `scripts/agent-heartbeat.ps1` 的输出，不要直接读启动脚本。

## Canonical 文档索引

| 文档 | 角色 | 规则 |
| --- | --- | --- |
| `docs/backend/01-features.md` | **功能规格**（产品行为唯一事实源） | 修改需人类批准 |
| `docs/backend/08-roadmap.md` | **人工交付状态日志** | 只有人类在验收后更新 |
| `docs/architecture.md`、`docs/backend/00-09` | 实现依据 | 随代码同分支更新 |
| `docs/development.md` | 环境与命令 | 随工具链变化更新 |
| `CONTRIBUTING.md` | 贡献规则与验证矩阵 | 评审唯一依据 |
| `docs/expansions/` | 武将/牌堆规则依据 | 按 CONTRIBUTING 的扩展索引规则 |

## 质量清单（todo / not-todo）

1. 先查现有实现再写新代码；最大化复用。
2. 统一代码风格、视觉风格（`--mo-*` 令牌）与交互逻辑。
3. 禁止硬编码颜色、魔法数字；一切走设计令牌与命名常量。
4. 修改保持模块边界；不在迭代中留下冗余/遗留代码。
5. 文档与代码同分支更新；不留多份互相矛盾的文档。
6. 优先使用现有开源包，不重复造轮子。
7. 每个新增测试必须有明确失败模式；不为覆盖率写无用测试。

## 验证

- 底层（Claude Code）：`/verify full`（typecheck + npm test + build）或 `/verify go`（test:go）。
- 开发（Codex）：typecheck、相关 `tests/browser/*.py` 与视觉三件套（桌面 / 窄屏 / reduced-motion）。
- 报告必须如实：跳过 = 标注跳过，绝不把未跑的命令写成通过。
