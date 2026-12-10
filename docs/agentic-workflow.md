# 墨阵三国杀 · Agentic Workflow

本文档落实 [Agents-coding-and-prompts 的工作流设计](https://github.com/Friedforks/Agents-coding-and-prompts)（WF1 初始文档 + ACE 编排 + 透明日志 + 健壮性）。三个编码代理共同遵守的根契约在 [AGENTS.md](../AGENTS.md)。

## 1. 项目布局

```
ink-sanguosha/
├── app/            前端页面与 game-ui（Codex-GPT 范围）
├── components/     UI 组件（Codex-GPT 范围）
├── game/           规则引擎（Claude-DeepSeek 范围）
├── server/         房间/模型/回放服务端（Claude-DeepSeek 范围）
├── backend/        Go 网关 + 启动器 + TS 规则桥（Claude-DeepSeek 范围）
├── worker/ db/     Cloudflare 遗留路径（冻结）与 D1 迁移
├── lib/            模型连接器与通用库（Claude-DeepSeek 范围）
├── scripts/        工具与脚本
├── tests/          Node 测试与 Playwright 浏览器测试
├── docs/           文档；backend/01-features.md 为功能规格
└── .github/        CI 与 Issue 模板
```

AI 引擎在兄弟仓库 `ink-sanguosha-ai`（Python 训练 + ONNX 推理），接口契约见 `docs/models-and-chat.md` 与 `docs/api.md`。

## 2. 技术栈

Next 16 / React 19 / Vite 8 + vinext、Tailwind 4；Go 1.26（`net/http` + `coder/websocket` + SQLite）；TS 规则进程池；Drizzle 迁移。详见 `docs/architecture.md`、`docs/backend/README.md`、`package.json` 与 `backend/go/go.mod`。

## 3. 功能

- **产品功能规格 = `docs/backend/01-features.md`**（含验收路径表），是行为判定的唯一事实源。
- 人工交付状态 = `docs/backend/08-roadmap.md`（S0–P5 阶段表），只有人类在验收后更新。
- 玩法与牌堆依据 = `docs/expansions/`。
- AI 功能与训练 = 兄弟仓库 README。

## 4. 工作量预估（人类填写）

| 尺寸 | 人类时间 | Token 预算（参考） | 检查点 |
| --- | --- | --- | --- |
| S（单文件小改） | <1h | <50k | 定向测试 + handoff |
| M（一个 agent/* 分支） | 半天 | <300k | 评审 + 测试 + PROJECT_LOG |
| L（跨 ACE 多分支） | ≥1 天 | ≥1M | 主代理拆分排期，逐分支验收 |

实际消耗由 `docs/agents/PROJECT_LOG.md` 回填；agent 不得自行编造预估。

## 5. AP 与限额

| ACE | 模型 | 用途 |
| --- | --- | --- |
| **Gemini** | Gemini（Antigravity / Gemini CLI 环境运行） | 主代理：调度、总览、审批 |
| Claude Code | `deepseek-v4-pro`（opus 槽位）/ `deepseek-flash`（haiku 槽位） | 底层：开发与评审用 opus，测试用 haiku |
| Codex | GPT（Codex 内配置） | 开发：前端与 UI |

- 余额监控：`node scripts/agent-api-monitor.mjs --quiet`；阈值 `AGENT_BALANCE_WARN_CNY=20` / `AGENT_BALANCE_STOP_CNY=5`。
- DeepSeek 没有用量历史端点，监控按余额近似；低于 warn 阈值时主代理停止派发长任务。
- 手动换挡：`/model` 或修改 agent frontmatter，不做自动切换。

## 6. ACE 编排

```mermaid
flowchart TD
    H["人类"] <--> MA["Main Agent（Gemini）"]
    MA -->|"handoff 块（人类接力）"| A1["ACE1 Documentation（Claude）"]
    MA -->|"handoff 块"| A2F["ACE2 底层实现（Claude）"]
    MA -->|"handoff 块"| A2D["ACE2 前端实现（Codex）"]
    MA -->|"handoff 块"| A5D["ACE5 视觉设计（Codex）"]
    MA -->|"只读评审"| A3["ACE3 Code Review（Claude）"]
    MA -->|"验证"| A4["ACE4 Tester（Claude）"]
    MA -->|"只读评审"| A5R["ACE5 视觉评审（Claude）"]
    MA -->|"定期报告"| MON["ACE Monitor（Claude）"]
    MA -->|"故障诊断"| MTN["ACE Maintenance（Claude）"]
    A2F -->|"diff"| A3 -->|"裁决"| MA
    A2D -->|"diff"| A3
    A5D -->|"视觉 diff"| A5R -->|"裁决"| MA
    A3 -->|"交给"| A4 -->|"结果"| MA
    MA -->|"写"| PL["docs/agents/PROJECT_LOG.md"]
    MON -.->|"读"| LG[".agents/logs/* + 心跳"]
    MTN -.->|"诊断"| SRV["Go/AI 服务"]
```

**完整 roster**（对应源文档 Design 1 + Online & Maintenance 的角色）：

| 角色 | 执行 ACE | 入口 |
| --- | --- | --- |
| Main Agent | Gemini | `docs/ace/gemini-main.md` → skill |
| ACE1 Documentation | Claude（opus） | `.claude/agents/documentation.md` |
| ACE2 Development | 底层 Claude（opus）/ 前端 Codex | `.claude/agents/foundation-developer.md` + `docs/ace/codex-developer.md` |
| ACE3 Code Review | Claude（opus，只读） | `.claude/agents/code-review.md` |
| ACE4 Tester | Claude（haiku） | `.claude/agents/tester.md` |
| ACE5 Visual Design | 实现 Codex / 评审 Claude（opus，只读） | `docs/ace/codex-visual-design.md` + `.claude/agents/visual-review.md` |
| ACE Monitor | Claude（haiku，只读） | `.claude/agents/monitor.md` + `scripts/agent-api-monitor.mjs` |
| ACE Maintenance | Claude（haiku，只读） | `.claude/agents/maintenance.md` + `scripts/agent-heartbeat.ps1` |

- 主代理只调度不写码；底层与前端互不越界（见 AGENTS.md 角色矩阵）。
- 与源设计的两处偏差：① 子代理间不直接互调，全部经主代理中继（省 token、可追溯）；② 日志由完成方追加，单一写者。
- 安装说明：`docs/ace/README.md`。

## 7. 开发环境

- Windows 11 Pro 单机；Node 22.22.1、npm、Go 1.26、Python 3.12；无 Docker。
- 端口：Go 自托管 3180（生产 3188）、AI 推理 8788、Vite dev 5173、构建预览 8787。
- 生产启动脚本是 `.ink-server/launch-live.ps1`：**包含明文 SMTP 密码，任何 agent 禁止读取/复制/grep/提交**；部署状态一律用 `scripts/agent-heartbeat.ps1`。
- 日志：服务端只有控制台输出；agent 日志在 `.agents/logs/`（gitignored）。

## 8. 人类反馈去向

GitHub Issues（[ink-sanguosha issues](https://github.com/Friedforks/ink-sanguosha/issues)）：

1. 用户按反馈模板提 issue → 自动带 `feedback` + `needs-triage`。
2. 主代理分诊并加 `agent:proposed`（仅注释与标签，不改代码）。
3. 人类确认后加 `agent:approved`。
4. 本地执行方按 handoff 协议在 `agent/*` 分支实现，走完整验证。
5. 安全报告不经过 Issues，转 [SECURITY.md](../SECURITY.md) 的私密通告渠道。

## 9. 视觉纲要

- 品牌：**暗金水墨** 统一外壳；颜色一律取 `app/globals.css` 的 `--mo-*` 设计令牌，禁止硬编码色值。
- 无障碍（CONTRIBUTING.md 前端与无障碍节）：状态不得仅靠颜色传达；键盘可聚焦可操作；弹层焦点还原；桌面 + 窄屏 + reduced-motion 三件套验证。

## 明确不自动化（本环境的诚实边界）

- 无 24/7 常驻 dispatcher、无云端 issue 分诊 Action、无 dashboard、无 Docker 编排。
- 无自动 push / merge / close / approve。
- DeepSeek 无用量历史端点，余额阈值是近似监控。
- 跨 ACE 交接依赖人类接力——这是单机多工具环境下的安全默认。
