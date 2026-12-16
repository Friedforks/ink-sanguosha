# 集中式 Agent 工作流入口（全部 Claude Code）

本目录的主入口是这份说明。所有角色都以 Claude Code 能力运行；根契约见 [AGENTS.md](../../AGENTS.md)，完整协议见 [docs/agentic-workflow.md](../agentic-workflow.md)。

## 两条路径（不要混淆）

| 路径 | 用途 | 控制流 |
| --- | --- | --- |
| **程序路径** | 受限 clamp 百分比合成闭环 | `npm run agent:workflow` → 本地 CLI → 顺序启动独立、禁工具的 Claude Code 子进程；模型由 `scripts/agent-workflow/provider.mjs` 显式选择；**不读取 agent frontmatter** |
| **交互路径** | 人工产品任务 / 排障 | Claude Code 主会话通过 Agent 工具调用 `.claude/agents/*`；frontmatter 模型只影响此路径 |

同名角色（main/code/documentation/review/tester 等）在两条路径上都存在，但**不是同一条控制流**。

## 角色与模型

| 角色 | 程序路径模型 | 交互备用入口 |
| --- | --- | --- |
| main | `gpt-6.2-astra` | 主会话 + `.claude/skills/dispatch/SKILL.md` |
| code | `deepseek-v4-pro` | `.claude/agents/foundation-developer.md` |
| documentation | `deepseek-flash` | `.claude/agents/documentation.md` |
| review | `deepseek-flash` | `.claude/agents/code-review.md` |
| tester | `deepseek-flash` | `.claude/agents/tester.md` |
| visual | `deepseek-flash` | `.claude/agents/visual-review.md`（按需） |
| monitor | `deepseek-flash` | `.claude/agents/monitor.md`（按需） |
| maintenance | `deepseek-flash` | `.claude/agents/maintenance.md`（按需） |
| feedback | `deepseek-flash` | `.claude/agents/feedback.md`（按需） |

## 启动

1. 在仓库根目录准备本机模型网关，并在当前进程环境中设置 `ANTHROPIC_BASE_URL`（**回环地址**的 http(s) URL，URL 内不含凭据）与 `ANTHROPIC_AUTH_TOKEN` 或 `ANTHROPIC_API_KEY`。
2. 程序路径：直接运行下述 `npm run agent:workflow -- ...`。`create/status/run/watch` 需要已登录的 `gh` CLI（固定 GitHub host）；`doctor` 不访问 GitHub。子进程禁用工具、使用临时配置目录，且不继承 `GITHUB_TOKEN`/`GH_TOKEN`。
3. 交互备用：启动 Claude Code 主会话，用 `/model gpt-6.2-astra`（或等价启动参数）选择 main 模型。**不要修改用户默认 model/provider 指向另一供应商**。
4. 子代理由 `.claude/agents/*.md` 自动加载，无需复制到其他工具目录。

## 工作流命令

```bash
npm run agent:workflow -- doctor          # 三种去重模型 main/code/review 各发一个合成 marker 的真实调用（可能计费）
npm run agent:workflow -- create          # 固定合成 Issue，输出精确审批字符串
npm run agent:workflow -- status <n>      # 只查 GitHub 审批
npm run agent:workflow -- run <n>         # 未批准 waiting(2)；已批准执行合成闭环
npm run agent:workflow -- watch <n>       # 每 30 秒查审批，批准后执行，最多 10 分钟
```

- `doctor`：对 `gpt-6.2-astra`（main）、`deepseek-v4-pro`（code）、`deepseek-flash`（review）三种去重模型各发一个合成 marker 的**真实模型调用**；可能计费；**不查 GitHub 或仓库**。
- `status <n>`：**只查 GitHub 审批**，不读本地审计。
- `run <n>`：仅执行已批准的受限 clamp 百分比合成任务；只在固定合成 Issue 获得 repo owner 精确字符串新评论后执行；产物写入 `.agents/workflow/`，不改真实产品代码、不部署、不常驻。
- `watch <n>`：**每 30 秒**查审批，批准后执行；**最多 10 分钟**，超时退出码 2。不是单纯观察，也不是后台守护进程。

## 审批

- 只限固定仓库（`Friedforks/ink-sanguosha`）的一张固定合成 Issue；**永不接受 PR**。
- repo owner 在 Issue 上以**新评论**提交 CLI 输出的精确字符串（`approve <scope>`）；Issue 必须 open、标题正文未被修改。
- 旧的 `agent:approved` 标签、编辑旧评论都不构成授权。
- 仅合成样例；真实公司仓库不发送；`run` 的提示词不含 Issue 正文、评论或仓库文件。

## 历史 / 迁移

以下旧入口已停用，仅作迁移指引，不再作为活跃契约：

- [`gemini-main.md`](gemini-main.md)：历史 Gemini 主代理 → 迁移到本说明与 dispatch 交互技能；合成闭环改走 CLI。
- [`codex-developer.md`](codex-developer.md)：历史 Codex 开发 → 实现迁移到 code 角色（`foundation-developer`，程序路径 `deepseek-v4-pro`）。
- [`codex-visual-design.md`](codex-visual-design.md)：历史 Codex 视觉实现 → 视觉评审迁移到 visual 角色（`visual-review`，按需）。

## 按需角色

visual / monitor / maintenance / feedback 仅在人类或 main 明确要求时调用，不进入默认管道；未运行不得写成已运行。

## 秘密禁区（重申）

`.ink-server/launch-live.ps1` 含明文 SMTP 密码：永不读取、复制、grep、提交。同样禁止 `.dev.vars`、`.env*`、`.ink-server/`、room-key、SQLite 库文件。部署状态用 `scripts/agent-heartbeat.ps1` 的输出。
